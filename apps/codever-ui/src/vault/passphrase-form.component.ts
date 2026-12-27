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
  imports: [ReactiveFormsModule, AutofocusDirective],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      @if (askCurrent()) {
        <div class="mb-3">
          <label class="form-label" for="current">Current passphrase</label>
          <input
            id="current"
            class="form-control"
            type="password"
            autocomplete="off"
            formControlName="current"
            appAutofocus
          />
        </div>
      }
      <div class="mb-3">
        <label class="form-label" for="passphrase">New passphrase</label>
        <input
          id="passphrase"
          class="form-control"
          type="password"
          autocomplete="off"
          aria-describedby="passphrase-help"
          formControlName="passphrase"
          [appAutofocus]="!askCurrent()"
        />
        <div id="passphrase-help" class="form-text">
          At least {{ minLength }} characters. Several random words are easier
          to remember than a short passphrase with special characters.
        </div>
      </div>
      <div class="mb-3">
        <label class="form-label" for="repeated">Repeat new passphrase</label>
        <input
          id="repeated"
          class="form-control"
          type="password"
          autocomplete="off"
          formControlName="repeated"
        />
      </div>
      @if (mismatch() || error()) {
        <p class="text-danger" role="alert">
          {{ mismatch() ? 'The two entries are different.' : error() }}
        </p>
      }
      <button type="submit" class="btn btn-primary" [disabled]="busy()">
        {{ busy() ? 'Please wait…' : submitLabel() }}
      </button>
      @if (canCancel()) {
        <button
          type="button"
          class="btn btn-link"
          [disabled]="busy()"
          (click)="cancelled.emit()"
        >
          Cancel
        </button>
      }
    </form>
  `,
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
