import {
  extensionDraftRequest,
  extensionDraftResponse,
  extensionRecipeParam,
  isExtensionRecipeId
} from '../src/app/core/recipes/recipe-extension';
import { takeRecipe } from './drafts';

declare const MEAL_PLANNER_ORIGIN: string;

let transferring = false;

window.addEventListener('message', async (event: MessageEvent) => {
  if (
    transferring || location.origin !== MEAL_PLANNER_ORIGIN ||
    event.source !== window || event.origin !== MEAL_PLANNER_ORIGIN
  ) return;
  const id = event.data?.id;
  if (
    event.data?.type !== extensionDraftRequest || !isExtensionRecipeId(id) ||
    location.pathname !== '/recipes' || new URLSearchParams(location.search).get(extensionRecipeParam) !== id
  ) return;

  transferring = true;
  try {
    const draft = await takeRecipe(id).catch(() => null);
    window.postMessage({ type: extensionDraftResponse, id, draft }, location.origin);
  } finally {
    transferring = false;
  }
});
