import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SupabaseAuthService } from '../../core/auth/supabase-auth.service';
import { UiCardComponent } from '../../ui/card/ui-card.component';
import { UiDataStripComponent } from '../../ui/data-strip/ui-data-strip.component';

@Component({
  selector: 'app-settings-page',
  imports: [RouterLink, UiCardComponent, UiDataStripComponent],
  template: `
    <section class="page settings-page">
      <header class="page-header">
        <h1>Settings</h1>
      </header>

      <ui-card title="Profile" subtitle="Your Meal Planner identity" appearance="shadow">
        <ui-data-strip label="Name" [value]="auth.userDisplayName() || 'Not set'"></ui-data-strip>
        <ui-data-strip label="Email" [value]="auth.userEmail() || 'Not available'"></ui-data-strip>
      </ui-card>

      <ui-card title="Browser extensions" subtitle="Save recipes while you browse" appearance="shadow">
        <a class="ui-button ui-button--sm" routerLink="/extensions">Download and install</a>
      </ui-card>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsPageComponent {
  protected readonly auth = inject(SupabaseAuthService);
}
