import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom } from 'rxjs';
import { SupabaseAuthService } from '../../core/auth/supabase-auth.service';
import { extensionRecipeDraft, isExtensionRecipeId, recipePageUrl } from '../../core/recipes/recipe-extension';
import {
  recipeSessionReady, recipeSessionRequest, recipeSessionResponse,
  safariSessionReadyEvent, safariSessionResponseEvent, type RecipeExtensionAccount
} from '../../core/recipes/recipe-extension-session';
import { RecipeRepositoryService } from '../../core/recipes/recipe-repository.service';
import { getRuntimeConfig } from '../../core/runtime-config';
import { injectSupabaseClient } from '../../core/supabase/supabase-client';

@Component({
  selector: 'app-recipe-extension-session',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RecipeExtensionSessionComponent {
  private readonly auth = inject(SupabaseAuthService);
  private readonly client = injectSupabaseClient();
  private readonly recipes = inject(RecipeRepositoryService);
  private readonly authReady = toObservable(this.auth.ready).pipe(filter(Boolean));

  constructor() {
    if (window.parent === window) return;
    window.postMessage({ type: recipeSessionReady }, location.origin);
    queueMicrotask(() => {
      document.documentElement.dataset['mealPlannerSessionReady'] = 'true';
      document.dispatchEvent(new Event(safariSessionReadyEvent));
    });
  }

  @HostListener('window:message', ['$event'])
  protected async handleRequest(event: MessageEvent): Promise<void> {
    if (window.parent === window || event.source !== window || event.origin !== location.origin) return;
    const request = event.data;
    if (request?.type !== recipeSessionRequest || !isExtensionRecipeId(request.id)) return;

    window.postMessage(await this.respond(request), location.origin);
  }

  @HostListener('document:meal-planner-safari-session-request', ['$event'])
  protected async handleSafariRequest(event: Event): Promise<void> {
    const detail = (event as CustomEvent<unknown>).detail;
    if (window.parent === window || event.target !== document || typeof detail !== 'string') return;
    let request;
    try {
      request = JSON.parse(detail);
    } catch {
      return;
    }
    if (request?.type !== recipeSessionRequest || !isExtensionRecipeId(request.id)) return;

    const response = await this.respond(request);
    document.dispatchEvent(new CustomEvent(safariSessionResponseEvent, { detail: JSON.stringify(response) }));
  }

  private async respond(request: { id: string; operation: unknown; input: unknown; project: unknown }) {
    const response = { type: recipeSessionResponse, id: request.id };
    try {
      const result = await this.runOperation(request.operation, request.input, request.project);
      return { ...response, result };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Meal Planner couldn’t complete the request.';
      return { ...response, error: message };
    }
  }

  private async runOperation(operation: unknown, input: unknown, project: unknown): Promise<unknown> {
    if (!this.client || getRuntimeConfig().supabaseUrl.replace(/\/$/, '') !== project) {
      throw new Error('This extension is connected to a different Meal Planner environment.');
    }
    await firstValueFrom(this.authReady);
    const session = this.auth.session();
    if (operation === 'account') return session ? this.getAccount(session.user.id) : null;
    if (!session) throw new Error('Your Meal Planner sign-in expired. Sign in again to save.');
    if (!input || typeof input !== 'object') throw new Error('Check the recipe and try again.');
    const args = input as Record<string, unknown>;
    const account = await this.getAccount(session.user.id);
    const expected = args['account'] as Partial<RecipeExtensionAccount> | undefined;
    if (
      expected?.userId !== account.userId || expected.householdId !== account.householdId ||
      this.auth.session()?.user.id !== account.userId
    ) throw new Error('Your Meal Planner account changed. Check the household and try again.');

    const scope = { householdId: account.householdId, accessToken: session.access_token };
    if (operation === 'photo') {
      const url = recipePageUrl(args['url']);
      if (!url) return { imagePreview: null };
      return this.recipes.previewImportPhoto(url, scope);
    }
    if (operation === 'save') {
      const draft = extensionRecipeDraft(args['draft']);
      const id = args['recipeId'];
      if (!draft?.servings || !isExtensionRecipeId(id)) throw new Error('Check the recipe and try again.');
      try {
        return await this.recipes.saveImport(id, draft, scope);
      } catch (error) {
        if (!draft.imageUrl || !(error instanceof Error) || !error.message.startsWith('This photo could not be imported.')) {
          throw error;
        }
        const saved = await this.recipes.saveImport(id, { ...draft, imageUrl: null }, scope);
        return { ...saved, photoSkipped: true };
      }
    }
    throw new Error('Unknown Meal Planner extension action.');
  }

  private async getAccount(userId: string): Promise<RecipeExtensionAccount> {
    const { data, error } = await this.client!.from('household_members')
      .select('household:households!inner(id,name)')
      .eq('user_id', userId)
      .order('created_at')
      .limit(1)
      .single<{ household: { id: string; name: string } }>();
    if (error || !data?.household) throw new Error('Couldn’t load your Meal Planner household.');
    return { userId, householdId: data.household.id, householdName: data.household.name };
  }
}
