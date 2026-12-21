import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { LEGAL_CONTACT_EMAIL } from '../../../core/legal/terms-version';
import { DataPortabilityService } from '../../../core/user/data-portability.service';
import { copyTextToClipboard } from '../../share-details/share-details';

export interface DeleteAccountRequestDialogData {
  userId: string;
  /** Codever (Keycloak) username, put in the request email */
  username: string;
}

export const DELETE_ACCOUNT_EMAIL_SUBJECT = 'Codever account deletion request';

/**
 * Explains what deleting the account means and opens a pre-filled email to
 * the contact address. It never deletes or changes anything in Codever:
 * deletion requests are handled by hand, as the Privacy Policy states.
 */
@Component({
  selector: 'app-delete-account-request-dialog',
  templateUrl: './delete-account-request-dialog.component.html',
  styleUrls: ['./delete-account-request-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogTitle, MatDialogContent, MatDialogActions],
})
export class DeleteAccountRequestDialogComponent {
  private readonly dialogRef = inject(
    MatDialogRef<DeleteAccountRequestDialogComponent>
  );
  private readonly data = inject<DeleteAccountRequestDialogData>(MAT_DIALOG_DATA);
  private readonly dataPortability = inject(DataPortabilityService);

  readonly contactEmail = LEGAL_CONTACT_EMAIL;
  readonly subject = DELETE_ACCOUNT_EMAIL_SUBJECT;
  readonly copyLabel = signal('Copy address');
  readonly mailtoUrl =
    `mailto:${LEGAL_CONTACT_EMAIL}` +
    `?subject=${encodeURIComponent(DELETE_ACCOUNT_EMAIL_SUBJECT)}` +
    `&body=${encodeURIComponent(
      `Please delete my Codever account.\n\nUsername: ${this.data.username}\n`
    )}`;

  exportBookmarks(): void {
    this.dataPortability.openBookmarksExport(this.data.userId);
  }

  exportNotes(): void {
    this.dataPortability.openNotesExport(this.data.userId);
  }

  copyAddress(): void {
    copyTextToClipboard(this.contactEmail).then(
      () => this.copyLabel.set('Copied'),
      () => this.copyLabel.set('Copy failed')
    );
  }

  /** The link itself opens the email program; this only closes the dialog. */
  onSendRequest(): void {
    this.dialogRef.close('requested');
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
