import { isExtensionRecipeId } from '../src/app/core/recipes/recipe-extension';
import {
  recipeSessionPath, recipeSessionReady, recipeSessionRequest, recipeSessionResponse
} from '../src/app/core/recipes/recipe-extension-session';
import { extension } from './browser-api';

declare const MEAL_PLANNER_ORIGIN: string;
declare const MEAL_PLANNER_API_ORIGIN: string;

if (location.origin === MEAL_PLANNER_ORIGIN && location.pathname === recipeSessionPath && window.parent !== window) {
  const extensionOrigin = extension.runtime.getURL('').replace(/\/$/, '');
  const pending = new Set<string>();

  window.addEventListener('message', (event: MessageEvent) => {
    const message = event.data;
    if (event.source === window.parent && event.origin === extensionOrigin && message?.type === recipeSessionRequest) {
      if (!isExtensionRecipeId(message.id) || pending.has(message.id)) return;
      pending.add(message.id);
      window.postMessage({ ...message, project: MEAL_PLANNER_API_ORIGIN }, location.origin);
    } else if (event.source === window && event.origin === location.origin) {
      if (message?.type === recipeSessionReady) window.parent.postMessage(message, extensionOrigin);
      if (message?.type === recipeSessionResponse && pending.delete(message.id)) {
        window.parent.postMessage(message, extensionOrigin);
      }
    }
  });
}
