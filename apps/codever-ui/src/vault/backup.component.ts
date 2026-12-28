import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import type {
  BackupInfo,
  VaultState,
} from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { ExportNotesComponent } from './export-notes.component';
import { BACKUP_MESSAGES, skippedMessage } from './messages';
import { RecoveryKeySetupComponent } from './recovery-key-setup.component';
import { RestoreBackupComponent } from './restore-backup.component';
import { unwrap, VaultService } from './vault.service';

/** What is shown instead of the overview. */
type Step = 'setup' | 'restore' | 'export';

/** Backup, restore and export of an open vault. */
@Component({
  selector: 'app-backup',
  imports: [
    DatePipe,
    ExportNotesComponent,
    RecoveryKeySetupComponent,
    RestoreBackupComponent,
  ],
  templateUrl: './backup.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackupComponent implements OnInit {
  readonly state =
    input.required<Extract<VaultState, { kind: 'open' }>>();

  private readonly vault = inject(VaultService);
  readonly action = new Action(BACKUP_MESSAGES);
  readonly info = signal<BackupInfo | undefined>(undefined);
  readonly step = signal<Step | undefined>(undefined);
  readonly notice = signal('');

  ngOnInit(): void {
    void this.action.run(() => this.loadInfo());
  }

  private async loadInfo(): Promise<void> {
    this.info.set(await unwrap(this.vault.api.getBackupInfo()));
  }

  /** Shows a step, or the overview without one. */
  show(step?: Step, notice = ''): void {
    this.step.set(step);
    this.notice.set(notice);
    this.action.error.set('');
  }

  /** Without a passphrase, no other computer could open the backup. */
  start(): Promise<void> {
    this.show(this.state().hasPassphrase ? undefined : 'setup');
    return this.step() ? Promise.resolve() : this.create();
  }

  /** The main process asks where to save the file. */
  create(): Promise<void> {
    this.show();
    return this.action.run(async () => {
      const result = await unwrap(this.vault.api.createBackup());
      if (result) {
        const advice = result.skipped
          ? ' Keep your earlier backups. They may still contain what is missing.'
          : '';
        this.notice.set(
          `The backup was saved.${skippedMessage(result)}${advice}`
        );
        await this.loadInfo();
      }
    });
  }

  restored(): Promise<void> {
    this.show(undefined, 'The backup was restored.');
    return this.action.run(() => this.loadInfo());
  }

  showPreviousVaults(): Promise<void> {
    return this.action.run(() =>
      unwrap(this.vault.api.showPreviousVaults())
    );
  }
}
