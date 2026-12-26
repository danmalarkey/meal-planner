import { recipePageUrl } from '../src/app/core/recipes/recipe-extension';
import { extension } from './browser-api';
import { captureRecipeFromTab } from './capture';
import { readTabRecipe, tabRecipeKey, writeTabRecipe } from './tab-recipe';

const captures = new Map<number, string>();

extension.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') void extension.tabs.create({ url: extension.runtime.getURL('connect.html') }).catch(() => undefined);
});

extension.action.onClicked.addListener((tab) => {
  if (tab.id === undefined || tab.windowId === undefined) return;
  void extension.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  void capture(tab.id, recipePageUrl(tab.url)).catch(() => undefined);
});

extension.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading' || change.url) forget(tabId);
});
extension.tabs.onRemoved.addListener(forget);

async function capture(tabId: number, url: string | null): Promise<void> {
  if (captures.has(tabId)) return;
  const id = crypto.randomUUID();
  captures.set(tabId, id);
  try {
    const existing = await readTabRecipe(tabId);
    if (captures.get(tabId) !== id || (existing?.status === 'review' && existing.draft.sourceUrl === url)) return;

    await writeTabRecipe(tabId, { status: 'reading' });
    const draft = await captureRecipeFromTab(tabId);
    if (captures.get(tabId) === id) await writeTabRecipe(tabId, { status: 'review', id, draft });
  } catch (error) {
    if (captures.get(tabId) === id) {
      await writeTabRecipe(tabId, {
        status: 'error',
        message: error instanceof Error ? error.message : 'Couldn’t read the recipe.'
      });
    }
  } finally {
    if (captures.get(tabId) === id) captures.delete(tabId);
  }
}

function forget(tabId: number): void {
  captures.delete(tabId);
  void extension.storage.session.remove(tabRecipeKey(tabId)).catch(() => undefined);
}
