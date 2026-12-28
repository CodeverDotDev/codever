import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import type { VaultState } from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { BackupReminderComponent } from './backup-reminder.component';
import { BackupComponent } from './backup.component';
import { errorMessage } from './messages';
import { NotesComponent } from './notes.component';
import type { NewPassphrase } from './passphrase-form.component';
import { PassphraseFormComponent } from './passphrase-form.component';
import { RestoreBackupComponent } from './restore-backup.component';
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
    BackupComponent,
    BackupReminderComponent,
    NotesComponent,
    PassphraseFormComponent,
    RestoreBackupComponent,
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
    { id: 'backup', label: 'Backup' },
    { id: 'security', label: 'Security' },
  ] as const;
  readonly tab = signal<'notes' | 'backup' | 'security'>('notes');
  /** Hides everything that would close the editor. */
  readonly editing = signal(false);
  /** Restoring from a screen without tabs, because the vault is not open. */
  readonly restoring = signal(false);

  canRestore({ kind }: VaultState): boolean {
    return kind === 'locked' || kind === 'key-missing' || kind === 'failed';
  }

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
