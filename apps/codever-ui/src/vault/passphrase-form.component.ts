import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { PASSPHRASE_MIN_LENGTH } from '../../../codever-desktop/src/core/limits';
import { AutofocusDirective } from './autofocus.directive';
import { PassphraseFieldComponent } from './passphrase-field.component';

export interface NewPassphrase {
  passphrase: string;
  /** Only if the form asks for it. */
  current?: string;
}

/**
 * Asks for a new passphrase twice. The screen around it decides what happens
 * with it and passes in the result.
 */
@Component({
  selector: 'app-passphrase-form',
  imports: [ReactiveFormsModule, AutofocusDirective, PassphraseFieldComponent],
  templateUrl: './passphrase-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PassphraseFormComponent {
  readonly submitLabel = input.required<string>();
  readonly askCurrent = input(false);
  readonly canCancel = input(true);
  readonly busy = input(false);
  readonly error = input('');
  readonly submitted = output<NewPassphrase>();
  readonly cancelled = output<void>();

  readonly minLength = PASSPHRASE_MIN_LENGTH;
  readonly mismatch = signal(false);
  readonly form = new FormGroup({
    current: new FormControl('', { nonNullable: true }),
    passphrase: new FormControl('', { nonNullable: true }),
    repeated: new FormControl('', { nonNullable: true }),
  });

  submit(): void {
    const { current, passphrase, repeated } = this.form.getRawValue();
    this.mismatch.set(passphrase !== repeated);
    if (!this.mismatch()) {
      // The main process checks the length, so that the rule is in one place.
      this.submitted.emit(
        this.askCurrent() ? { passphrase, current } : { passphrase }
      );
    }
  }
}
