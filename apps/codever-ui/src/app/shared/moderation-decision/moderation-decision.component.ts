import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { AdminService } from '../../core/admin/admin.service';
import {
  ModerationAction,
  ModerationClassification,
  ModerationDecision,
  ModerationResult,
  ModerationReview,
  ModerationTarget,
  REPORT_LABELS,
} from '../../core/admin/moderation.model';
import { ModerationNoticeComponent } from '../moderation-notice/moderation-notice.component';

@Component({
  selector: 'app-moderation-decision',
  imports: [DatePipe, FormsModule, MatDialogModule, ModerationNoticeComponent],
  templateUrl: './moderation-decision.component.html',
  styleUrls: ['./moderation-decision.component.scss'],
})
export class ModerationDecisionComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly target = inject<ModerationTarget>(MAT_DIALOG_DATA);
  readonly dialog = inject(MatDialogRef<ModerationDecisionComponent, ModerationResult>);
  readonly reasons = REPORT_LABELS;
  readonly review = signal<ModerationReview | null>(null);
  readonly error = signal('');
  readonly saving = signal(false);
  classification: ModerationClassification | '' = '';
  action: ModerationAction | '' = '';
  rationale = '';
  ownerMessage = '';
  preview = false;
  confirmed = false;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error.set('');
    this.adminService.getModerationReview(this.target)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (review) => this.review.set(review),
        error: (error: HttpErrorResponse) => this.onError(error),
      });
  }

  classify(value: ModerationClassification | ''): void {
    this.classification = value;
    this.chooseAction(!value ? '' : value === 'legitimate' ? 'keep' : 'unpublish');
  }

  chooseAction(action: ModerationAction | ''): void {
    // Confirmation applies only to the current action. Only Make private
    // delivers a message, so don't carry its draft into a different decision.
    this.action = action;
    this.confirmed = false;
    this.preview = false;
    if (action !== 'unpublish') {
      this.ownerMessage = '';
    }
  }

  get canSubmit(): boolean {
    const length = this.rationale.trim().length;
    if (!this.review() || this.saving() || !this.classification || !length || length > 500) {
      return false;
    }
    if (this.classification === 'legitimate') {
      return this.action === 'keep';
    }
    return this.confirmed && (this.action === 'unpublish'
      ? this.ownerMessage.trim().length <= 500
      : this.action === 'delete' && this.classification !== 'off_topic');
  }

  submit(): void {
    if (!this.canSubmit || !this.classification || !this.action) {
      return;
    }
    const { revision, caseId } = this.review();
    const decision: ModerationDecision = {
      revision,
      classification: this.classification,
      action: this.action,
      rationale: this.rationale.trim(),
    };
    if (this.action === 'unpublish' && this.ownerMessage.trim()) {
      decision.ownerMessage = this.ownerMessage.trim();
    }
    this.error.set('');
    this.saving.set(true);
    this.dialog.disableClose = true;
    this.adminService.submitModerationDecision(this.target, caseId, decision)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ action }) => this.dialog.close(action),
        error: (error: HttpErrorResponse) => this.onError(error),
      });
  }

  private onError(error: HttpErrorResponse): void {
    if (error.status === 404) {
      this.dialog.close('unavailable');
      return;
    }
    this.saving.set(false);
    this.dialog.disableClose = false;
    this.confirmed = false;
    if (error.status === 409) {
      // A different revision or new reports may change the decision. Require
      // a fresh review rather than resubmitting the old rationale on reload.
      this.review.set(null);
      this.classify('');
      this.rationale = '';
      this.error.set('The entry or case has changed. Reload and review it again before deciding.');
    } else if (this.review()) {
      this.error.set('The decision could not be confirmed. Check the review status before trying again.');
    } else {
      this.error.set('The review could not be loaded.');
    }
  }
}
