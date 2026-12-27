import { isExtensionRecipeId, recipePageUrl } from '../src/app/core/recipes/recipe-extension';
import type { RecipeSessionOperations } from '../src/app/core/recipes/recipe-extension-session';
import { openMealPlanner, requestMealPlanner } from './account';
import { extension } from './browser-api';
import { safariSessionRequest, safariTabRequest, type SafariMessage, type SafariReply } from './safari-messages';

declare const MEAL_PLANNER_ORIGIN: string;
declare const MEAL_PLANNER_MATCH: string;

extension.runtime.onMessage.addListener((message, sender, respond) => {
  const request = message as SafariMessage | null;
  if (
    request?.type !== safariSessionRequest || sender.id !== extension.runtime.id ||
    !sender.tab || (sender.frameId !== undefined && sender.frameId !== 0) || !recipePageUrl(sender.url ?? sender.tab.url)
  ) return;

  if (request.operation === 'open') {
    if (request.input !== '/signin' && request.input !== '/settings') return;
    void openMealPlanner(request.input).then(() => respond({}), () => respond({ error: 'Couldn’t open Meal Planner.' }));
    return true;
  }

  const operation = request.operation;
  if (operation !== 'account' && operation !== 'photo' && operation !== 'save') return;
  if (operation === 'save' && !isExtensionRecipeId((request.input as { recipeId?: unknown } | null)?.recipeId)) return;
  void send(operation, request.input, sender.tab.windowId).then(respond, (error: Error) => respond({ error: error.message }));
  return true;
});

async function send(operation: keyof RecipeSessionOperations, input: unknown, windowId: number | undefined): Promise<SafariReply> {
  const tabs = windowId === undefined ? [] : await extension.tabs.query({ url: [MEAL_PLANNER_MATCH], windowId });
  for (const tab of tabs) {
    if (tab.id === undefined || !tab.url || new URL(tab.url).origin !== MEAL_PLANNER_ORIGIN) continue;
    try {
      await extension.scripting.executeScript({ target: { tabId: tab.id }, files: ['safari-site.js'] });
      const reply = await extension.tabs.sendMessage<SafariReply>(tab.id, {
        type: safariTabRequest, operation, input
      }, { frameId: 0 });
      if (reply) return reply;
    } catch {
      // The chosen Meal Planner tab may have closed while opening the drawer.
    }
  }

  const result = await requestMealPlanner(operation, input as RecipeSessionOperations[typeof operation]['input']);
  return { result };
}
