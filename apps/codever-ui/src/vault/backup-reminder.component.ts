import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  output,
  signal,
} from '@angular/core';
import type { BackupInfo } from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { unwrap, VaultService } from './vault.service';

/**
 * Reminds the user of a backup. The main process decides when it is due. In a
 * vault without notes, it only says where they will be.
 */
@Component({
  selector: 'app-backup-reminder',
  template: `
    @if (info(); as info) {
      @if (info.due) {
        <div class="alert alert-warning">
          <p>
            @if (info.lastBackupAt) {
              Your last backup is older than 30 days, and notes have changed
              since then.
            } @else {
              Your notes exist only on this computer until you make a backup.
              If it is lost or breaks before that, your notes are lost too.
            }
          </p>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            (click)="opened.emit()"
          >
            Go to backup
          </button>
          <button
            type="button"
            class="btn btn-link btn-sm"
            (click)="dismiss()"
          >
            Remind me in 7 days
          </button>
        </div>
      } @else if (!info.lastBackupAt && !dismissed()) {
        <p class="alert alert-info">
          Your notes exist only on this computer until you make a backup.
        </p>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackupReminderComponent implements OnInit {
  /** The user wants to make a backup. */
  readonly opened = output<void>();

  private readonly vault = inject(VaultService);
  // Its errors are not shown: the notes matter more than this reminder.
  private readonly action = new Action();
  readonly info = signal<BackupInfo | undefined>(undefined);
  readonly dismissed = signal(false);

  ngOnInit(): void {
    void this.load();
  }

  private load(): Promise<void> {
    return this.action.run(async () =>
      this.info.set(await unwrap(this.vault.api.getBackupInfo()))
    );
  }

  async dismiss(): Promise<void> {
    await this.action.run(async () => {
      await unwrap(this.vault.api.dismissBackupReminder());
      this.dismissed.set(true);
    });
    await this.load();
  }
}
