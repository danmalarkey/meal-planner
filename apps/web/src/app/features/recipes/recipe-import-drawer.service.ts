import { Injectable, signal } from '@angular/core';
import type { RecipeImportDraft } from '../../core/recipes/recipe-import';

@Injectable()
export class RecipeImportDrawerService {
  private readonly visible = signal(false);
  private readonly draft = signal<RecipeImportDraft | null>(null);

  readonly open = this.visible.asReadonly();
  readonly initialDraft = this.draft.asReadonly();

  show(draft: RecipeImportDraft | null = null): void {
    if (this.visible()) return;
    this.draft.set(draft);
    this.visible.set(true);
  }

  close(): void {
    this.visible.set(false);
    this.draft.set(null);
  }
}
