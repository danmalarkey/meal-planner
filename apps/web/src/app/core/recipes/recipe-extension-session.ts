import type { RecipeImportDraft, RecipeImportResult } from './recipe-import';

export const recipeSessionPath = '/extension/session';
export const recipeSessionReady = 'meal-planner:recipe-session-ready';
export const recipeSessionRequest = 'meal-planner:recipe-session-request';
export const recipeSessionResponse = 'meal-planner:recipe-session-response';
export const safariSessionReadyEvent = 'meal-planner-safari-session-ready';
export const safariSessionRequestEvent = 'meal-planner-safari-session-request';
export const safariSessionResponseEvent = 'meal-planner-safari-session-response';

export interface RecipeExtensionAccount {
  userId: string;
  householdId: string;
  householdName: string;
}

export interface RecipeSessionOperations {
  account: { input: Record<string, never>; output: RecipeExtensionAccount | null };
  photo: { input: { url: string; account: RecipeExtensionAccount }; output: { imagePreview: string | null } };
  save: {
    input: { recipeId: string; draft: RecipeImportDraft; account: RecipeExtensionAccount };
    output: RecipeImportResult;
  };
}
