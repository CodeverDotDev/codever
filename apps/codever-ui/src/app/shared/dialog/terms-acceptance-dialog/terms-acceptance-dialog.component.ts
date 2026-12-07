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
import { Observable } from 'rxjs';
import { LEGAL_CONTACT_EMAIL } from '../../../core/legal/terms-version';

/** Data of the dialog: the user's status and what accepting/declining does. */
export interface TermsAcceptanceDialogData {
  currentVersion: string;
  effectiveDate: string;
  /** null if the user never accepted any version */
  acceptedVersion: string | null;
  accept: (version: string) => Observable<unknown>;
  decline: () => void;
}

/**
 * Blocking dialog asking the user to accept the current Terms of Service.
 * Opened with disableClose and closeOnNavigation: false, so only the two
 * buttons close it.
 */
@Component({
  selector: 'app-terms-acceptance-dialog',
  templateUrl: './terms-acceptance-dialog.component.html',
  styleUrls: ['./terms-acceptance-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogTitle, MatDialogContent, MatDialogActions],
})
export class TermsAcceptanceDialogComponent {
  readonly data = inject<TermsAcceptanceDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(
    MatDialogRef<TermsAcceptanceDialogComponent, 'accepted' | 'declined'>
  );

  readonly isUpdate = this.data.acceptedVersion !== null;
  readonly contactEmail = LEGAL_CONTACT_EMAIL;
  readonly agreed = signal(false);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  onAgreedChange(event: Event): void {
    this.agreed.set((event.target as HTMLInputElement).checked);
  }

  accept(): void {
    if (!this.agreed() || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    this.data.accept(this.data.currentVersion).subscribe({
      next: () => this.dialogRef.close('accepted'),
      error: () => {
        this.saving.set(false);
        this.errorMessage.set(
          'Your acceptance could not be saved. Please try again.'
        );
      },
    });
  }

  decline(): void {
    this.dialogRef.close('declined');
    this.data.decline();
  }
}
