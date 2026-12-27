import { extensionRecipeDraft, isExtensionRecipeId } from '../src/app/core/recipes/recipe-extension';
import type { RecipeImportDraft } from '../src/app/core/recipes/recipe-import';
import type { RecipeSessionOperations } from '../src/app/core/recipes/recipe-extension-session';
import foundations from '../../../packages/design-system/_foundations.scss';
import reviewMarkup from './review.html';
import reviewStyles from './review.css';
import { extension } from './browser-api';
import { mountReview, type RequestMealPlanner } from './review-form';
import { safariSessionRequest, safariShowDrawer, type SafariMessage, type SafariReply } from './safari-messages';

const context = globalThis as typeof globalThis & { mealPlannerSafariDrawerListening?: boolean };
let activeDrawer: { source: string | null; close(): void } | undefined;

if (!context.mealPlannerSafariDrawerListening) {
  context.mealPlannerSafariDrawerListening = true;
  extension.runtime.onMessage.addListener((message, sender, respond) => {
    const request = message as SafariMessage | null;
    if (sender.id !== extension.runtime.id || request?.type !== safariShowDrawer) return;
    const draft = extensionRecipeDraft(request.draft);
    if (!draft || !isExtensionRecipeId(request.recipeId)) return;
    showDrawer(request.recipeId, draft);
    respond({ result: true });
  });
}

const requestMealPlanner: RequestMealPlanner = async <K extends keyof RecipeSessionOperations>(
  operation: K, input: RecipeSessionOperations[K]['input']
) => {
  const reply = await extension.runtime.sendMessage<SafariReply>({ type: safariSessionRequest, operation, input });
  if (!reply || reply.error) throw new Error(reply?.error ?? 'Couldn’t connect to Meal Planner.');
  return reply.result as RecipeSessionOperations[K]['output'];
};

async function openMealPlanner(path: '/signin' | '/settings'): Promise<void> {
  const reply = await extension.runtime.sendMessage<SafariReply>({ type: safariSessionRequest, operation: 'open', input: path });
  if (!reply || reply.error) throw new Error(reply?.error ?? 'Couldn’t open Meal Planner.');
}

function showDrawer(id: string, draft: RecipeImportDraft): void {
  if (activeDrawer?.source === draft.sourceUrl) return;
  activeDrawer?.close();

  const previousFocus = document.activeElement;
  const host = document.createElement('aside');
  host.setAttribute('aria-label', 'Save to Meal Planner');
  const shadow = host.attachShadow({ mode: 'closed' });
  const layout = document.createElement('div');
  layout.className = 'review-drawer';
  const markup = new DOMParser().parseFromString(reviewMarkup, 'text/html');
  layout.append(...markup.body.children);
  shadow.append(layout);

  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    ${foundations.replace(/:root|html\.ui-theme-green/g, ':host')}
    ${reviewStyles}
    :host {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 2147483647;
      width: min(26rem, 100vw);
    }

    @media (prefers-reduced-motion: no-preference) {
      .review-drawer {
        animation: safari-drawer-enter var(--transition-fast) var(--easing-standard);
      }
    }

    @keyframes safari-drawer-enter {
      from { transform: translateX(100%); }
      to { transform: translateX(0); }
    }
  `);
  shadow.adoptedStyleSheets = [styles];
  document.body.append(host);

  const listeners = new AbortController();
  const close = () => {
    listeners.abort();
    host.remove();
    activeDrawer = undefined;
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
  };
  activeDrawer = { source: draft.sourceUrl, close };
  const dismiss = shadow.querySelector<HTMLButtonElement>('#dismiss-review')!;
  dismiss.hidden = false;
  dismiss.addEventListener('click', close, { signal: listeners.signal });
  shadow.addEventListener('keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Escape') {
      event.stopPropagation();
      close();
    }
  }, { signal: listeners.signal });

  const review = mountReview(shadow, requestMealPlanner, openMealPlanner);
  void review.loadAccount();
  review.showRecipe({ status: 'review', id, draft });
  window.addEventListener('focus', () => void review.loadAccount(), { signal: listeners.signal });
  dismiss.focus({ preventScroll: true });
}
