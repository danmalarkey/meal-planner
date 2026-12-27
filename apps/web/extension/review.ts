import { openMealPlanner, requestMealPlanner } from './account';
import { extension } from './browser-api';
import { mountReview } from './review-form';
import { readTabRecipe, tabRecipeKey } from './tab-recipe';

const review = mountReview(document, requestMealPlanner, openMealPlanner);
let tabId: number | undefined;

window.addEventListener('focus', () => void review.loadAccount());
void initializeTab();
void review.loadAccount();

async function initializeTab(): Promise<void> {
  const windowId = (await extension.windows.getCurrent()).id;
  if (windowId === undefined) return;
  extension.tabs.onActivated.addListener((event) => {
    if (event.windowId === windowId) void showTab(event.tabId);
  });
  extension.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && tabId !== undefined && Object.hasOwn(changes, tabRecipeKey(tabId))) {
      void showTab(tabId);
    }
  });
  const [tab] = await extension.tabs.query({ active: true, windowId });
  await showTab(tab?.id);
}

async function showTab(id: number | undefined): Promise<void> {
  tabId = id;
  const captured = id === undefined ? undefined : await readTabRecipe(id);
  if (tabId === id) review.showRecipe(captured);
}
