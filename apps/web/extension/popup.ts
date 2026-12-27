import { extension } from './browser-api';
import { captureRecipeFromTab } from './capture';
import { safariShowDrawer, type SafariReply } from './safari-messages';

declare const MEAL_PLANNER_MATCH: string;

const status = document.querySelector<HTMLElement>('#status')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;
const allow = document.querySelector<HTMLButtonElement>('#allow-meal-planner')!;
const mealPlannerPermission = { origins: [MEAL_PLANNER_MATCH] };

retry.addEventListener('click', () => void start());
allow.addEventListener('click', () => {
  void extension.permissions.request(mealPlannerPermission).then((granted) => {
    if (granted) void captureRecipe();
    else status.textContent = 'Allow access to Meal Planner to review and save this recipe here.';
  }).catch(() => {
    status.textContent = 'Open Safari’s Extensions settings and allow Save to Meal Planner to access the Meal Planner website.';
  });
});
void start();

async function start(): Promise<void> {
  retry.hidden = true;
  try {
    if (await extension.permissions.contains(mealPlannerPermission)) {
      await captureRecipe();
      return;
    }
    status.textContent = 'Allow access to your Meal Planner account so you can save the recipe from this page.';
    allow.hidden = false;
  } catch {
    status.textContent = 'Couldn’t check Safari’s website permissions. Try again.';
    retry.hidden = false;
  }
}

async function captureRecipe(): Promise<void> {
  status.textContent = 'Reading this recipe…';
  allow.hidden = true;
  retry.hidden = true;
  try {
    const [tab] = await extension.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) throw new Error('Open a recipe page and try again.');
    const draft = await captureRecipeFromTab(tab.id);
    await extension.scripting.executeScript({ target: { tabId: tab.id }, files: ['safari-drawer.js'] });
    const reply = await extension.tabs.sendMessage<SafariReply>(tab.id, {
      type: safariShowDrawer, recipeId: crypto.randomUUID(), draft
    }, { frameId: 0 });
    if (reply?.result !== true) throw new Error('Couldn’t open the recipe drawer. Try again.');
    window.close();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Couldn’t read the recipe.';
    retry.hidden = false;
  }
}
