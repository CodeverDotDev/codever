import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import iziToast from 'izitoast';
import { interval, switchMap, take, throwError } from 'rxjs';
import {
  ContentReport,
  ModerationTarget,
  PersonalModerationService,
} from '../../core/personal-moderation.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { REPORT_LABELS } from '../../core/admin/moderation.model';

@Component({
  selector: 'app-report-dialog',
  imports: [FormsModule, MatDialogModule],
  templateUrl: './report-dialog.component.html',
})
export class ReportDialogComponent {
  readonly target = inject<ModerationTarget>(MAT_DIALOG_DATA);
  readonly dialog = inject(MatDialogRef<ReportDialogComponent, boolean>);
  private readonly api = inject(PersonalModerationService);
  private readonly userInfo = inject(UserInfoStore);
  private readonly destroyRef = inject(DestroyRef);

  reason: ContentReport['reason'] | '' = '';
  readonly reasons = Object.entries(REPORT_LABELS);
  details = '';
  readonly saving = signal(false);
  readonly error = signal('');
  readonly retryIn = signal(0);

  submit(): void {
    const details = this.details.trim();
    if (!this.reason || details.length > 500 || this.saving() || this.retryIn()) {
      return;
    }
    const { type, id } = this.target;
    const report: ContentReport = { type, id, reason: this.reason };
    if (details) {
      report.details = details;
    }
    this.saving.set(true);
    this.dialog.disableClose = true;
    this.error.set('');
    this.userInfo.getUserId$().pipe(
      take(1),
      switchMap((userId) => userId
        ? this.api.report(userId, report)
        : throwError(() => new Error('Sign in required'))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.dialog.close(true);
        iziToast.success({ title: 'Report received', timeout: 4000 });
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.dialog.disableClose = false;
        if (error.status === 429) {
          const delay = Number(error.headers?.get('Retry-After'));
          const seconds = Number.isInteger(delay) && delay > 0 ? delay : 60;
          this.retryIn.set(seconds);
          interval(1000).pipe(take(seconds), takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.retryIn.update((remaining) => remaining - 1));
        } else {
          this.error.set(error.status === 404
            ? 'This entry is no longer available.'
            : 'Your report could not be sent. Please try again.');
        }
      },
    });
  }
}
