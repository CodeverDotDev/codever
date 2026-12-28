import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  output,
  signal,
} from '@angular/core';
import type { BackupSummary } from '../../../codever-desktop/src/core/note';
import type { Credential } from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { CredentialFormComponent } from './credential-form.component';
import { noteCount, RESTORE_MESSAGES } from './messages';
import { unwrap, VaultService } from './vault.service';

/**
 * Replaces the vault with a backup:
 *
 *   choose the file --> passphrase or recovery key --> confirm --> done
 *
 * The backup is checked completely before the last step, and nothing changes
 * before it. This also works while the vault is locked or cannot be opened.
 */
@Component({
  selector: 'app-restore-backup',
  imports: [DatePipe, CredentialFormComponent],
  templateUrl: './restore-backup.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestoreBackupComponent {
  readonly finished = output<void>();
  readonly cancelled = output<void>();

  private readonly vault = inject(VaultService);
  readonly action = new Action(RESTORE_MESSAGES);
  readonly fileName = signal('');
  readonly summary = signal<BackupSummary | undefined>(undefined);
  readonly noteCount = noteCount;

  choose(): Promise<void> {
    return this.action.run(async () => {
      const name = await unwrap(this.vault.api.chooseBackup());
      if (name !== undefined) {
        this.fileName.set(name);
      }
    });
  }

  check(credential: Credential): Promise<void> {
    return this.action.run(async () =>
      this.summary.set(await unwrap(this.vault.api.checkBackup(credential)))
    );
  }

  restore(): Promise<void> {
    return this.action.run(async () => {
      await this.vault.update(this.vault.api.restoreBackup());
      // A search in the old notes would hide the restored ones.
      this.vault.filter.set({});
      this.finished.emit();
    });
  }

  cancel(): Promise<void> {
    return this.action.run(async () => {
      await unwrap(this.vault.api.cancelRestore());
      this.cancelled.emit();
    });
  }
}
