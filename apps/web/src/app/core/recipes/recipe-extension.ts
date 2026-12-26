import type { RecipeImportDraft } from './recipe-import';

export const extensionRecipeParam = 'extensionRecipe';
export const extensionDraftRequest = 'meal-planner:request-extension-recipe';
export const extensionDraftResponse = 'meal-planner:extension-recipe';

export function isExtensionRecipeId(value: unknown): value is string {
  return typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
}

export function recipePageUrl(value: unknown, base?: string): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    url.hash = '';
    return url.href.length <= 2000 ? url.href : null;
  } catch {
    return null;
  }
}

export function requestExtensionRecipe(id: string): Promise<RecipeImportDraft | null> {
  return new Promise((resolve) => {
    const finish = (draft: RecipeImportDraft | null) => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
      resolve(draft);
    };
    const receive = (event: MessageEvent) => {
      if (
        event.source === window && event.origin === window.location.origin &&
        event.data?.type === extensionDraftResponse && event.data.id === id
      ) {
        finish(extensionRecipeDraft(event.data.draft));
      }
    };
    const timeout = window.setTimeout(() => finish(null), 4000);
    window.addEventListener('message', receive);
    window.postMessage({ type: extensionDraftRequest, id }, window.location.origin);
  });
}

export function extensionRecipeDraft(value: unknown): RecipeImportDraft | null {
  if (!value || typeof value !== 'object') return null;
  const draft = value as Record<string, unknown>;
  const sourceUrl = recipePageUrl(draft['sourceUrl']);
  const title = draft['title'];
  const ingredients = recipeLines(draft['ingredients'], 1000);
  const instructions = recipeLines(draft['instructions'], 4000);
  if (!sourceUrl || typeof title !== 'string' || !title.trim() || title.length > 300 || !ingredients || !instructions) {
    return null;
  }

  return {
    title: title.trim(),
    sourceUrl,
    ingredients,
    instructions,
    servings: positiveInteger(draft['servings'], 1000),
    minutes: positiveInteger(draft['minutes'], 14400),
    author: typeof draft['author'] === 'string' ? draft['author'].trim().slice(0, 300) || null : null,
    imageUrl: recipePageUrl(draft['imageUrl'])
  };
}

function recipeLines(value: unknown, limit: number): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 120) return null;
  return value.every((line) => typeof line === 'string' && line.trim() && line.length <= limit) ? value : null;
}

function positiveInteger(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= max ? value : null;
}
