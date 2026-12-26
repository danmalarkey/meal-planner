import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { GroceryRepositoryService, GroceryWeek } from '../../core/groceries/grocery-repository.service';
import { HouseholdContextService } from '../../core/households/household-context.service';
import { MealPlanRepositoryService } from '../../core/meal-plans/meal-plan-repository.service';
import { RecipeDetail, RecipeRepositoryService } from '../../core/recipes/recipe-repository.service';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { RecipeDetailPageComponent } from '../recipes/recipe-detail-page.component';
import { GroceriesPageComponent } from './groceries-page.component';

describe('GroceriesPageComponent recipe breakdown', () => {
  it('shows planned quantities under the recipe titles and opens the selected meal from the row', async () => {
    const week: GroceryWeek = {
      id: 'week',
      startsOn: '2026-12-20',
      destinations: [],
      items: [{
        id: 'tomatoes',
        name: 'Tomatoes',
        category: 'Produce',
        quantity: 8,
        unit: null,
        amountText: '6',
        destinationId: null,
        sourceKind: 'meal_plan',
        gottenAt: null
      }]
    };
    const tacoTitle = 'Chicken "Smash Burger" Tacos with Cheese, Tomato & Special Sauce';
    const tacos = {
      id: 'a566ca91-a519-4b0c-b4f8-15b86a5ab5eb',
      position: 1,
      scheduled_for: null,
      recipe: { id: 'tacos', title: tacoTitle, image_storage_path: 'tacos.jpg' }
    };
    const pasta = {
      id: 'pasta-meal',
      position: 2,
      scheduled_for: null,
      recipe: { id: 'pasta', title: 'Roasted tomato pasta', image_storage_path: null }
    };
    const sources = jasmine.createSpyObj('grocery_item_sources', ['select', 'eq', 'returns']);
    sources.select.and.returnValue(sources);
    sources.eq.and.returnValue(sources);
    sources.returns.and.resolveTo({
      data: [
        { meal: pasta, contributed_quantity: 6, contributed_unit: null },
        { meal: tacos, contributed_quantity: 1, contributed_unit: null },
        { meal: tacos, contributed_quantity: 1, contributed_unit: null }
      ],
      error: null
    });

    const photoUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const recipe: RecipeDetail = {
      id: 'tacos',
      title: tacoTitle,
      imageUrl: photoUrl,
      baseServings: 4,
      minutes: null,
      dietaryAssessment: null,
      isFavorite: false,
      ingredients: [],
      steps: [],
      cookware: []
    };
    const getMealPlanWeek = jasmine.createSpy('getWeek').and.resolveTo({
      meals: [{ entryId: tacos.id, recipe, plannedServings: 2, cookedAt: null }]
    });
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'groceries', component: GroceriesPageComponent },
          { path: 'recipes/:recipeId', component: RecipeDetailPageComponent }
        ]),
        { provide: HouseholdContextService, useValue: { get: async () => ({ id: 'household' }) } },
        { provide: MealPlanRepositoryService, useValue: { getWeek: getMealPlanWeek } },
        {
          provide: RecipeRepositoryService,
          useValue: {
            getSignedImageUrls: async () => new Map([['tacos.jpg', photoUrl]]),
            getRecipe: async () => recipe
          }
        },
        {
          provide: SUPABASE_CLIENT,
          useValue: {
            auth: { onAuthStateChange: () => {} },
            from: jasmine.createSpy('from').and.returnValue(sources)
          }
        }
      ]
    }).compileComponents();
    spyOn(TestBed.inject(GroceryRepositoryService), 'syncFromMealPlan').and.resolveTo(week);

    const groceryUrl = `/groceries?week=${week.startsOn}`;
    const harness = await RouterTestingHarness.create(groceryUrl);
    const fixture = harness.fixture;
    const page = harness.routeNativeElement!;
    await fixture.whenStable();
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('button.grocery-item-copy')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const fields = page.querySelector('.grocery-drawer-fields--edit')!;
    const breakdown = fields.nextElementSibling!;
    const rows = [...breakdown.querySelectorAll<HTMLElement>('.grocery-meals li')];
    expect(sources.eq).toHaveBeenCalledWith('household_id', 'household');
    expect(sources.eq).toHaveBeenCalledWith('grocery_item_id', 'tomatoes');
    expect([...fields.querySelectorAll('label')].map((label) => label.textContent?.trim()))
      .toEqual(['Item', 'Amount', 'Category', 'List']);
    expect(breakdown.querySelector('h3')?.textContent?.trim()).toBe('Used in');
    expect(fields.querySelector<HTMLInputElement>('input[placeholder]')?.value).toBe('6');
    expect(rows.map((row) => row.querySelector('.recipe-list-row-title')?.textContent?.trim()))
      .toEqual([tacoTitle, 'Roasted tomato pasta']);
    expect(rows.map((row) => row.querySelector('.recipe-list-row-copy > p')?.textContent?.trim()))
      .toEqual(['Quantity 2', 'Quantity 6']);
    expect(rows[0].querySelector('.recipe-list-row-image img')?.getAttribute('src')).toBe(photoUrl);
    expect(rows[1].querySelector('.recipe-list-row-image')?.textContent?.trim()).toBe('R');

    rows[0].style.width = '280px';
    const photo = rows[0].querySelector<HTMLElement>('a .recipe-list-row-image')!;
    const title = rows[0].querySelector('.recipe-list-row-title')!;
    const amount = rows[0].querySelector('.recipe-list-row-copy > p')!;
    const titleText = document.createRange();
    titleText.selectNodeContents(title);
    expect(getComputedStyle(photo).width).toBe('64px');
    expect(titleText.getClientRects().length).toBeGreaterThan(1);
    expect(title.getBoundingClientRect().bottom).toBeLessThan(amount.getBoundingClientRect().top);

    photo.click();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    expect(router.url.split('?')[0]).toBe('/recipes/tacos');
    expect(getMealPlanWeek).toHaveBeenCalledWith(week.startsOn);
    const recipePage = harness.routeNativeElement!;
    expect(recipePage.querySelector('h1')?.textContent?.trim()).toBe(tacoTitle);
    expect(recipePage.querySelector('.recipe-serving-trigger')?.textContent?.trim()).toBe('2 servings');
    const back = recipePage.querySelector<HTMLAnchorElement>('a.recipe-back-link')!;
    expect(back.textContent).toContain('Back to groceries');
    expect(back.getAttribute('href')).toBe(groceryUrl);
  });
});
