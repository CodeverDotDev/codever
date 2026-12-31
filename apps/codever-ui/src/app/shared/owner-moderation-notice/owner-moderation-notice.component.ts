import { AsyncPipe } from '@angular/common';
import { Component, inject, Input, OnChanges } from '@angular/core';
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
  private readonly api = inject(PersonalModerationService);
  notice$: Observable<OwnerNotice | 'unavailable' | null>;

  ngOnChanges(): void {
    this.notice$ = this.api.notice(this.userId, { type: this.type, id: this.entryId })
      .pipe(catchError(() => of('unavailable' as const)));
  }
}
