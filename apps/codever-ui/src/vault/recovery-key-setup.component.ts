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
  template: `
    @if (!created()) {
      @if (withPassphrase()) {
        <h2 class="h4">Set up a passphrase and recovery key</h2>
        <p>
          Codever does not know your passphrase and cannot reset it. In the next
          step you get a recovery key for the case that you forget it.
        </p>
        <app-passphrase-form
          submitLabel="Continue"
          [busy]="action.busy()"
          [error]="action.error()"
          (submitted)="begin($event)"
          (cancelled)="cancel()"
        />
      } @else {
        <h2 class="h4">Replace the recovery key</h2>
        <p>
          The old recovery key stops working once you have confirmed the new
          one. Backups you made earlier still open with the old one.
        </p>
        <form (submit)="$event.preventDefault(); beginReplacing()">
          @if (askCurrent()) {
            <div class="mb-3">
              <label class="form-label" for="current">Current passphrase</label>
              <app-passphrase-field>
                <input
                  id="current"
                  class="form-control"
                  type="password"
                  autocomplete="off"
                  [formControl]="current"
                  appAutofocus
                />
              </app-passphrase-field>
            </div>
          }
          @if (action.error()) {
            <p class="text-danger" role="alert">{{ action.error() }}</p>
          }
          <button
            type="submit"
            class="btn btn-primary"
            [disabled]="action.busy()"
          >
            {{ action.busy() ? 'Please wait…' : 'Create a new recovery key' }}
          </button>
          <button
            type="button"
            class="btn btn-link"
            [disabled]="action.busy()"
            (click)="cancel()"
          >
            Cancel
          </button>
        </form>
      }
    } @else if (!confirming()) {
      <h2 class="h4">Your recovery key</h2>
      <p>
        It opens your vault if you forget the passphrase. Print it or write it
        down, and keep it in a safe place, not only on this computer.
        <strong>
          If you lose both, nobody can open your notes, not even Codever.
        </strong>
      </p>
      <p class="border rounded p-3 font-monospace fs-5" data-recovery-key>
        {{ created()?.recoveryKey }}
      </p>
      <p>
        <button
          type="button"
          class="btn btn-outline-secondary me-2"
          (click)="copy()"
        >
          Copy
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary"
          (click)="save()"
        >
          Save as a text file
        </button>
        <span class="ms-2" role="status">{{ notice() }}</span>
      </p>
      @if (action.error()) {
        <p class="text-danger" role="alert">{{ action.error() }}</p>
      }
      <button
        type="button"
        class="btn btn-primary"
        (click)="confirming.set(true)"
      >
        I have saved it
      </button>
      <button type="button" class="btn btn-link" (click)="cancel()">
        Cancel
      </button>
    } @else {
      <h2 class="h4">Check your recovery key</h2>
      <form (submit)="$event.preventDefault(); confirm()">
        <div class="mb-3">
          <label class="form-label" for="group">
            Enter group {{ created()?.requestedGroup }} of your recovery key
          </label>
          <input
            id="group"
            class="form-control font-monospace"
            autocomplete="off"
            autocapitalize="characters"
            aria-describedby="group-help"
            [formControl]="group"
            appAutofocus
          />
          <div id="group-help" class="form-text">
            A group is 4 characters between two dashes.
          </div>
        </div>
        @if (action.error()) {
          <p class="text-danger" role="alert">{{ action.error() }}</p>
        }
        <button
          type="submit"
          class="btn btn-primary"
          [disabled]="action.busy()"
        >
          Finish
        </button>
        <button type="button" class="btn btn-link" (click)="showAgain()">
          Show the key again
        </button>
        <button type="button" class="btn btn-link" (click)="cancel()">
          Cancel
        </button>
      </form>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecoveryKeySetupComponent {
  /** True for the first setup, false for replacing only the recovery key. */
  readonly withPassphrase = input.required<boolean>();
  readonly askCurrent = input(false);
  readonly finished = output<void>();
  readonly cancelled = output<void>();

  private readonly vault = inject(VaultService);
  readonly action = new Action();
  readonly created = signal<NewRecoveryKey | undefined>(undefined);
  readonly confirming = signal(false);
  readonly notice = signal('');
  readonly current = new FormControl('', { nonNullable: true });
  readonly group = new FormControl('', { nonNullable: true });

  begin({ passphrase }: NewPassphrase): Promise<void> {
    return this.action.run(async () =>
      this.created.set(await unwrap(this.vault.api.beginSetup(passphrase)))
    );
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
      this.finished.emit();
    });
  }

  cancel(): Promise<void> {
    return this.action.run(async () => {
      await this.vault.update(this.vault.api.cancelRecoveryKey());
      this.cancelled.emit();
    });
  }
}
