import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import type { Credential } from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { CredentialFormComponent } from './credential-form.component';
import { VaultService } from './vault.service';

/** Opens the vault with the passphrase or the recovery key. */
@Component({
  selector: 'app-unlock',
  imports: [CredentialFormComponent],
  template: `
    <app-credential-form
      [submitLabel]="submitLabel()"
      [busy]="action.busy()"
      [error]="action.error()"
      (submitted)="unlock($event)"
      (switched)="action.error.set('')"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockComponent {
  readonly submitLabel = input('Unlock');

  private readonly vault = inject(VaultService);
  readonly action = new Action();

  unlock(credential: Credential): Promise<void> {
    return this.action.run(() =>
      this.vault.update(this.vault.api.unlock(credential))
    );
  }
}
