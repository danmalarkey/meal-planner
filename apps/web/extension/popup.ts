import { extensionRecipeParam } from '../src/app/core/recipes/recipe-extension';
import { extension } from './browser-api';
import { captureRecipeFromTab } from './capture';
import { stageRecipe, takeRecipe } from './drafts';

declare const MEAL_PLANNER_ORIGIN: string;

const status = document.querySelector<HTMLElement>('#status')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;
retry.addEventListener('click', () => void captureRecipe());
void captureRecipe();

async function captureRecipe(): Promise<void> {
  status.textContent = 'Reading this recipe…';
  retry.hidden = true;

  let draft;
  try {
    const [tab] = await extension.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) throw new Error('Open a recipe page and try again.');
    draft = await captureRecipeFromTab(tab.id);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Couldn’t read the recipe.';
    retry.hidden = false;
    return;
  }

  const id = crypto.randomUUID();
  const destination = new URL('/recipes', MEAL_PLANNER_ORIGIN);
  destination.searchParams.set(extensionRecipeParam, id);

  try {
    await stageRecipe(id, draft);
    status.textContent = 'Opening the recipe in Meal Planner…';
    await extension.tabs.create({ url: destination.href });
    window.close();
  } catch {
    await takeRecipe(id).catch(() => null);
    status.textContent = 'Couldn’t open Meal Planner. Try again.';
    retry.hidden = false;
  }
}
