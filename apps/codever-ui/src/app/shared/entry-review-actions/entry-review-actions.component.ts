import { ChangeDetectionStrategy, Component, DestroyRef, inject, Input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { AuthenticationService } from '../../core/auth/authentication.service';
import type { ModerationResult } from '../../core/admin/moderation.model';
import { ModerationTarget } from '../../core/personal-moderation.service';
import { ModerationDecisionComponent } from '../moderation-decision/moderation-decision.component';
import { ReportDialogComponent } from '../report-dialog/report-dialog.component';

export interface PublicEntryRemoved extends ModerationTarget {
  action: Exclude<ModerationResult, 'keep'>;
}

@Component({
  selector: 'app-entry-review-actions',
  templateUrl: './entry-review-actions.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class EntryReviewActionsComponent {
  @Input({ required: true }) type: ModerationTarget['type'];
  @Input({ required: true }) entry: { _id?: string; public?: boolean; userId?: string };
  @Input({ required: true }) userId: string | null;
  readonly removed = output<PublicEntryRemoved>();
  readonly auth = inject(AuthenticationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  report(): void {
    this.dialog.open(ReportDialogComponent, {
      data: { type: this.type, id: this.entry._id },
      width: '480px',
    });
  }

  moderate(): void {
    const target = { type: this.type, id: this.entry._id };
    this.dialog.open<ModerationDecisionComponent, ModerationTarget, ModerationResult>(
      ModerationDecisionComponent, { data: target, width: '850px' }
    ).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((action) => {
      // A 404 also makes the public card stale. Keep and cancel leave it in place.
      if (action === 'unpublish' || action === 'delete' || action === 'unavailable') {
        this.removed.emit({ ...target, action });
      }
    });
  }
}
