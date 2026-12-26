import type { RecipeImportDraft } from '../src/app/core/recipes/recipe-import';
import { extension } from './browser-api';

const draftPrefix = 'recipe-draft:';
const draftLifetimeMs = 30 * 60 * 1000;

interface PendingRecipe {
  draft: RecipeImportDraft;
  expiresAt: number;
}

export async function stageRecipe(id: string, draft: RecipeImportDraft): Promise<void> {
  const storage = extension.storage.local;
  const now = Date.now();
  const entries = Object.entries(await storage.get(null));
  const expired = entries
    .filter(([key, value]) => key.startsWith(draftPrefix) && !currentRecipe(value, now))
    .map(([key]) => key);
  if (expired.length) await storage.remove(expired);
  await storage.set({ [draftPrefix + id]: { draft, expiresAt: now + draftLifetimeMs } });
}

export async function takeRecipe(id: string): Promise<RecipeImportDraft | null> {
  const storage = extension.storage.local;
  const key = draftPrefix + id;
  const entry = (await storage.get(key))[key];
  await storage.remove(key);
  return currentRecipe(entry, Date.now()) ? entry.draft : null;
}

function currentRecipe(value: unknown, now: number): value is PendingRecipe {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<PendingRecipe>;
  return typeof entry.expiresAt === 'number' && entry.expiresAt > now && !!entry.draft;
}
