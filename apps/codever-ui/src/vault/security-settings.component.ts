import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { LockPeriod } from '../../../codever-desktop/src/core/limits';
import { LOCK_PERIODS } from '../../../codever-desktop/src/core/limits';
import type { VaultState } from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { AutofocusDirective } from './autofocus.directive';
import { PassphraseFieldComponent } from './passphrase-field.component';
import type { NewPassphrase } from './passphrase-form.component';
import { PassphraseFormComponent } from './passphrase-form.component';
import { RecoveryKeySetupComponent } from './recovery-key-setup.component';
import { VaultService } from './vault.service';

type OpenState = Extract<VaultState, { kind: 'open' }>;
/** What is shown instead of the overview. */
type Step = 'setup' | 'turn-off' | 'passphrase' | 'recovery-key';

/** App lock, passphrase and recovery key of an open vault. */
@Component({
  selector: 'app-security-settings',
  imports: [
    ReactiveFormsModule,
    AutofocusDirective,
    PassphraseFieldComponent,
    PassphraseFormComponent,
    RecoveryKeySetupComponent,
  ],
  template: `
    @switch (step()) {
      @case ('setup') {
        <app-recovery-key-setup
          [withPassphrase]="true"
          (finished)="turnOn()"
          (cancelled)="show()"
        />
      }
      @case ('recovery-key') {
        <app-recovery-key-setup
          [withPassphrase]="false"
          [askCurrent]="state().appLock"
          (finished)="show(undefined, 'The new recovery key is valid now.')"
          (cancelled)="show()"
        />
      }
      @case ('passphrase') {
        <h2 class="h4">Change the passphrase</h2>
        <p>
          Your recovery key stays valid. Backups you made earlier still open
          with the old passphrase.
        </p>
        <app-passphrase-form
          submitLabel="Change passphrase"
          [askCurrent]="state().appLock"
          [busy]="action.busy()"
          [error]="action.error()"
          (submitted)="changePassphrase($event)"
          (cancelled)="show()"
        />
      }
      @case ('turn-off') {
        <h2 class="h4">Turn off the app lock</h2>
        <p>The vault will then open without a passphrase on this Mac.</p>
        <form (submit)="$event.preventDefault(); turnOff()">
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
          @if (action.error()) {
            <p class="text-danger" role="alert">{{ action.error() }}</p>
          }
          <button
            type="submit"
            class="btn btn-primary"
            [disabled]="action.busy()"
          >
            {{ action.busy() ? 'Please wait…' : 'Turn off' }}
          </button>
          <button
            type="button"
            class="btn btn-link"
            [disabled]="action.busy()"
            (click)="show()"
          >
            Cancel
          </button>
        </form>
      }
      @default {
        <h2 class="h4">App lock</h2>
        @if (state().appLock) {
          <p>
            The app lock is on. The vault opens only with your passphrase or
            recovery key. It locks when you quit the app, when your Mac sleeps
            or its screen locks, and after a time without input.
          </p>
          <div class="mb-3">
            <label class="form-label" for="period">Lock after</label>
            <select
              id="period"
              class="form-select w-auto"
              [disabled]="action.busy()"
              (change)="setPeriod($any($event.target).value)"
            >
              @for (minutes of periods; track minutes) {
                <option
                  [value]="minutes"
                  [selected]="minutes === state().lockAfterMinutes"
                >
                  {{ minutes }} {{ minutes === 1 ? 'minute' : 'minutes' }}
                </option>
              }
            </select>
          </div>
          <button
            type="button"
            class="btn btn-primary me-2"
            [disabled]="action.busy()"
            (click)="lock()"
          >
            Lock now
          </button>
          <button
            type="button"
            class="btn btn-outline-secondary"
            (click)="show('turn-off')"
          >
            Turn off the app lock
          </button>
        } @else {
          <p>
            The app lock is off. The vault opens by itself with the key in your
            Mac's Keychain, so anyone who uses your unlocked Mac can read the
            notes. With the app lock, it asks for a passphrase.
          </p>
          @if (state().hasPassphrase) {
            <p>
              The app lock uses the passphrase you already have. If you are not
              sure that you remember it, change it first.
            </p>
          }
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="action.busy()"
            (click)="state().hasPassphrase ? turnOn() : show('setup')"
          >
            Turn on the app lock
          </button>
        }
        @if (state().hasPassphrase) {
          <h2 class="h4 mt-4">Passphrase and recovery key</h2>
          <button
            type="button"
            class="btn btn-outline-secondary me-2"
            (click)="show('passphrase')"
          >
            Change the passphrase
          </button>
          <button
            type="button"
            class="btn btn-outline-secondary"
            (click)="show('recovery-key')"
          >
            Replace the recovery key
          </button>
        }
        @if (action.error()) {
          <p class="text-danger mt-3" role="alert">{{ action.error() }}</p>
        }
        <p class="mt-3" role="status">{{ notice() }}</p>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecuritySettingsComponent {
  readonly state = input.required<OpenState>();

  private readonly vault = inject(VaultService);
  readonly periods = LOCK_PERIODS;
  readonly action = new Action();
  readonly step = signal<Step | undefined>(undefined);
  readonly notice = signal('');
  readonly passphrase = new FormControl('', { nonNullable: true });

  /** Shows a step, or the overview without one. */
  show(step?: Step, notice = ''): void {
    this.step.set(step);
    this.notice.set(notice);
    this.passphrase.reset();
    this.action.error.set('');
  }

  turnOn(): Promise<void> {
    this.show();
    return this.action.run(() =>
      this.vault.update(this.vault.api.turnOnAppLock())
    );
  }

  turnOff(): Promise<void> {
    return this.action.run(async () => {
      await this.vault.update(
        this.vault.api.turnOffAppLock(this.passphrase.value)
      );
      this.show();
    });
  }

  changePassphrase({ passphrase, current }: NewPassphrase): Promise<void> {
    return this.action.run(async () => {
      await this.vault.update(
        this.vault.api.changePassphrase(passphrase, current)
      );
      this.show(undefined, 'The passphrase was changed.');
    });
  }

  setPeriod(minutes: string): Promise<void> {
    return this.action.run(() =>
      this.vault.update(
        this.vault.api.setLockPeriod(Number(minutes) as LockPeriod)
      )
    );
  }

  /** The main process reloads the page afterwards. */
  lock(): Promise<void> {
    return this.action.run(() => this.vault.update(this.vault.api.lock()));
  }
}
