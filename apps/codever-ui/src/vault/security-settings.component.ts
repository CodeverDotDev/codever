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
type Step = 'setup' | 'app-lock' | 'passphrase' | 'recovery-key';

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
  templateUrl: './security-settings.component.html',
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

  /** The user has just chosen the passphrase, so there is no need to ask. */
  turnOnAfterSetup(passphrase: string): Promise<void> {
    this.show();
    return this.action.run(() =>
      this.vault.update(this.vault.api.turnOnAppLock(passphrase))
    );
  }

  switchAppLock(): Promise<void> {
    const { api } = this.vault;
    const passphrase = this.passphrase.value;
    return this.action.run(async () => {
      await this.vault.update(
        this.state().appLock
          ? api.turnOffAppLock(passphrase)
          : api.turnOnAppLock(passphrase)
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
