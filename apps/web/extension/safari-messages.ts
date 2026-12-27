import type { RecipeSessionOperations } from '../src/app/core/recipes/recipe-extension-session';
import type { RecipeImportDraft } from '../src/app/core/recipes/recipe-import';

export const safariShowDrawer = 'meal-planner:safari-show-drawer';
export const safariSessionRequest = 'meal-planner:safari-session-request';
export const safariTabRequest = 'meal-planner:safari-tab-request';

export type SafariMessage =
  | { type: typeof safariShowDrawer; recipeId: string; draft: RecipeImportDraft }
  | { type: typeof safariSessionRequest; operation: keyof RecipeSessionOperations; input: unknown }
  | { type: typeof safariSessionRequest; operation: 'open'; input: '/signin' | '/settings' }
  | { type: typeof safariTabRequest; operation: keyof RecipeSessionOperations; input: unknown };

export interface SafariReply {
  result?: unknown;
  error?: string;
}
