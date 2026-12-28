import { ChangeDetectionStrategy, Component, DOCUMENT, inject, signal } from '@angular/core';
import { SupabaseAuthService } from '../../core/auth/supabase-auth.service';
import { UiAlertComponent } from '../../ui/alert/ui-alert.component';
import { UiButtonComponent } from '../../ui/button/ui-button.component';
import { UiChipComponent } from '../../ui/chip/ui-chip.component';

type ExtensionBrowser = 'chrome' | 'safari';

@Component({
  selector: 'app-extension-install-page',
  imports: [UiAlertComponent, UiButtonComponent, UiChipComponent],
  templateUrl: './extension-install-page.component.html',
  styleUrl: './extension-install-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExtensionInstallPageComponent {
  private readonly auth = inject(SupabaseAuthService);
  private readonly document = inject(DOCUMENT);
  protected readonly selectedBrowser = signal<ExtensionBrowser>('chrome');
  protected readonly downloading = signal<ExtensionBrowser | null>(null);
  protected readonly downloadError = signal<string | null>(null);

  protected selectBrowser(browser: ExtensionBrowser): void {
    this.selectedBrowser.set(browser);
    this.downloadError.set(null);
  }

  protected async download(browser: ExtensionBrowser): Promise<void> {
    this.downloadError.set(null);
    const token = this.auth.session()?.access_token;
    if (!token) {
      this.downloadError.set('Sign in to download the extension.');
      return;
    }

    this.downloading.set(browser);
    try {
      const response = await fetch(`/api/extension-downloads/${browser}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.status === 401) {
        this.downloadError.set('Sign in again to download the extension.');
        return;
      }

      const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1];
      if (!response.ok || response.headers.get('Content-Type') !== 'application/zip' || !filename) {
        throw new Error('The extension ZIP could not be downloaded.');
      }

      const url = URL.createObjectURL(await response.blob());
      const link = this.document.createElement('a');
      link.href = url;
      link.download = filename;
      this.document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      this.downloadError.set('Couldn’t download the extension. Try again.');
    } finally {
      this.downloading.set(null);
    }
  }
}
