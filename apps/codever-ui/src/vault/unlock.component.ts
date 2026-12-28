import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Action } from './action';
import { AutofocusDirective } from './autofocus.directive';
import { PassphraseFieldComponent } from './passphrase-field.component';
import { VaultService } from './vault.service';

/** Opens the vault with the passphrase or the recovery key. */
@Component({
  selector: 'app-unlock',
  imports: [ReactiveFormsModule, AutofocusDirective, PassphraseFieldComponent],
  template: `
    <form (submit)="$event.preventDefault(); unlock()">
      <!-- Two fields instead of one that changes, so that a passphrase never
           appears readable in the field for the recovery key. -->
      @if (!withRecoveryKey()) {
        <div class="mb-3">
          <label class="form-label" for="passphrase">Passphrase</label>
          <app-passphrase-field>
            <input
              id="passphrase"
              class="form-control"
              type="password"
              autocomplete="off"
              [formControl]="passphrase"
              appAutofocus
            />
          </app-passphrase-field>
        </div>
      } @else {
        <div class="mb-3">
          <label class="form-label" for="recovery-key">Recovery key</label>
          <input
            id="recovery-key"
            class="form-control font-monospace"
            autocomplete="off"
            aria-describedby="recovery-key-help"
            [formControl]="recoveryKey"
            appAutofocus
          />
          <div id="recovery-key-help" class="form-text">
            14 groups of 4 characters. You then choose a new passphrase.
          </div>
        </div>
      }
      @if (action.error()) {
        <p class="text-danger" role="alert">{{ action.error() }}</p>
      }
      <button type="submit" class="btn btn-primary" [disabled]="action.busy()">
        {{ action.busy() ? 'Opening…' : submitLabel() }}
      </button>
      <button
        type="button"
        class="btn btn-link"
        [disabled]="action.busy()"
        (click)="switchMethod()"
      >
        {{
          withRecoveryKey() ? 'Use the passphrase' : 'Forgot your passphrase?'
        }}
      </button>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockComponent {
  readonly submitLabel = input('Unlock');

  private readonly vault = inject(VaultService);
  readonly action = new Action();
  readonly withRecoveryKey = signal(false);
  readonly passphrase = new FormControl('', { nonNullable: true });
  readonly recoveryKey = new FormControl('', { nonNullable: true });

  switchMethod(): void {
    this.withRecoveryKey.update((value) => !value);
    this.passphrase.reset();
    this.recoveryKey.reset();
    this.action.error.set('');
  }

  unlock(): Promise<void> {
    return this.action.run(() =>
      this.vault.update(
        this.vault.api.unlock(
          this.withRecoveryKey()
            ? { recoveryKey: this.recoveryKey.value }
            : { passphrase: this.passphrase.value }
        )
      )
    );
  }
}
