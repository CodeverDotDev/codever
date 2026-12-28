import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { NewRecoveryKey } from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { AutofocusDirective } from './autofocus.directive';
import { PassphraseFieldComponent } from './passphrase-field.component';
import type { NewPassphrase } from './passphrase-form.component';
import { PassphraseFormComponent } from './passphrase-form.component';
import { unwrap, VaultService } from './vault.service';

/**
 * Creates a recovery key, either together with a first passphrase or to
 * replace the old one:
 *
 *   passphrase --> show the recovery key --> enter a part of it --> done
 *
 * Nothing is valid before the last step, so cancelling is always possible.
 */
@Component({
  selector: 'app-recovery-key-setup',
  imports: [
    ReactiveFormsModule,
    AutofocusDirective,
    PassphraseFieldComponent,
    PassphraseFormComponent,
  ],
  templateUrl: './recovery-key-setup.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecoveryKeySetupComponent {
  /** True for the first setup, false for replacing only the recovery key. */
  readonly withPassphrase = input.required<boolean>();
  readonly askCurrent = input(false);
  /** With the new passphrase, or an empty text if there is none. */
  readonly finished = output<string>();
  readonly cancelled = output<void>();

  private readonly vault = inject(VaultService);
  private passphrase = '';
  readonly action = new Action();
  readonly created = signal<NewRecoveryKey | undefined>(undefined);
  readonly confirming = signal(false);
  readonly notice = signal('');
  readonly current = new FormControl('', { nonNullable: true });
  readonly group = new FormControl('', { nonNullable: true });

  begin({ passphrase }: NewPassphrase): Promise<void> {
    return this.action.run(async () => {
      this.created.set(await unwrap(this.vault.api.beginSetup(passphrase)));
      this.passphrase = passphrase;
    });
  }

  beginReplacing(): Promise<void> {
    const current = this.askCurrent() ? this.current.value : undefined;
    return this.action.run(async () =>
      this.created.set(await unwrap(this.vault.api.beginRecoveryKey(current)))
    );
  }

  // Copying and saving happen in the main process: the page may neither use
  // the clipboard nor write files.
  copy(): Promise<void> {
    return this.action.run(async () => {
      await unwrap(this.vault.api.copyRecoveryKey());
      this.notice.set('Copied. The clipboard is cleared after 60 seconds.');
    });
  }

  save(): Promise<void> {
    return this.action.run(async () => {
      const saved = await unwrap(this.vault.api.saveRecoveryKey());
      this.notice.set(saved ? 'Saved' : '');
    });
  }

  showAgain(): void {
    this.confirming.set(false);
    this.group.reset();
    this.action.error.set('');
  }

  confirm(): Promise<void> {
    return this.action.run(async () => {
      await this.vault.update(
        this.vault.api.confirmRecoveryKey(this.group.value)
      );
      this.finished.emit(this.passphrase);
    });
  }

  cancel(): Promise<void> {
    return this.action.run(async () => {
      await this.vault.update(this.vault.api.cancelRecoveryKey());
      this.cancelled.emit();
    });
  }
}
