import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { HttpError } from '../_shared/http.ts';
import { requiredEnvironmentValue } from '../_shared/environment.ts';
import { publicUrl, readPublicResource } from './public-resource.ts';
import { readRecipeData } from './recipe-data.ts';

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const MAX_REQUEST_BYTES = 768 * 1024;
const MAX_RECIPE_LINES = 120;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    try {
      const authorization = request.headers.get('Authorization') ?? '';
      const jwt = authorization.match(/^Bearer\s+(\S+)$/i)?.[1];
      if (!jwt) throw new HttpError(401, 'Sign in to add a recipe.');

      const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}');
      const client = createClient(
        requiredEnvironmentValue('SUPABASE_URL'),
        keys.default ?? requiredEnvironmentValue('SUPABASE_ANON_KEY'),
        { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } }
      );
      const { data: auth, error: authError } = await client.auth.getUser(jwt);
      if (authError || !auth.user) throw new HttpError(401, 'Sign in again to add a recipe.');

      const body = await readRequest(request);
      const householdId = uuid(body.householdId);
      const { data: member, error: membershipError } = await client.from('household_members')
        .select('household_id')
        .eq('household_id', householdId)
        .eq('user_id', auth.user.id)
        .maybeSingle();
      if (membershipError) throw membershipError;
      if (!member) throw new HttpError(403, 'You do not have access to that household.');

      if (body.action === 'preview') return json(await previewRecipe(text(body.url, 2000)));
      if (body.action === 'preview-photo') return json(await previewPhoto(text(body.url, 2000)));
      if (body.action === 'save') return json(await saveRecipe(client, householdId, body));
      throw new HttpError(400, 'Choose whether to preview or save the recipe.');
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error('Recipe import failed', error instanceof Error ? error.name : 'Database or storage error');
      return json({ error: 'The recipe could not be imported. Try again.' }, 500);
    }
  }
};

async function previewRecipe(value: string) {
  const page = await readPublicResource(publicUrl(value), MAX_HTML_BYTES, 'text/html, application/xhtml+xml');
  if (!['text/html', 'application/xhtml+xml'].includes(page.type)) {
    throw new HttpError(422, 'This link did not return a recipe webpage.');
  }
  const recipe = readRecipeData(page.bytes.toString('utf8'));
  if (!recipe?.title || !recipe.ingredients.length || !recipe.instructions.length) {
    throw new HttpError(422, 'We couldn’t find a complete recipe on this page. You can enter it manually.');
  }

  const { image, ...draft } = recipe;
  const photo = image ? await previewPhoto(image, page.url) : { imageUrl: null, imagePreview: null };
  return { ...draft, sourceUrl: page.url.href, ...photo };
}

async function previewPhoto(image: string, base?: URL) {
  let imageUrl: string | null = null;
  let imagePreview: string | null = null;
  try {
    imageUrl = publicUrl(image, base).href;
    const photo = await readPhoto(imageUrl, 1024 * 1024);
    imagePreview = `data:${photo.contentType};base64,${photo.bytes.toString('base64')}`;
  } catch {
    // A missing preview doesn't prevent reviewing or saving the rest of the recipe.
  }

  return { imageUrl, imagePreview };
}

