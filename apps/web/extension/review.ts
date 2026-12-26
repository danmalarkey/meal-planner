import { isExtensionRecipeId, recipePageUrl } from '../src/app/core/recipes/recipe-extension';
import type { RecipeExtensionAccount } from '../src/app/core/recipes/recipe-extension-session';
import type { RecipeImportDraft } from '../src/app/core/recipes/recipe-import';
import { mealPlannerOrigin, openMealPlanner, requestMealPlanner } from './account';
import { extension } from './browser-api';
import { readTabRecipe, tabRecipeKey, type TabRecipe } from './tab-recipe';

const status = document.querySelector<HTMLElement>('#status')!;
const form = document.querySelector<HTMLFormElement>('#review-form')!;
const fields = form.querySelector('fieldset')!;
const actions = document.querySelector<HTMLElement>('#actions')!;
const accountStatus = document.querySelector<HTMLElement>('#account-status')!;
const photo = document.querySelector<HTMLImageElement>('#photo-preview')!;
const photoLink = form.elements.namedItem('imageUrl') as HTMLInputElement;
const removePhoto = document.querySelector<HTMLButtonElement>('#remove-photo')!;
const sourceLink = document.querySelector<HTMLAnchorElement>('#source-link')!;
const savedLink = document.querySelector<HTMLAnchorElement>('#view-saved')!;
const connect = document.querySelector<HTMLButtonElement>('#connect')!;
const switchAccount = document.querySelector<HTMLButtonElement>('#switch-account')!;
const save = document.querySelector<HTMLButtonElement>('#save')!;

let tabId: number | undefined;
let recipe: Extract<TabRecipe, { status: 'review' }> | undefined;
let account: RecipeExtensionAccount | null = null;
let accountRequest: Promise<void> | undefined;
let accountMessage = 'Checking your Meal Planner account…';
let saving = false;
let changingAccount = false;
let previewRevision = 0;

connect.addEventListener('click', () => void connectAccount());
switchAccount.addEventListener('click', () => void connectAccount(true));
form.addEventListener('submit', (event) => {
  event.preventDefault();
  void saveRecipe();
});
photoLink.addEventListener('input', clearPhotoPreview);
photoLink.addEventListener('change', () => void loadPhotoPreview());
removePhoto.addEventListener('click', () => {
  photoLink.value = '';
  photoLink.focus();
  clearPhotoPreview();
});
window.addEventListener('focus', () => void loadAccount());
void initializeTab();
void loadAccount();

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
  if (tabId !== id) return;
  if (captured?.status === 'review' && recipe?.id === captured.id) return;

  recipe = captured?.status === 'review' ? captured : undefined;
  status.textContent = captured?.status === 'reading' ? 'Reading this recipe…' : '';
  form.hidden = !recipe;
  actions.hidden = !recipe;
  savedLink.hidden = true;

  if (!recipe) {
    status.textContent = captured?.status === 'error' ? captured.message
      : captured?.status === 'reading' ? 'Reading this recipe…'
      : 'Click the Meal Planner toolbar button on a recipe page.';
    return;
  }

  const draft = recipe.draft;
  for (const [name, value] of Object.entries({
    title: draft.title,
    servings: draft.servings,
    minutes: draft.minutes,
    ingredients: draft.ingredients.join('\n'),
    instructions: draft.instructions.join('\n'),
    imageUrl: draft.imageUrl
  })) {
    const field = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement;
    field.value = String(value ?? '');
  }
  sourceLink.href = draft.sourceUrl!;
  clearPhotoPreview();
  renderAccount();
  void loadPhotoPreview();
}

function loadAccount(): Promise<void> {
  accountRequest ??= requestMealPlanner('account', {})
    .then((current) => {
      const accountChanged = account?.userId !== current?.userId || account?.householdId !== current?.householdId;
      account = current;
      accountMessage = account ? `Saving to ${account.householdName}` : 'Sign in to Meal Planner to save to your household.';
      if (accountChanged) {
        clearPhotoPreview();
        void loadPhotoPreview();
      }
    })
    .catch((error: Error) => {
      account = null;
      accountMessage = error.message;
    })
    .finally(() => {
      accountRequest = undefined;
      renderAccount();
    });
  return accountRequest;
}

function renderAccount(): void {
  accountStatus.textContent = accountMessage;
  connect.hidden = !!account || !!accountRequest;
  switchAccount.hidden = !account;
  save.hidden = !account;
  fields.disabled = saving;
  save.disabled = saving || changingAccount;
  switchAccount.disabled = saving || changingAccount;
  connect.disabled = changingAccount;
}

async function connectAccount(switching = false): Promise<void> {
  if (changingAccount || saving) return;
  changingAccount = true;
  renderAccount();
  try {
    await openMealPlanner(switching ? '/settings' : '/signin');
  } catch {
    status.textContent = 'Couldn’t open sign-in. Please try again.';
  } finally {
    changingAccount = false;
    renderAccount();
  }
}

function clearPhotoPreview(): void {
  previewRevision++;
  photo.hidden = true;
  photo.removeAttribute('src');
  removePhoto.hidden = !photoLink.value.trim();
}

async function loadPhotoPreview(): Promise<void> {
  const url = recipePageUrl(photoLink.value);
  if (!account || !recipe || !url) return;
  const revision = ++previewRevision;
  try {
    const { imagePreview } = await requestMealPlanner('photo', { url, account });
    if (revision === previewRevision && imagePreview && /^data:image\/(?:jpeg|png|webp);base64,/.test(imagePreview)) {
      photo.src = imagePreview;
      photo.hidden = false;
    }
  } catch {
    // The recipe draft stays available when a photo preview cannot be fetched.
  }
}

async function saveRecipe(): Promise<void> {
  if (!recipe || !account || saving || changingAccount) return;
  const { id, draft } = recipe;
  const destination = account;
  const formData = new FormData(form);
  const value = (key: string) => String(formData.get(key) ?? '').trim();
  const imageUrl = value('imageUrl');
  const edited: RecipeImportDraft = {
    ...draft,
    title: value('title'),
    servings: Number(value('servings')),
    minutes: value('minutes') ? Number(value('minutes')) : null,
    imageUrl: recipePageUrl(imageUrl),
    ingredients: lines(value('ingredients')),
    instructions: lines(value('instructions'))
  };
  if (!edited.title || !edited.ingredients.length || !edited.instructions.length) {
    status.textContent = 'Enter a recipe title, ingredients, and directions.';
    return;
  }
  if (imageUrl && !edited.imageUrl) {
    status.textContent = 'Use an HTTPS photo link or choose Remove photo.';
    photoLink.focus();
    return;
  }

  saving = true;
  status.textContent = 'Saving recipe…';
  renderAccount();
  try {
    const result = await requestMealPlanner('save', { recipeId: id, draft: edited, account: destination });
    if (!isExtensionRecipeId(result?.id)) throw new Error('Couldn’t save the recipe. Try again.');
    if (recipe?.id !== id) return;

    form.hidden = true;
    actions.hidden = true;
    status.textContent = `Saved to ${destination.householdName}${result.photoSkipped ? ' without a photo' : ''}.`;
    savedLink.href = new URL(`/recipes/${result.id}`, mealPlannerOrigin).href;
    savedLink.hidden = false;
  } catch (error) {
    if (recipe?.id === id) status.textContent = error instanceof Error ? error.message : 'Couldn’t save the recipe. Try again.';
    void loadAccount();
  } finally {
    saving = false;
    renderAccount();
  }
}

function lines(value: string): string[] {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}
