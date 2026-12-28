import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { Credential } from '../../../codever-desktop/src/preload/api';
import { AutofocusDirective } from './autofocus.directive';
import { PassphraseFieldComponent } from './passphrase-field.component';

/**
 * Asks for the passphrase or, instead, the recovery key. The screen around it
 * opens the vault or a backup with it and passes in the result.
 */
@Component({
  selector: 'app-credential-form',
  imports: [ReactiveFormsModule, AutofocusDirective, PassphraseFieldComponent],
  templateUrl: './credential-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CredentialFormComponent {
  readonly submitLabel = input.required<string>();
  readonly busy = input(false);
  readonly error = input('');
  readonly submitted = output<Credential>();
  /** The user chose the other method, so an old error no longer fits. */
  readonly switched = output<void>();

  readonly withRecoveryKey = signal(false);
  readonly passphrase = new FormControl('', { nonNullable: true });
  readonly recoveryKey = new FormControl('', { nonNullable: true });

  switchMethod(): void {
    this.withRecoveryKey.update((value) => !value);
    this.passphrase.reset();
    this.recoveryKey.reset();
    this.switched.emit();
  }

  submit(): void {
    this.submitted.emit(
      this.withRecoveryKey()
        ? { recoveryKey: this.recoveryKey.value }
        : { passphrase: this.passphrase.value }
    );
  }
}
