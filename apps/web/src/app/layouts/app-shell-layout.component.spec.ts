import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SupabaseAuthService } from '../core/auth/supabase-auth.service';
import { extensionDraftRequest, extensionDraftResponse, extensionRecipeParam } from '../core/recipes/recipe-extension';
import { RecipeRepositoryService } from '../core/recipes/recipe-repository.service';
import { RecipeImportDrawerComponent } from '../features/recipes/recipe-import-drawer.component';
import { RecipeLibraryPageComponent } from '../pages/recipes/recipe-library-page.component';
import { AppShellLayoutComponent, primaryNavigationSection } from './app-shell-layout.component';

describe('primaryNavigationSection', () => {
  it('keeps meal plan active while viewing a planned recipe', () => {
    expect(
      primaryNavigationSection(
        '/recipes/recipe-1?mealPlanEntry=entry-1&returnTo=%2Fmeal-plan&planWeek=2026-11-09'
      )
    ).toBe('meal-plan');
    expect(
      primaryNavigationSection(
        '/recipes/recipe-1?returnTo=%2Fmeal-plan%2Fbuild%2F2026-11-16&planWeek=2026-11-16'
      )
    ).toBe('meal-plan');
  });

  it('keeps recipes active for recipe-library and favorite contexts', () => {
    expect(primaryNavigationSection('/recipes/recipe-1')).toBe('recipes');
    expect(primaryNavigationSection('/recipes/recipe-1?returnTo=%2Ffavorites')).toBe('recipes');
    expect(primaryNavigationSection('/favorites')).toBe('recipes');
  });

  it('selects the direct meal plan and groceries sections', () => {
    expect(primaryNavigationSection('/meal-plan?week=2026-11-09')).toBe('meal-plan');
    expect(primaryNavigationSection('/groceries')).toBe('groceries');
  });
});

describe('AppShellLayoutComponent', () => {
  it('opens the same recipe drawer from the header and the small Recipes page button', async () => {
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideRouter([{
          path: '',
          component: AppShellLayoutComponent,
          children: [{ path: 'recipes', component: RecipeLibraryPageComponent }]
        }]),
        { provide: SupabaseAuthService, useValue: { enabled: () => false } },
        { provide: RecipeRepositoryService, useValue: { listRecipes: async () => [] } }
      ]
    });
    const harness = await RouterTestingHarness.create('/recipes');
    const shell = harness.routeNativeElement!;
    const headerButton = shell.querySelector<HTMLButtonElement>('.app-shell-actions button')!;
    const pageButton = shell.querySelector<HTMLButtonElement>('.page-header button')!;

    expect(headerButton.getAttribute('aria-label')).toBe('Add recipe');
    expect(headerButton.getAttribute('aria-haspopup')).toBe('dialog');
    expect(pageButton.classList).toContain('ui-button--sm');

    for (const trigger of [headerButton, pageButton]) {
      trigger.focus();
      trigger.click();
      harness.detectChanges();
      const [drawerBlock] = await harness.fixture.getDeferBlocks();
      await drawerBlock.render(DeferBlockState.Complete);
      const drawers = shell.querySelectorAll('app-recipe-import-drawer [role="dialog"]');
      expect(drawers.length).toBe(1);
      expect(drawers[0].querySelector('h2')?.textContent).toBe('Add recipe');
      expect(trigger.getAttribute('aria-expanded')).toBe('true');

      const drawer = harness.fixture.debugElement.query(By.directive(RecipeImportDrawerComponent))
        .injector.get(RecipeImportDrawerComponent);
      const closed = new Promise<void>((resolve) => drawer.closed.subscribe(resolve));
      drawers[0].querySelector<HTMLButtonElement>('.ui-drawer-close button')!.click();
      harness.detectChanges();
      await closed;
      harness.detectChanges();
      expect(shell.querySelector('app-recipe-import-drawer')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    }
  });

  it('opens a captured recipe in review without re-reading its source page', async () => {
    const id = '91417bf8-492a-46c2-92af-aa4ea4cdde09';
    const sourceUrl = 'https://example.com/tomato-salad';
    const repository = jasmine.createSpyObj<RecipeRepositoryService>('RecipeRepositoryService', [
      'listRecipes', 'previewImport', 'previewImportPhoto'
    ]);
    repository.listRecipes.and.resolveTo([]);
    repository.previewImportPhoto.and.resolveTo({ imagePreview: null });

    spyOn(window, 'postMessage').and.callFake((message, targetOrigin) => {
      expect(message).toEqual({ type: extensionDraftRequest, id });
      expect(targetOrigin).toBe(window.location.origin);
      window.dispatchEvent(new MessageEvent('message', {
        source: window,
        origin: window.location.origin,
        data: {
          type: extensionDraftResponse,
          id,
          draft: {
            title: 'Tomato salad', servings: 2, minutes: 10, sourceUrl,
            ingredients: ['½ cup tomatoes'], instructions: ['Slice the tomatoes.'],
            imageUrl: 'https://example.com/salad.jpg', author: 'Test kitchen'
          }
        }
      }));
    });

    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideRouter([{
          path: '',
          component: AppShellLayoutComponent,
          children: [{ path: 'recipes', component: RecipeLibraryPageComponent }]
        }]),
        { provide: SupabaseAuthService, useValue: { enabled: () => false } },
        { provide: RecipeRepositoryService, useValue: repository }
      ]
    });
    const harness = await RouterTestingHarness.create(`/recipes?${extensionRecipeParam}=${id}`);
    await harness.fixture.whenStable();
    harness.detectChanges();
    const [drawerBlock] = await harness.fixture.getDeferBlocks();
    await drawerBlock.render(DeferBlockState.Complete);

    const drawer = harness.routeNativeElement!.querySelector('app-recipe-import-drawer [role="dialog"]')!;
    expect(drawer.querySelector('h2')?.textContent).toBe('Review recipe');
    expect(drawer.querySelector<HTMLInputElement>('input[required]')?.value).toBe('Tomato salad');
    expect(drawer.querySelector('textarea')?.value).toBe('½ cup tomatoes');
    expect(repository.previewImport).not.toHaveBeenCalled();
    expect(repository.previewImportPhoto).toHaveBeenCalledWith('https://example.com/salad.jpg');
    expect(TestBed.inject(Router).url).toBe('/recipes');
  });
});
