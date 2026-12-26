import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, UrlTree } from '@angular/router';

@Component({
  selector: '[appRecipeListRow]',
  imports: [NgTemplateOutlet, RouterLink],
  template: `
    @if (detailLink(); as link) {
      <a class="recipe-list-row recipe-list-row-link" [routerLink]="link">
        <ng-container [ngTemplateOutlet]="rowContent" />
      </a>
    } @else {
      <div class="recipe-list-row">
        <ng-container [ngTemplateOutlet]="rowContent" />
      </div>
    }
    <ng-template #rowContent>
      <div class="recipe-list-row-image" aria-hidden="true">
        @if (imageUrl()) {
          <img [src]="imageUrl()" alt="" />
        } @else {
          <span>{{ recipeTitle().slice(0, 1) }}</span>
        }
      </div>
      <div class="recipe-list-row-copy">
        <div class="recipe-list-row-title" role="heading" [attr.aria-level]="headingLevel()">
          {{ recipeTitle() }}
        </div>
        @if (subtitle()) {
          <p>{{ subtitle() }}</p>
        }
      </div>
      <ng-content />
    </ng-template>
  `,
  styleUrl: './recipe-list-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RecipeListRowComponent {
  readonly recipeTitle = input.required<string>();
  readonly imageUrl = input.required<string | null>();
  readonly subtitle = input<string | null>(null);
  readonly headingLevel = input(3);
  readonly detailLink = input<UrlTree | null>(null);
}