export async function saveRecipe(client: SupabaseClient, householdId: string, body: Record<string, unknown>) {
  if (!isRecord(body.recipe)) throw new HttpError(400, 'Review the recipe before saving.');
  const recipe = body.recipe;
  const id = uuid(body.recipeId);
  const sourceUrl = recipe.sourceUrl ? publicUrl(text(recipe.sourceUrl, 2000)).href : null;
  const wantsPhoto = Boolean(recipe.imageUrl);
  const title = text(recipe.title, 300);
  const servings = wholeNumber(recipe.servings, 1000);
  const minutes = recipe.minutes == null ? null : wholeNumber(recipe.minutes, 14400);
  const author = recipe.author ? text(recipe.author, 300) : null;
  const ingredients = list(recipe.ingredients).map((ingredient) => {
    if (!isRecord(ingredient)) throw new HttpError(400, 'Check the ingredient list.');
    const quantity = ingredient.quantity;
    if (quantity !== null && (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0 || quantity >= 100_000_000)) {
      throw new HttpError(400, 'Check the ingredient quantities.');
    }
    return {
      name: text(ingredient.name, 1000),
      category: text(ingredient.category, 100),
      quantity,
      unit: ingredient.unit ? text(ingredient.unit, 100) : null,
      displayName: text(ingredient.displayName, 1000),
      text: text(ingredient.text, 1000)
    };
  });
  const instructions = list(recipe.instructions).map((instruction) => text(instruction, 4000));

  let existing = await client.from('recipes').select('id,image_storage_path').eq('household_id', householdId).eq('id', id).maybeSingle();
  if (!existing.error && !existing.data && sourceUrl) {
    existing = await client.from('recipes').select('id,image_storage_path').eq('household_id', householdId)
      .eq('source_provider', 'website').eq('source_id', sourceUrl).maybeSingle();
  }
  if (existing.error) throw existing.error;
  if (existing.data) {
    return { id: existing.data.id as string, photoSkipped: wantsPhoto && !existing.data.image_storage_path };
  }

  const bucket = client.storage.from('recipe-images');
  let imageUrl: string | null = null;
  let imagePath: string | null = null;
  if (wantsPhoto) {
    let pendingPath: string | null = null;
    try {
      const url = publicUrl(text(recipe.imageUrl, 2000)).href;
      const photo = await readPhoto(url);
      pendingPath = `${householdId}/${id}/${crypto.randomUUID()}.${photo.extension}`;
      const { error } = await bucket.upload(pendingPath, new Uint8Array(photo.bytes), {
        contentType: photo.contentType
      });
      if (error) throw error;
      imageUrl = url;
      imagePath = pendingPath;
    } catch {
      if (pendingPath) await bucket.remove([pendingPath]).catch(() => undefined);
    }
  }

  const { data, error } = await client.rpc('save_imported_recipe', {
    p_household_id: householdId,
    p_recipe_id: id,
    p_recipe: { title, servings, minutes, author, sourceUrl, imageUrl, imagePath, ingredients, instructions }
  });
  if (error) {
    if (imagePath) {
      const lookup = await client.from('recipes').select('image_storage_path').eq('id', id).maybeSingle();
      if (!lookup.error && lookup.data?.image_storage_path !== imagePath) await bucket.remove([imagePath]);
    }
    throw error;
  }

  if (imagePath && data.imagePath !== imagePath) await bucket.remove([imagePath]);
  return { id: data.id as string, photoSkipped: wantsPhoto && !data.imagePath };
}

async function readPhoto(value: string, limit = MAX_PHOTO_BYTES) {
  const { bytes } = await readPublicResource(publicUrl(value), limit, 'image/jpeg, image/png, image/webp');
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { bytes, contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    return { bytes, contentType: 'image/png', extension: 'png' };
  }
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') {
    return { bytes, contentType: 'image/webp', extension: 'webp' };
  }
  throw new HttpError(422, 'Use a JPEG, PNG, or WebP image.');
}

async function readRequest(request: Request): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'A JSON request is required.');
  const decoder = new TextDecoder();
  let size = 0;
  let input = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_REQUEST_BYTES) {
      await reader.cancel();
      throw new HttpError(413, 'The recipe is too large to save.');
    }
    input += decoder.decode(value, { stream: true });
  }
  try {
    const data: unknown = JSON.parse(input + decoder.decode());
    if (isRecord(data)) return data;
  } catch {
    // Report invalid or non-object JSON in the same way.
  }
  throw new HttpError(400, 'A valid JSON request is required.');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_RECIPE_LINES) {
    throw new HttpError(400, 'Enter between 1 and 120 ingredients and instructions.');
  }
  return value;
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(400, 'Invalid recipe or household.');
  return value.toLowerCase();
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, 'Check the recipe fields and try again.');
  }
  return value.trim();
}

function wholeNumber(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
    throw new HttpError(400, 'Enter a positive whole number for servings and cooking time.');
  }
  return value;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });
}
