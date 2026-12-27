import {
  recipeSessionPath, recipeSessionRequest, recipeSessionResponse, safariSessionReadyEvent,
  safariSessionRequestEvent, safariSessionResponseEvent, type RecipeSessionOperations
} from '../src/app/core/recipes/recipe-extension-session';
import { extension } from './browser-api';
import { safariTabRequest, type SafariMessage, type SafariReply } from './safari-messages';

declare const MEAL_PLANNER_ORIGIN: string;
declare const MEAL_PLANNER_API_ORIGIN: string;

const context = globalThis as typeof globalThis & { mealPlannerSafariSiteListening?: boolean };
let connection: Promise<Document> | undefined;

if (location.origin === MEAL_PLANNER_ORIGIN && window.top === window && !context.mealPlannerSafariSiteListening) {
  context.mealPlannerSafariSiteListening = true;
  extension.runtime.onMessage.addListener((message, sender, respond) => {
    const request = message as SafariMessage | null;
    if (sender.id !== extension.runtime.id || request?.type !== safariTabRequest) return;
    void sendToSession(request.operation, request.input).then(respond, (error: Error) => respond({ error: error.message }));
    return true;
  });
}

async function sendToSession(operation: keyof RecipeSessionOperations, input: unknown): Promise<SafariReply> {
  const document = await connect();
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail !== 'string') return;
      try {
        const reply = JSON.parse(detail);
        if (reply?.type === recipeSessionResponse && reply.id === id) finish(reply);
      } catch {
        // Only accept the matching response from the Meal Planner frame.
      }
    };
    const finish = (reply: SafariReply) => {
      window.clearTimeout(timeout);
      document.removeEventListener(safariSessionResponseEvent, receive);
      resolve(reply);
    };
    const timeout = window.setTimeout(() => finish({ error: 'Meal Planner took too long to respond. Try again.' }), 25000);
    document.addEventListener(safariSessionResponseEvent, receive);
    document.dispatchEvent(new CustomEvent(safariSessionRequestEvent, {
      detail: JSON.stringify({ type: recipeSessionRequest, id, operation, input, project: MEAL_PLANNER_API_ORIGIN })
    }));
  });
}

function connect(): Promise<Document> {
  connection ??= new Promise<Document>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Meal Planner extension connection';
    frame.src = new URL(recipeSessionPath, MEAL_PLANNER_ORIGIN).href;
    const timeout = window.setTimeout(() => {
      frame.remove();
      connection = undefined;
      reject(new Error('Couldn’t connect to Meal Planner. Try again.'));
    }, 6000);
    frame.addEventListener('load', () => {
      const session = frame.contentDocument;
      if (!session) return;
      const ready = () => {
        window.clearTimeout(timeout);
        resolve(session);
      };
      if (session.documentElement.dataset['mealPlannerSessionReady'] === 'true') ready();
      else session.addEventListener(safariSessionReadyEvent, ready, { once: true });
    }, { once: true });
    document.body.append(frame);
  });
  return connection;
}
