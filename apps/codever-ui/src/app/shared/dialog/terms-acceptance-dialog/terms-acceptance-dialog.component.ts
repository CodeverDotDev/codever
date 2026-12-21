import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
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
import { TermsOfServiceComponent } from '../../../public/terms/terms-of-service.component';
import { PrivacyPolicyComponent } from '../../../public/privacy/privacy-policy.component';

type LegalDocument = 'terms' | 'privacy';

/** Paths of the legal pages; links to them switch the dialog's tab. */
const DOCUMENT_PATHS: Record<string, LegalDocument> = {
  '/terms-and-conditions': 'terms',
  '/privacy-policy': 'privacy',
};

/** Data of the dialog: the user's status and what accepting/declining does. */
export interface TermsAcceptanceDialogData {
  currentVersion: string;
  effectiveDate: string;
  /** null if the user never accepted any version */
  acceptedVersion: string | null;
  /** true if the user used Codever before, with or without an acceptance */
  existingUser: boolean;
  accept: (version: string) => Observable<unknown>;
  decline: () => void;
  /** Open the export dialogs on top of this one (reads work before acceptance). */
  exportBookmarks: () => void;
  exportNotes: () => void;
}

/**
 * Blocking dialog asking the user to accept the current Terms of Service.
 * Opened with disableClose and closeOnNavigation: false, so only the two
 * buttons close it. The Terms and the Privacy Policy are shown inside it,
 * so the user does not have to leave the dialog to read them.
 */
@Component({
  selector: 'app-terms-acceptance-dialog',
  templateUrl: './terms-acceptance-dialog.component.html',
  styleUrls: ['./terms-acceptance-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    TermsOfServiceComponent,
    PrivacyPolicyComponent,
  ],
})
export class TermsAcceptanceDialogComponent {
  readonly data = inject<TermsAcceptanceDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(
    MatDialogRef<TermsAcceptanceDialogComponent, 'accepted' | 'declined'>
  );

  readonly isUpdate =
    this.data.acceptedVersion !== null || this.data.existingUser;
  readonly contactEmail = LEGAL_CONTACT_EMAIL;
  readonly agreed = signal(false);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly document = signal<LegalDocument>('terms');
  private readonly legalDocument =
    viewChild.required<ElementRef<HTMLElement>>('legalDocument');

  constructor() {
    // Links between the documents switch the tab instead of navigating.
    // Listen in the capture phase so RouterLink never sees the click.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const element = this.legalDocument().nativeElement;
      const listener = (event: MouseEvent) => this.onDocumentClick(event);
      element.addEventListener('click', listener, { capture: true });
      destroyRef.onDestroy(() =>
        element.removeEventListener('click', listener, { capture: true })
      );
    });
  }

  show(document: LegalDocument): void {
    this.document.set(document);
    this.legalDocument().nativeElement.scrollTop = 0;
  }

  onDocumentClick(event: MouseEvent): void {
    const link = (event.target as HTMLElement).closest('a');
    const target = link && DOCUMENT_PATHS[link.getAttribute('href') ?? ''];
    if (target) {
      event.preventDefault();
      event.stopPropagation();
      this.show(target);
    }
  }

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
