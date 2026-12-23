import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { LinkChecksService } from '../../../core/link-checks.service';
import { Bookmark } from '../../../core/model/bookmark';
import {
  LINK_CHECK_RESULT_LABELS,
  LinkCheckGroup,
  LinkCheckResult,
  linkCheckReason,
} from '../../../core/model/link-check';
import { PersonalBookmarksService } from '../../../core/personal-bookmarks.service';
import { DeleteResourceDialogComponent } from '../../../shared/dialog/delete-bookmark-dialog/delete-resource-dialog.component';

export const LINK_CHECK_PAGE_SIZE = 20;

const CLASH_TEXTS = {
  own: 'You already have a bookmark with the new link.',
  public: 'Somebody else already has a public bookmark with the new link.',
};

/** One group of check results, with everything the owner can do about them. */
@Component({
  selector: 'app-link-check-group',
  templateUrl: './link-check-group.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink],
})
export class LinkCheckGroupComponent {
  private readonly linkChecks = inject(LinkChecksService);
  private readonly bookmarks = inject(PersonalBookmarksService);
  private readonly dialog = inject(MatDialog);

  readonly userId = input.required<string>();
  readonly group = input.required<LinkCheckGroup>();
  readonly heading = input.required<string>();
  readonly explanation = input('');
  /** Loads the results again whenever it changes. */
  readonly version = input(0);
  /** Something was done that can move results between groups. */
  readonly changed = output<void>();

  readonly items = signal<LinkCheckResult[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pages = computed(() =>
    Math.max(1, Math.ceil(this.total() / LINK_CHECK_PAGE_SIZE))
  );
  readonly loadFailed = signal(false);
  /** The bookmark an action is running for. */
  readonly pendingId = signal<string | null>(null);
  readonly failure = signal<{ id: string; text: string } | null>(null);
  /** The open inline form, for a new link or a site to exclude. */
  readonly form = signal<{ id: string; type: 'link' | 'site' } | null>(null);
  formValue = '';

  readonly labels = LINK_CHECK_RESULT_LABELS;
  readonly reason = linkCheckReason;
  readonly clashTexts = CLASH_TEXTS;

  constructor() {
    effect(() => {
      this.version();
      this.userId();
      untracked(() => this.load(this.page()));
    });
  }

  load(page: number): void {
    this.linkChecks
      .getResults(this.userId(), this.group(), page, LINK_CHECK_PAGE_SIZE)
      .subscribe({
        next: ({ results, total }) => {
          this.loadFailed.set(false);
          this.total.set(total);
          if (results.length === 0 && page > 1) {
            // the last result of the last page was handled
            this.load(Math.min(page - 1, this.pages()));
            return;
          }
          this.items.set(results);
          this.page.set(page);
        },
        error: () => this.loadFailed.set(true),
      });
  }

  isFormOpen(item: LinkCheckResult, type: 'link' | 'site'): boolean {
    return this.form()?.id === item.bookmarkId && this.form().type === type;
  }

  openForm(item: LinkCheckResult, type: 'link' | 'site'): void {
    this.formValue = type === 'link' ? item.location : this.hostOf(item);
    this.form.set({ id: item.bookmarkId, type });
  }

  closeForm(): void {
    this.form.set(null);
  }

  submitForm(item: LinkCheckResult): void {
    const value = this.formValue.trim();
    if (this.form().type === 'link') {
      this.replaceLink(item, value);
    } else {
      this.run(item, this.linkChecks.excludeSite(this.userId(), value));
    }
  }

  replaceLink(item: LinkCheckResult, location: string): void {
    this.run(
      item,
      this.linkChecks.replaceLink(this.userId(), item.bookmarkId, location)
    );
  }

  dismiss(item: LinkCheckResult): void {
    this.run(item, this.linkChecks.dismiss(this.userId(), item.bookmarkId));
  }

  undo(item: LinkCheckResult): void {
    this.run(item, this.linkChecks.undo(this.userId(), item.bookmarkId));
  }

  worksForMe(item: LinkCheckResult): void {
    this.run(
      item,
      this.linkChecks.excludeBookmark(this.userId(), item.bookmarkId)
    );
  }

  deleteBookmark(item: LinkCheckResult): void {
    this.dialog
      .open(DeleteResourceDialogComponent, {
        disableClose: true,
        data: { resourceName: item.name, type: 'bookmark', isPublic: true },
      })
      .afterClosed()
      .subscribe((answer) => {
        if (answer === 'DELETE_CONFIRMED') {
          this.run(
            item,
            this.bookmarks.deleteBookmark({
              _id: item.bookmarkId,
              userId: this.userId(),
            } as Bookmark),
            () => this.linkChecks.forgetCachedBookmarks()
          );
        }
      });
  }

  private run(
    item: LinkCheckResult,
    action: Observable<unknown>,
    onSuccess: () => void = () => undefined
  ): void {
    this.pendingId.set(item.bookmarkId);
    this.failure.set(null);
    action.subscribe({
      next: () => {
        this.pendingId.set(null);
        this.closeForm();
        onSuccess();
        this.changed.emit();
      },
      error: (error: HttpErrorResponse) => {
        this.pendingId.set(null);
        this.failure.set({
          id: item.bookmarkId,
          text: this.errorText(error),
        });
      },
    });
  }

  private errorText(error: HttpErrorResponse): string {
    const explained = error?.status === 409 || error?.status === 400;
    const text =
      error?.error?.validationErrors?.[0] ?? error?.error?.message ?? '';
    return explained && text
      ? `${text}.`
      : 'That did not work. Please try again later.';
  }

  private hostOf(item: LinkCheckResult): string {
    try {
      return new URL(item.location).hostname;
    } catch {
      return '';
    }
  }
}
