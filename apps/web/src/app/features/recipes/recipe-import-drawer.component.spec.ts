import { TestBed } from '@angular/core/testing';
import { RecipeImportPreview } from '../../core/recipes/recipe-import';
import { RecipeRepositoryService } from '../../core/recipes/recipe-repository.service';
import { RecipeImportDrawerComponent } from './recipe-import-drawer.component';

describe('RecipeImportDrawerComponent', () => {
  const preview: RecipeImportPreview = {
    title: 'Tomato salad',
    servings: 4,
    minutes: 10,
    ingredients: ['2 tomatoes'],
    instructions: ['Slice the tomatoes.'],
    sourceUrl: 'https://recipes.example.com/tomato-salad',
    author: 'Test kitchen',
    imageUrl: 'https://recipes.example.com/tomato-salad.jpg',
    imagePreview: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII='
  };

  async function reviewRecipe() {
    const repository = jasmine.createSpyObj<RecipeRepositoryService>('RecipeRepositoryService', [
      'previewImport',
      'saveImport'
    ]);
    repository.previewImport.and.resolveTo(preview);
    repository.saveImport.and.resolveTo({ id: 'saved-id', photoSkipped: false });
    TestBed.configureTestingModule({
      imports: [RecipeImportDrawerComponent],
      providers: [{ provide: RecipeRepositoryService, useValue: repository }]
    });

    const fixture = TestBed.createComponent(RecipeImportDrawerComponent);
    const page: HTMLElement = fixture.nativeElement;
    const saved = jasmine.createSpy('saved');
    fixture.componentInstance.saved.subscribe(saved);
    fixture.detectChanges();
    const setInput = (field: HTMLInputElement, value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const button = (label: string) => [...page.querySelectorAll('button')].find(
      (item) => item.textContent?.trim() === label
    )!;

    setInput(page.querySelector('input')!, preview.sourceUrl!);
    button('Read link').click();
    await fixture.whenStable();
    fixture.detectChanges();
    return { repository, fixture, page, saved, setInput, button };
  }

  it('previews the source photo and saves it with the corrected recipe', async () => {
    const { repository, fixture, page, saved, setInput, button } = await reviewRecipe();
    expect(repository.previewImport).toHaveBeenCalledWith(preview.sourceUrl!);
    expect(repository.saveImport).not.toHaveBeenCalled();
    expect(page.querySelector('img')?.getAttribute('src')).toBe(preview.imagePreview);
    expect(page.querySelector('textarea')?.value).toBe('2 tomatoes');

    setInput(page.querySelector('input[required]')!, 'Weekend tomato salad');
    button('Save recipe').click();
    await fixture.whenStable();
    expect(repository.saveImport).toHaveBeenCalledWith(jasmine.any(String), jasmine.objectContaining({
      title: 'Weekend tomato salad',
      ingredients: ['2 tomatoes'],
      servings: 4,
      imageUrl: preview.imageUrl
    }));
    expect(saved).toHaveBeenCalledWith({ id: 'saved-id', photoSkipped: false });
  });

  it('removes the source photo and saves the recipe', async () => {
    const { repository, fixture, page, button } = await reviewRecipe();

    button('Remove photo').click();
    fixture.detectChanges();
    expect(page.querySelector('img')).toBeNull();
    expect(document.activeElement).toBe(page.querySelector('input'));

    button('Save recipe').click();
    await fixture.whenStable();
    expect(repository.saveImport).toHaveBeenCalledWith(jasmine.any(String), jasmine.objectContaining({ imageUrl: null }));
  });

  it('completes the import when the server saves the recipe without its photo', async () => {
    const { repository, fixture, saved, button } = await reviewRecipe();
    repository.saveImport.and.resolveTo({ id: 'saved-id', photoSkipped: true });

    button('Save recipe').click();
    await fixture.whenStable();
    expect(saved).toHaveBeenCalledWith({ id: 'saved-id', photoSkipped: true });
  });
});
