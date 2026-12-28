import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Action } from './action';
import { errorMessage } from './messages';
import { NotesComponent } from './notes.component';
import type { NewPassphrase } from './passphrase-form.component';
import { PassphraseFormComponent } from './passphrase-form.component';
import { SecuritySettingsComponent } from './security-settings.component';
import { UnlockComponent } from './unlock.component';
import { VaultService } from './vault.service';

/**
 * Shows the screen for the state of the vault. There is no router: which
 * screen is allowed is decided by the main process, not by an address.
 */
@Component({
  selector: 'app-vault-root',
  imports: [
    NotesComponent,
    PassphraseFormComponent,
    SecuritySettingsComponent,
    UnlockComponent,
  ],
  template: `
    <main class="container py-5" style="max-width: 44rem">
      <h1>Codever Vault</h1>
      @if (vault.state(); as state) {
        @switch (state.kind) {
          @case ('open') {
            @if (state.keyNotSaved) {
              <p class="alert alert-warning">
                The vault is open, but its key could not be saved in the
                Keychain. The app will ask for your passphrase again at the next
                start.
              </p>
            }
            @if (!editing()) {
              <nav class="nav nav-tabs mb-3" aria-label="Main">
                @for (item of tabs; track item.id) {
                  <button
                    type="button"
                    class="nav-link"
                    [class.active]="tab() === item.id"
                    [attr.aria-current]="tab() === item.id ? 'page' : null"
                    (click)="tab.set(item.id)"
                  >
                    {{ item.label }}
                  </button>
                }
              </nav>
            }
            @if (tab() === 'notes') {
              @if (!editing()) {
                <p class="alert alert-info">
                  Your notes exist only on this computer until you make a
                  backup. If it is lost or breaks before that, your notes are
                  lost too.
                </p>
              }
              <app-notes (editing)="editing.set($event)" />
            } @else {
              <app-security-settings [state]="state" />
            }
          }
          @case ('locked') {
            <p>The vault is locked.</p>
            <app-unlock />
          }
          @case ('key-missing') {
            @if (state.canUnlock) {
              <p>
                The key of this vault is not in the Keychain of this Mac, or
                cannot be read. Enter your passphrase to open the vault. The key
                is then saved again, and the vault opens by itself from the next
                start on.
              </p>
              <app-unlock submitLabel="Open" />
            } @else {
              <!-- Restoring a backup will be offered here as well. -->
              <p>
                The key of this vault is not in the Keychain of this Mac, or
                cannot be read. Without it, and without a passphrase, the vault
                cannot be opened. Nothing was changed.
              </p>
              <p>
                If macOS asked for access to the Keychain and you refused, try
                again and allow it.
              </p>
            }
            <button
              type="button"
              class="btn btn-outline-secondary mt-3"
              [disabled]="action.busy()"
              (click)="retry()"
            >
              Try the Keychain again
            </button>
          }
          @case ('new-passphrase') {
            <h2 class="h4">Choose a new passphrase</h2>
            <p>
              Your recovery key is correct and stays valid. The old passphrase
              stops working. Backups you made earlier still open with it.
            </p>
            <app-passphrase-form
              submitLabel="Save and open the vault"
              [canCancel]="false"
              [busy]="action.busy()"
              [error]="action.error()"
              (submitted)="setPassphrase($event)"
            />
          }
          @case ('failed') {
            <p class="alert alert-danger" role="alert">
              {{ message(state.code) }}
            </p>
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="action.busy()"
              (click)="retry()"
            >
              Try again
            </button>
          }
        }
      } @else if (action.error()) {
        <p class="alert alert-danger" role="alert">{{ action.error() }}</p>
      } @else {
        <p role="status">
          Opening your vault… If macOS asks whether Codever Vault may use the
          Keychain, allow it.
        </p>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VaultAppComponent implements OnInit {
  readonly vault = inject(VaultService);
  readonly action = new Action();
  readonly message = errorMessage;
  readonly tabs = [
    { id: 'notes', label: 'Notes' },
    { id: 'security', label: 'Security' },
  ] as const;
  readonly tab = signal<'notes' | 'security'>('notes');
  /** Hides everything that would close the editor. */
  readonly editing = signal(false);

  ngOnInit(): void {
    void this.action.run(() => this.vault.update(this.vault.api.getState()));
  }

  retry(): Promise<void> {
    return this.action.run(() => this.vault.update(this.vault.api.retry()));
  }

  setPassphrase({ passphrase }: NewPassphrase): Promise<void> {
    return this.action.run(() =>
      this.vault.update(this.vault.api.changePassphrase(passphrase))
    );
  }
}
