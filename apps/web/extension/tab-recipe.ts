import type { RecipeImportDraft } from '../src/app/core/recipes/recipe-import';
import { extension } from './browser-api';

export type TabRecipe =
  | { status: 'reading' }
  | { status: 'error'; message: string }
  | { status: 'review'; id: string; draft: RecipeImportDraft };

export function tabRecipeKey(tabId: number): string {
  return `tab-recipe:${tabId}`;
}

export async function readTabRecipe(tabId: number): Promise<TabRecipe | undefined> {
  const key = tabRecipeKey(tabId);
  return (await extension.storage.session.get(key))[key] as TabRecipe | undefined;
}

export function writeTabRecipe(tabId: number, recipe: TabRecipe): Promise<void> {
  return extension.storage.session.set({ [tabRecipeKey(tabId)]: recipe });
}
