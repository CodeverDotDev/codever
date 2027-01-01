import { AsyncPipe } from '@angular/common';
import { Component, inject, Input, OnChanges, signal } from '@angular/core';
import { catchError, Observable, of } from 'rxjs';
import { ModerationTarget, OwnerNotice, PersonalModerationService } from '../../core/personal-moderation.service';
import { ModerationNoticeComponent } from '../moderation-notice/moderation-notice.component';

@Component({
  selector: 'app-owner-moderation-notice',
  imports: [AsyncPipe, ModerationNoticeComponent],
  templateUrl: './owner-moderation-notice.component.html',
})
export class OwnerModerationNoticeComponent implements OnChanges {
  @Input({ required: true }) type: ModerationTarget['type'];
  @Input({ required: true }) entryId: string;
  @Input({ required: true }) userId: string;
  /** Offers "Got it" and hides the notice afterwards. Not in the edit form,
   * where the reason must stay visible beside Make Public. */
  @Input() dismissible = false;
  private readonly api = inject(PersonalModerationService);
  notice$: Observable<OwnerNotice | 'unavailable' | null>;
  /** The notice itself, so an answer for a previous entry hides nothing. */
  readonly dismissed = signal<OwnerNotice | null>(null);
  readonly saving = signal(false);
  readonly failed = signal(false);

  ngOnChanges(): void {
    this.saving.set(false);
    this.failed.set(false);
    this.notice$ = this.api.notice(this.userId, { type: this.type, id: this.entryId })
      .pipe(catchError(() => of('unavailable' as const)));
  }

  dismiss(notice: OwnerNotice): void {
    this.saving.set(true);
    this.failed.set(false);
    this.api.acknowledgeNotice(this.userId, { type: this.type, id: this.entryId }).subscribe({
      next: () => {
        this.dismissed.set(notice);
        this.saving.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.saving.set(false);
      },
    });
  }
}
