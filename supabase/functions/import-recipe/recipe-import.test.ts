import assert from 'node:assert/strict';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { saveRecipe } from './index.ts';
import { isPublicAddress, publicUrl } from './public-resource.ts';
import { readRecipeData } from './recipe-data.ts';

Deno.test('saves the recipe when the photo URL cannot be imported', async () => {
  const householdId = '00000000-0000-0000-0000-000000000001';
  const recipeId = '00000000-0000-0000-0000-000000000002';
  const lookup = {
    select: () => lookup,
    eq: () => lookup,
    maybeSingle: async () => ({ data: null, error: null })
  };
  const sourceUrl = 'https://example.com/tomato-salad';
  const ingredients = [{ name: 'tomatoes', category: 'Produce', quantity: 2, displayName: 'tomatoes', text: '2 tomatoes' }];
  const instructions = ['Slice the tomatoes.'];
  let saveCalled = false;
  const client = {
    from: () => lookup,
    storage: { from: () => ({ upload: () => assert.fail('An unusable photo should not be uploaded') }) },
    rpc: async (method: string, args: Record<string, unknown>) => {
      assert.equal(method, 'save_imported_recipe');
      assert.equal(args.p_household_id, householdId);
      assert.deepEqual(args.p_recipe, {
        title: 'Tomato salad',
        servings: 2,
        minutes: null,
        author: null,
        sourceUrl,
        imageUrl: null,
        imagePath: null,
        ingredients: [{ ...ingredients[0], unit: null }],
        instructions
      });
      saveCalled = true;
      return { data: { id: recipeId, imagePath: null }, error: null };
    }
  } as unknown as SupabaseClient;

  const result = await saveRecipe(client, householdId, {
    recipeId,
    recipe: { title: 'Tomato salad', servings: 2, sourceUrl, imageUrl: 'about:blank', ingredients, instructions }
  });

  assert.equal(saveCalled, true);
  assert.deepEqual(result, { id: recipeId, photoSkipped: true });
});

Deno.test('extracts linked Recipe data and flattens instruction sections in order', () => {
  const recipe = readRecipeData(`
    <script type="application/ld+json">not valid JSON</script>
    <script TYPE="application/ld+json">
    {"@graph":[{"@type":"WebPage"},{"@type":["Thing","https://schema.org/Recipe"],
      "name":"Tomatoes &amp; basil","recipeYield":["Makes 4 servings"],"totalTime":"PT1H15M",
      "recipeIngredient":["2 tomatoes","½ cup basil"],"author":{"name":"Test kitchen"},
      "image":[{"contentUrl":"/tomatoes.jpg"}],"recipeInstructions":[
        {"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Slice the tomatoes."}]},
        {"@type":"HowToStep","text":"Add the basil."}
      ]}]}
    </script>
  `);
  assert.deepEqual(recipe, {
    title: 'Tomatoes & basil',
    servings: 4,
    minutes: 75,
    ingredients: ['2 tomatoes', '½ cup basil'],
    instructions: ['Slice the tomatoes.', 'Add the basil.'],
    author: 'Test kitchen',
    image: '/tomatoes.jpg'
  });
});

Deno.test('rejects nonpublic addresses and validates redirect targets with the same policy', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '169.254.1.2', '::1', 'fc00::1', '::ffff:10.0.0.1']) {
    assert.equal(isPublicAddress(address), false);
  }
  assert.equal(isPublicAddress('1.1.1.1'), true);
  const base = publicUrl('https://www.iana.org/recipe#details');
  assert.equal(base.hash, '');
  assert.throws(() => publicUrl('https://localhost/recipe', base));
  assert.throws(() => publicUrl('http://www.iana.org/recipe', base));
});
