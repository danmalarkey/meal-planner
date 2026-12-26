import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  Injector,
  OnInit,
  output,
  signal,
  viewChild
} from '@angular/core';
import { RecipeImportDraft, RecipeImportResult } from '../../core/recipes/recipe-import';
import { RecipeRepositoryService } from '../../core/recipes/recipe-repository.service';
import { UiAlertComponent } from '../../ui/alert/ui-alert.component';
import { UiButtonComponent } from '../../ui/button/ui-button.component';
import { UiDrawerComponent } from '../../ui/drawer/ui-drawer.component';
import { UiInputComponent } from '../../ui/input/ui-input.component';
import { UiTextareaComponent } from '../../ui/textarea/ui-textarea.component';

const EMPTY_FIELDS = {
  title: '',
  servings: '',
  minutes: '',
  ingredients: '',
  instructions: '',
  sourceUrl: '',
  author: '',
  imageUrl: ''
};

@Component({
  selector: 'app-recipe-import-drawer',
  imports: [UiAlertComponent, UiButtonComponent, UiDrawerComponent, UiInputComponent, UiTextareaComponent],
  template: `
    <ui-drawer
      [open]="open()"
      [title]="reviewing() ? 'Review recipe' : 'Add recipe'"
      [closeOnBackdrop]="!busy()"
      [closeOnEscape]="!busy()"
      (openChange)="close()"
      (closed)="closed.emit()"
    >
      @if (error(); as message) {
        <ui-alert variant="danger" title="Couldn’t add the recipe" [description]="message"></ui-alert>
      }
      @if (reviewing()) {
        <div class="recipe-import-fields">
          <div class="recipe-import-photo-field">
            @if (photoPreview(); as photo) {
              @if (photo.url === fields().imageUrl.trim()) {
                <img class="recipe-import-photo" [src]="photo.dataUrl" alt="Recipe photo preview" />
              }
            }
            <ui-input
              #photoLink
              label="Photo link (optional)"
              keyboardHint="url"
              [value]="fields().imageUrl"
              [maxLength]="2000"
              [disabled]="busy()"
              (valueChange)="setField('imageUrl', $event)"
            />
            @if (fields().imageUrl.trim()) {
              <div>
                <ui-button variant="ghost" size="sm" [disabled]="busy()" (clicked)="removePhoto()">
                  Remove photo
                </ui-button>
              </div>
            }
          </div>
          <ui-input
            #recipeTitle
            label="Recipe title"
            [value]="fields().title"
            [required]="true"
            [maxLength]="300"
            [disabled]="busy()"
            (valueChange)="setField('title', $event)"
          />
          <div class="recipe-import-numbers">
            <ui-input
              label="Servings"
              type="number"
              [value]="fields().servings"
              [required]="true"
              [disabled]="busy()"
              (valueChange)="setField('servings', $event)"
            />
            <ui-input
              label="Total minutes"
              type="number"
              [value]="fields().minutes"
              [disabled]="busy()"
              (valueChange)="setField('minutes', $event)"
            />
          </div>
          <ui-textarea
            label="Ingredients"
            helperText="One ingredient per line, including its amount."
            [value]="fields().ingredients"
            [required]="true"
            [disabled]="busy()"
            (valueChange)="setField('ingredients', $event)"
          />
          <ui-textarea
            label="Directions"
            helperText="One step per line."
            [value]="fields().instructions"
            [required]="true"
            [disabled]="busy()"
            (valueChange)="setField('instructions', $event)"
          />
          <ui-input
            label="Source link"
            keyboardHint="url"
            [value]="fields().sourceUrl"
            [maxLength]="2000"
            [disabled]="busy()"
            (valueChange)="setField('sourceUrl', $event)"
          />
          <ui-input
            label="Source author"
            [value]="fields().author"
            [maxLength]="300"
            [disabled]="busy()"
            (valueChange)="setField('author', $event)"
          />
        </div>
      } @else {
        <ui-input
          #recipeLink
          label="Recipe link"
          keyboardHint="url"
          placeholder="https://"
          [value]="link()"
          [maxLength]="2000"
          [autofocusTarget]="true"
          [disabled]="busy()"
          (valueChange)="link.set($event)"
          (submitted)="preview()"
        />
      }
      <div drawer-footer class="ui-drawer-actions ui-drawer-actions--split">
        @if (reviewing()) {
          <ui-button variant="ghost" [disabled]="busy()" (clicked)="backToLink()">Back</ui-button>
          <ui-button
            variant="primary"
            [disabled]="!canSave()"
            [loading]="work() === 'save'"
            loadingLabel="Saving recipe"
            (clicked)="save()"
          >Save recipe</ui-button>
        } @else {
          <ui-button variant="ghost" [disabled]="busy()" (clicked)="enterManually()">Enter manually</ui-button>
          <ui-button
            variant="primary"
            [disabled]="!link().trim()"
            [loading]="work() === 'preview'"
            loadingLabel="Reading recipe"
            (clicked)="preview()"
          >Read link</ui-button>
        }
      </div>
    </ui-drawer>
  `,
  styleUrl: './recipe-import-drawer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RecipeImportDrawerComponent implements OnInit {
  private readonly repository = inject(RecipeRepositoryService);
  private readonly injector = inject(Injector);
  private readonly titleInput = viewChild<UiInputComponent>('recipeTitle');
  private readonly linkInput = viewChild<UiInputComponent>('recipeLink');
  private readonly photoLinkInput = viewChild<UiInputComponent>('photoLink');
  private readonly recipeId = crypto.randomUUID();

  readonly initialDraft = input<RecipeImportDraft | null>(null);
  readonly closed = output<void>();
  readonly saved = output<RecipeImportResult>();

  protected readonly open = signal(true);
  protected readonly reviewing = signal(false);
  protected readonly link = signal('');
  protected readonly fields = signal({ ...EMPTY_FIELDS });
  protected readonly photoPreview = signal<{ url: string; dataUrl: string } | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly work = signal<'preview' | 'save' | null>(null);
  protected readonly busy = computed(() => this.work() !== null);
  protected readonly canSave = computed(() => {
    const { title, servings, ingredients, instructions } = this.fields();
    return !!(title.trim() && servings.trim() && ingredients.trim() && instructions.trim());
  });

  ngOnInit(): void {
    const draft = this.initialDraft();
    if (!draft) return;
    this.link.set(draft.sourceUrl ?? '');
    this.reviewDraft(draft, null);
    if (draft.imageUrl) void this.previewExtensionPhoto(draft.imageUrl);
  }

  protected async preview(): Promise<void> {
    if (this.busy() || !this.link().trim()) return;
    this.error.set(null);
    this.work.set('preview');
    try {
      const recipe = await this.repository.previewImport(this.link().trim());
      this.reviewDraft(recipe, recipe.imagePreview);
    } catch (error) {
      this.error.set(this.message(error));
    } finally {
      this.work.set(null);
    }
  }

  protected enterManually(): void {
    if (this.busy()) return;
    const sourceUrl = this.link().trim();
    this.fields.set({ ...EMPTY_FIELDS, sourceUrl: sourceUrl.startsWith('https://') ? sourceUrl : '' });
    this.photoPreview.set(null);
    this.showReview();
  }

  protected backToLink(): void {
    this.error.set(null);
    this.reviewing.set(false);
    afterNextRender(() => this.linkInput()?.focus(), { injector: this.injector });
  }

  protected setField(field: keyof typeof EMPTY_FIELDS, value: string): void {
    this.fields.update((current) => ({ ...current, [field]: value }));
  }

  protected removePhoto(): void {
    this.setField('imageUrl', '');
    this.photoLinkInput()?.focus();
  }

  protected async save(): Promise<void> {
    if (this.busy() || !this.canSave()) return;
    const fields = this.fields();
    this.error.set(null);
    this.work.set('save');
    try {
      const result = await this.repository.saveImport(this.recipeId, {
        title: fields.title.trim(),
        servings: Number(fields.servings),
        minutes: fields.minutes.trim() ? Number(fields.minutes) : null,
        ingredients: this.lines(fields.ingredients),
        instructions: this.lines(fields.instructions),
        sourceUrl: fields.sourceUrl.trim() || null,
        author: fields.author.trim() || null,
        imageUrl: fields.imageUrl.trim() || null
      });
      this.saved.emit(result);
    } catch (error) {
      this.error.set(this.message(error));
    } finally {
      this.work.set(null);
    }
  }

  protected close(): void {
    if (!this.busy()) this.open.set(false);
  }

  private reviewDraft(recipe: RecipeImportDraft, preview: string | null): void {
    this.fields.set({
      title: recipe.title,
      servings: String(recipe.servings ?? ''),
      minutes: String(recipe.minutes ?? ''),
      ingredients: recipe.ingredients.join('\n'),
      instructions: recipe.instructions.join('\n'),
      sourceUrl: recipe.sourceUrl ?? '',
      author: recipe.author ?? '',
      imageUrl: recipe.imageUrl ?? ''
    });
    this.photoPreview.set(recipe.imageUrl && preview ? { url: recipe.imageUrl, dataUrl: preview } : null);
    this.showReview();
  }

  private async previewExtensionPhoto(url: string): Promise<void> {
    try {
      const { imagePreview } = await this.repository.previewImportPhoto(url);
      if (imagePreview && this.reviewing() && this.fields().imageUrl === url) {
        this.photoPreview.set({ url, dataUrl: imagePreview });
      }
    } catch {
      // The captured recipe remains editable if the source photo cannot be previewed.
    }
  }

  private showReview(): void {
    this.error.set(null);
    this.reviewing.set(true);
    afterNextRender(() => this.titleInput()?.focus({ preventScroll: true }), { injector: this.injector });
  }

  private lines(value: string): string[] {
    return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'Try again in a moment.';
  }
}
