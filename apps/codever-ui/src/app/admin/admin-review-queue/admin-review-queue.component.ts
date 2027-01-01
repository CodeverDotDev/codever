import { DatePipe, KeyValuePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { AdminService } from '../../core/admin/admin.service';
import {
  ModerationCase,
  ModerationPage,
  ModerationResult,
  ModerationTarget,
  REPORT_LABELS,
} from '../../core/admin/moderation.model';
import { ModerationDecisionComponent } from '../../shared/moderation-decision/moderation-decision.component';

@Component({
  selector: 'app-admin-review-queue',
  templateUrl: './admin-review-queue.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [DatePipe, KeyValuePipe],
})
export class AdminReviewQueueComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  readonly reasons = REPORT_LABELS;
  page = 1;
  queue?: ModerationPage;
  loading = false;
  unavailable = false;

  ngOnInit(): void {
    this.load();
  }

  load(page = this.page): void {
    this.page = page;
    this.loading = true;
    this.queue = undefined;
    this.adminService
      .getModerationCases(page, 25)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (queue) => {
          const lastPage = Math.max(1, Math.ceil(queue.total / queue.limit));
          if (page > lastPage) {
            this.load(lastPage);
            return;
          }
          this.queue = queue;
          this.loading = false;
        },
        error: () => (this.loading = false),
      });
  }

  review({ type, id, caseId }: ModerationCase): void {
    this.unavailable = false;
    this.dialog
      .open<ModerationDecisionComponent, ModerationTarget, ModerationResult>(
        ModerationDecisionComponent,
        { data: { type, id, caseId }, width: '48rem', autoFocus: false }
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result) {
          this.unavailable = result === 'unavailable';
          this.load();
        }
      });
  }
}
