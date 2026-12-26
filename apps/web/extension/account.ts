import {
  recipeSessionPath, recipeSessionReady, recipeSessionRequest, recipeSessionResponse, type RecipeSessionOperations
} from '../src/app/core/recipes/recipe-extension-session';
import { extension } from './browser-api';

declare const MEAL_PLANNER_ORIGIN: string;

export const mealPlannerOrigin = MEAL_PLANNER_ORIGIN;

const pending = new Map<string, (message: { error?: string; result?: unknown }) => void>();
let sessionFrame: HTMLIFrameElement | undefined;
let ready: Promise<void> | undefined;

export function openMealPlanner(path: '/signin' | '/settings'): Promise<unknown> {
  return extension.tabs.create({ url: new URL(path, mealPlannerOrigin).href });
}

export async function requestMealPlanner<K extends keyof RecipeSessionOperations>(
  operation: K, input: RecipeSessionOperations[K]['input']
): Promise<RecipeSessionOperations[K]['output']> {
  await connectFrame();
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error('Meal Planner took too long to respond. Try again.'));
    }, 25_000);
    pending.set(id, (message) => {
      window.clearTimeout(timeout);
      if (message.error) reject(new Error(message.error));
      else resolve(message.result as RecipeSessionOperations[K]['output']);
    });
    sessionFrame?.contentWindow?.postMessage({ type: recipeSessionRequest, id, operation, input }, mealPlannerOrigin);
  });
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.origin !== mealPlannerOrigin || event.source !== sessionFrame?.contentWindow) return;
  const message = event.data;
  if (message?.type !== recipeSessionResponse) return;
  const receive = pending.get(message.id);
  if (!receive) return;
  pending.delete(message.id);
  receive(message);
});

function connectFrame(): Promise<void> {
  ready ??= new Promise<void>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.title = 'Meal Planner connection';
    frame.hidden = true;
    frame.src = new URL(recipeSessionPath, mealPlannerOrigin).href;
    sessionFrame = frame;

    const onReady = (event: MessageEvent) => {
      if (event.origin !== mealPlannerOrigin || event.source !== frame.contentWindow || event.data?.type !== recipeSessionReady) return;
      window.clearTimeout(timeout);
      window.removeEventListener('message', onReady);
      resolve();
    };
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onReady);
      frame.remove();
      sessionFrame = undefined;
      ready = undefined;
      reject(new Error('Couldn’t connect to Meal Planner. Check that it’s running, then try again.'));
    }, 6000);
    window.addEventListener('message', onReady);
    document.body.append(frame);
  });
  return ready;
}
