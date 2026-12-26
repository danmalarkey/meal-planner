begin;

create function public.save_imported_recipe(p_household_id uuid, p_recipe_id uuid, p_recipe jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_recipe public.recipes;
  ingredient jsonb;
  ingredient_row_id uuid;
  ingredient_name text;
  ingredient_key text;
  singular_key text;
  plural_key text;
  ingredient_position integer := 0;
  source_url text := nullif(p_recipe ->> 'sourceUrl', '');
  provider text := case when source_url is null then 'manual' else 'website' end;
  image_path text := nullif(p_recipe ->> 'imagePath', '');
begin
  if not public.is_household_member(p_household_id) then
    raise exception 'You do not have access to that household' using errcode = '42501';
  end if;
  if p_recipe_id is null
    or coalesce(jsonb_typeof(p_recipe -> 'ingredients'), '') <> 'array'
    or coalesce(jsonb_typeof(p_recipe -> 'instructions'), '') <> 'array' then
    raise exception 'The recipe needs an ingredient list and instructions' using errcode = '22023';
  end if;
  if jsonb_array_length(p_recipe -> 'ingredients') not between 1 and 120
    or jsonb_array_length(p_recipe -> 'instructions') not between 1 and 120 then
    raise exception 'Enter between 1 and 120 ingredients and instructions' using errcode = '22023';
  end if;
  if (source_url is not null and (left(source_url, 8) <> 'https://' or length(source_url) > 2000))
    or (image_path is not null and not starts_with(image_path, p_household_id::text || '/' || p_recipe_id::text || '/'))
    or (p_recipe ->> 'servings')::integer not between 1 and 1000
    or (p_recipe ->> 'minutes')::integer not between 1 and 14400 then
    raise exception 'Invalid recipe fields' using errcode = '22023';
  end if;

  insert into public.recipes (
    id, household_id, source_provider, source_id, title, minutes, base_servings,
    image_storage_path, image_original_url, source_metadata
  )
  values (
    p_recipe_id, p_household_id, provider, source_url, trim(p_recipe ->> 'title'),
    (p_recipe ->> 'minutes')::integer, (p_recipe ->> 'servings')::smallint,
    image_path, p_recipe ->> 'imageUrl',
    jsonb_strip_nulls(jsonb_build_object('url', source_url, 'author', p_recipe ->> 'author'))
  )
  on conflict do nothing
  returning * into saved_recipe;

  if saved_recipe.id is null then
    select * into saved_recipe
    from public.recipes recipe
    where recipe.household_id = p_household_id
      and (recipe.id = p_recipe_id or (recipe.source_provider = provider and recipe.source_id = source_url))
    order by (recipe.id = p_recipe_id) desc
    limit 1;
    if saved_recipe.id is null then
      raise exception 'The recipe could not be saved' using errcode = '23505';
    end if;
    return jsonb_build_object('id', saved_recipe.id, 'imagePath', saved_recipe.image_storage_path);
  end if;

  for ingredient in select value from jsonb_array_elements(p_recipe -> 'ingredients') loop
    ingredient_position := ingredient_position + 1;
    ingredient_name := trim(ingredient ->> 'name');
    if coalesce(length(ingredient_name), 0) not between 1 and 1000
      or coalesce(length(trim(ingredient ->> 'displayName')), 0) not between 1 and 1000
      or coalesce(length(trim(ingredient ->> 'text')), 0) not between 1 and 1000
      or length(ingredient ->> 'unit') > 100
      or length(ingredient ->> 'category') > 100 then
      raise exception 'Invalid recipe ingredient' using errcode = '22023';
    end if;

    ingredient_key := lower(regexp_replace(ingredient_name, '\s+', ' ', 'g'));
    singular_key := case
      when ingredient_key ~ '(tomato|potato)es$' then regexp_replace(ingredient_key, 'es$', '')
      when ingredient_key ~ 'ies$' then regexp_replace(ingredient_key, 'ies$', 'y')
      when ingredient_key ~ 's$' and ingredient_key !~ '(ss|us|is)$' then regexp_replace(ingredient_key, 's$', '')
      else ingredient_key
    end;

    plural_key := case
      when singular_key ~ '(tomato|potato)$' then singular_key || 'es'
      when singular_key ~ '[^aeiou]y$' then regexp_replace(singular_key, 'y$', 'ies')
      else singular_key || 's'
    end;

    select item.id into ingredient_row_id from public.ingredients item
    where item.household_id = p_household_id
      and lower(trim(item.name)) in (ingredient_key, singular_key, plural_key)
    order by (lower(trim(item.name)) = ingredient_key) desc, item.created_at, item.id
    limit 1;

    if ingredient_row_id is null then
      insert into public.ingredients (household_id, source_provider, source_id, name, category)
      values (p_household_id, 'website', singular_key, ingredient_name, ingredient ->> 'category')
      on conflict (household_id, source_provider, source_id) do nothing
      returning id into ingredient_row_id;
      if ingredient_row_id is null then
        select item.id into strict ingredient_row_id from public.ingredients item
        where item.household_id = p_household_id
          and item.source_provider = 'website' and item.source_id = singular_key;
      end if;
    end if;

    insert into public.recipe_ingredients (
      household_id, recipe_id, ingredient_id, position, normalized_quantity, normalized_unit,
      display_text, shopping_text, source_text, source_data
    )
    values (
      p_household_id, saved_recipe.id, ingredient_row_id, ingredient_position,
      (ingredient ->> 'quantity')::numeric, ingredient ->> 'unit',
      ingredient ->> 'text', ingredient ->> 'text', ingredient ->> 'text',
      jsonb_build_object('name', ingredient ->> 'displayName')
    );
  end loop;

  if exists (
    select 1 from jsonb_array_elements_text(p_recipe -> 'instructions') as step(value)
    where coalesce(length(trim(step.value)), 0) not between 1 and 4000
  ) then
    raise exception 'Invalid recipe instruction' using errcode = '22023';
  end if;

  insert into public.recipe_steps (household_id, recipe_id, position, instruction)
  select p_household_id, saved_recipe.id, step.position::integer, trim(step.value)
  from jsonb_array_elements_text(p_recipe -> 'instructions') with ordinality as step(value, position);

  return jsonb_build_object('id', saved_recipe.id, 'imagePath', saved_recipe.image_storage_path);
end;
$$;

revoke all on function public.save_imported_recipe(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_imported_recipe(uuid, uuid, jsonb) to authenticated;

commit;
