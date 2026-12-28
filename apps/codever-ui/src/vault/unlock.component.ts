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
  templateUrl: './unlock.component.html',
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
