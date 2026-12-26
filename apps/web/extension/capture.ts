import { readStructuredRecipe } from '../../../supabase/functions/import-recipe/recipe-data';
import { recipePageUrl } from '../src/app/core/recipes/recipe-extension';
import type { RecipeImportDraft } from '../src/app/core/recipes/recipe-import';
import { extension } from './browser-api';

export async function captureRecipeFromTab(tabId: number): Promise<RecipeImportDraft> {
  let page: ReturnType<typeof readPage> | undefined;
  try {
    const [result] = await extension.scripting.executeScript({ target: { tabId }, func: readPage });
    page = result?.result;
  } catch {
    throw new Error('Allow the extension to access the recipe page, then try again.');
  }

  const sourceUrl = recipePageUrl(page?.url);
  const recipe = page && sourceUrl ? readStructuredRecipe(page.blocks) : null;
  if (!recipe?.title || !recipe.ingredients.length || !recipe.instructions.length || !sourceUrl) {
    throw new Error('No complete recipe found. Open the recipe’s own page and try again.');
  }

  const { image, ...fields } = recipe;
  return { ...fields, sourceUrl, imageUrl: recipePageUrl(image, sourceUrl) };
}

function readPage(): { url: string; blocks: string[] } {
  const blocks: string[] = [];
  let remaining = 2 * 1024 * 1024;
  for (const script of document.querySelectorAll('script[type]')) {
    if (script.getAttribute('type')?.trim().toLowerCase() !== 'application/ld+json') continue;
    const text = script.textContent;
    if (!text || text.length > remaining) continue;
    blocks.push(text);
    remaining -= text.length;
  }
  return { url: location.href, blocks };
}
