import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RecipeDetail, RecipeRepositoryService } from '../../core/recipes/recipe-repository.service';
import { getRecipeSource } from '../../core/recipes/recipe-source';
import { RecipeDetailPageComponent } from './recipe-detail-page.component';

async function openRecipe(recipe: RecipeDetail): Promise<RouterTestingHarness> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'recipes/:recipeId', component: RecipeDetailPageComponent }]),
      { provide: RecipeRepositoryService, useValue: { getRecipe: async () => recipe } }
    ]
  });
  const harness = await RouterTestingHarness.create('/recipes/' + recipe.id);
  await harness.fixture.whenStable();
  harness.detectChanges();
  return harness;
}

describe('recipe detail actions', () => {
  it('groups cooking, favorite, and the original Mealime link in the desktop action row', async () => {
    const printUrl = 'https://app.mealime.com/recipe_variants/20405/print';
    const recipe: RecipeDetail = {
      id: 'granita',
      title: 'Mango granita',
      imageUrl: null,
      minutes: 20,
      baseServings: 4,
      dietaryAssessment: null,
      isFavorite: true,
      source: getRecipeSource('mealime', { public_url: null, best_url: printUrl }),
      ingredients: [],
      steps: [],
      cookware: []
    };
    const harness = await openRecipe(recipe);

    const page = harness.routeNativeElement!;
    const back = page.querySelector<HTMLAnchorElement>('.recipe-back-link')!;
    expect(back.classList).toContain('ui-button--ghost');
    expect(back.getAttribute('href')).toBe('/recipes');
    expect(back.getAttribute('aria-label')).toBe('All recipes');

    const actions = page.querySelector('.recipe-detail-actions')!;
    const favorite = actions.querySelector<HTMLButtonElement>('app-recipe-favorite-button button');
    const source = actions.querySelector<HTMLAnchorElement>('a');
    expect(actions.textContent).toContain('Start cooking');
    expect(actions.querySelectorAll('app-recipe-favorite-button').length).toBe(1);
    expect(favorite?.getAttribute('aria-pressed')).toBe('true');
    for (const control of [favorite, source]) {
      expect(control?.classList).toContain('ui-icon-button');
      expect(control?.classList).toContain('ui-icon-button--ghost');
      expect(control?.classList).toContain('ui-icon-button--sm');
    }
    expect(source?.getAttribute('href')).toBe(printUrl);
    expect(source?.getAttribute('target')).toBe('_blank');
    expect(source?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(source?.getAttribute('aria-label')).toBe('Open original recipe in a new tab');
    expect(source?.querySelector('ui-icon')?.getAttribute('name')).toBe('external-link');
  });

  it('starts at the original recipe yield and scales quantities when the serving count changes', async () => {
    const harness = await openRecipe({
      id: 'cookies',
      title: 'Double chocolate cookies',
      imageUrl: null,
      minutes: 29,
      baseServings: 36,
      dietaryAssessment: null,
      isFavorite: false,
      ingredients: [{
        position: 1,
        ingredientName: 'Melted butter',
        displayText: '½ cup melted butter',
        normalizedQuantity: 0.5,
        normalizedUnit: 'cup'
      }],
      steps: [],
      cookware: []
    });
    const page = harness.routeNativeElement!;
    const trigger = () => page.querySelector('.recipe-serving-trigger')?.closest('button');
    const quantity = () => page.querySelector('.recipe-ingredient-amount')?.textContent?.trim();
    expect(trigger()?.textContent).toContain('36 servings');
    expect(quantity()).toBe('½ cup');

    trigger()!.click();
    harness.detectChanges();
    const field = page.querySelector<HTMLInputElement>('.recipe-serving-menu input')!;
    expect(field.value).toBe('36');
    field.value = '18';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    const apply = page.querySelector<HTMLButtonElement>('.recipe-serving-actions button')!;
    apply.click();
    harness.detectChanges();
    expect(trigger()?.textContent).toContain('18 servings');
    expect(quantity()).toBe('¼ cup');
  });

  it('uses an available public recipe link and omits unavailable or unsafe sources', () => {
    expect(getRecipeSource('mealime', {
      public_url: 'https://www.mealime.com/recipes/granita/20405',
      print_url: 'https://app.mealime.com/recipe_variants/20405/print'
    })?.url).toBe('https://www.mealime.com/recipes/granita/20405');
    expect(getRecipeSource('website', {
      url: 'https://recipes.example.com/granita',
      author: 'Test kitchen'
    })).toEqual({ url: 'https://recipes.example.com/granita', author: 'Test kitchen' });
    expect(getRecipeSource('manual', {})).toBeNull();
    expect(getRecipeSource('website', { url: 'javascript:alert(1)' })).toBeNull();
  });
});
