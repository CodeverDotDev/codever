import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { publicEntryLink } from '../../core/admin/admin.model';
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
import { environment } from '../../../environments/environment';
import { copyTextToClipboard } from '../share-details/share-details';
import { BLANK, SUGGESTIONS } from './moderation-suggestions';
import { ModerationNoticeComponent } from '../moderation-notice/moderation-notice.component';

@Component({
  selector: 'app-moderation-decision',
  imports: [DatePipe, FormsModule, MatDialogModule, ModerationNoticeComponent, RouterLink],
  templateUrl: './moderation-decision.component.html',
  styleUrls: ['./moderation-decision.component.scss'],
})
export class ModerationDecisionComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly target = inject<ModerationTarget>(MAT_DIALOG_DATA);
  readonly dialog = inject(MatDialogRef<ModerationDecisionComponent, ModerationResult>);
  protected readonly entryLink = publicEntryLink(this.target);
  protected readonly copyStatus = signal('');
  private copyStatusTimer?: ReturnType<typeof setTimeout>;
  readonly reasons = REPORT_LABELS;
  readonly review = signal<ModerationReview | null>(null);
  readonly error = signal('');
  readonly saving = signal(false);
  classification: ModerationClassification | '' = '';
  /** Chosen with its button, but not confirmed yet. */
  pending: Exclude<ModerationAction, 'keep'> | '' = '';
  rationale = '';
  ownerMessage = '';
  preview = false;
  protected readonly blank = BLANK;

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => clearTimeout(this.copyStatusTimer));
    this.load();
  }

  protected copyLink(): void {
    copyTextToClipboard(environment.HOST + this.entryLink.join('/')).then(
      () => this.showCopyStatus('Copied', 1300),
      () => this.showCopyStatus('Link could not be copied', 5000)
    );
  }

  private showCopyStatus(status: string, duration: number): void {
    clearTimeout(this.copyStatusTimer);
    this.copyStatus.set(status);
    this.copyStatusTimer = setTimeout(() => this.copyStatus.set(''), duration);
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
    // An unedited suggestion belongs to the previous classification.
    const previous = this.suggestions;
    if (this.rationale === previous?.rationale) {
      this.rationale = '';
    }
    if (this.ownerMessage === previous?.ownerMessage) {
      this.ownerMessage = '';
    }
    this.classification = value;
    this.preview = false;
    // Nothing is sent to the owner when the entry stays public.
    if (!value || value === 'legitimate') {
      this.ownerMessage = '';
    }
  }

  protected get suggestions() {
    return this.classification ? SUGGESTIONS[this.classification] : undefined;
  }

  /** Fills the empty field and selects the part to replace, if there is one. */
  protected useSuggestion(
    field: 'rationale' | 'ownerMessage',
    control: HTMLTextAreaElement
  ): void {
    const text = this.suggestions[field];
    this[field] = text;
    // ngModel updates the control only later, too late for the selection.
    control.value = text;
    control.focus();
    const blank = text.indexOf(BLANK);
    control.setSelectionRange(
      blank < 0 ? text.length : blank,
      blank < 0 ? text.length : blank + BLANK.length
    );
  }

  can(action: ModerationAction): boolean {
    const length = this.rationale.trim().length;
    if (
      !this.review() ||
      this.saving() ||
      !this.classification ||
      !length ||
      length > 500 ||
      this.rationale.includes(BLANK)
    ) {
      return false;
    }
    switch (action) {
      case 'keep':
        return this.classification === 'legitimate';
      case 'unpublish':
        return this.classification !== 'legitimate' && this.ownerMessage.trim().length <= 500;
      case 'delete':
        return this.classification !== 'legitimate' && this.classification !== 'off_topic';
    }
  }

  ask(action: Exclude<ModerationAction, 'keep'>): void {
    if (this.can(action)) {
      this.error.set('');
      this.pending = action;
      // The clicked button is replaced. Start on Back, so Enter never confirms.
      this.focus('back');
      // The consequences are the last part of the content, which may scroll.
      afterNextRender(() => {
        const content = this.host.nativeElement.querySelector('mat-dialog-content');
        content.scrollTop = content.scrollHeight;
      }, { injector: this.injector });
    }
  }

  back(): void {
    const action = this.pending;
    this.pending = '';
    this.focus(action);
  }

  private focus(id: string): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus(),
      { injector: this.injector }
    );
  }

  submit(action: ModerationAction): void {
    if (!this.can(action) || !this.classification || (action !== 'keep' && this.pending !== action)) {
      return;
    }
    const { revision, caseId } = this.review();
    const decision: ModerationDecision = {
      revision,
      classification: this.classification,
      action,
      rationale: this.rationale.trim(),
    };
    if (action === 'unpublish' && this.ownerMessage.trim()) {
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
    this.pending = '';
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
