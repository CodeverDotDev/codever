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
  templateUrl: './vault-app.component.html',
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
