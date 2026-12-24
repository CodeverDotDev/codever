import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { AdminService } from '../../core/admin/admin.service';
import { LinkChecksService } from '../../core/link-checks.service';
import {
  AdminLinkCheckResult,
  AdminLinkCheckState,
  LINK_CHECK_RESULT_LABELS,
  LinkCheckResultValue,
  isLinkCheckActive,
  linkCheckReason,
} from '../../core/model/link-check';
import { LinkCheckProgressComponent } from '../../shared/link-check-progress/link-check-progress.component';
import { pollWhileActive } from '../../shared/link-check-progress/poll-while-active';
import {
  AdminConfirmDialogComponent,
  AdminConfirmDialogData,
} from '../admin-confirm-dialog/admin-confirm-dialog.component';

export const ADMIN_LINKS_PAGE_SIZE = 25;

/** Checks the links of all public bookmarks and shows what was found. */
@Component({
  selector: 'app-admin-links',
  templateUrl: './admin-links.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, LinkCheckProgressComponent, RouterLink],
})
export class AdminLinksComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly linkChecks = inject(LinkChecksService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly state = signal<AdminLinkCheckState | null>(null);
  readonly active = computed(() => isLinkCheckActive(this.state()?.run));
  readonly busy = signal(false);
  readonly error = signal('');
  readonly results = signal<AdminLinkCheckResult[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pages = computed(() =>
    Math.max(1, Math.ceil(this.total() / ADMIN_LINKS_PAGE_SIZE))
  );

  reportOnly = true;
  result: '' | LinkCheckResultValue = '';

  readonly resultOptions = Object.entries(LINK_CHECK_RESULT_LABELS);
  readonly labels = LINK_CHECK_RESULT_LABELS;
  readonly reason = linkCheckReason;

  ngOnInit(): void {
    this.request(this.adminService.getLatestLinkCheck(), (state) => {
      // the first check shows what would happen before anything changes
      this.reportOnly = !state.hasFinishedRun;
    });
    this.loadResults(1);
    pollWhileActive(this.active, () => this.adminService.getLatestLinkCheck())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((state) => this.show(state));
  }

  start(): void {
    if (this.reportOnly) {
      this.startConfirmed(true);
      return;
    }
    const data: AdminConfirmDialogData = {
      title: 'Check and update links',
      message:
        'Links that redirect to the same address (only https, www or a' +
        ' trailing slash differ) are updated, also in public bookmarks of' +
        ' other users. Every update is in the audit log, and owners can undo' +
        ' it. Other moved links are only suggested to their owners.',
      confirmLabel: 'Check and update',
    };
    this.dialog
      .open(AdminConfirmDialogComponent, { data, autoFocus: false })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) {
          this.startConfirmed(false);
        }
      });
  }

  stop(): void {
    this.request(this.adminService.stopLinkCheck());
  }

  loadResults(page: number): void {
    this.adminService
      .getLinkCheckResults({
        result: this.result || undefined,
        page,
        limit: ADMIN_LINKS_PAGE_SIZE,
      })
      .subscribe({
        next: ({ results, total }) => {
          this.results.set(results);
          this.total.set(total);
          this.page.set(page);
        },
        error: () => this.error.set('The results could not be loaded.'),
      });
  }

  private startConfirmed(reportOnly: boolean): void {
    this.request(this.adminService.startLinkCheck(reportOnly));
  }

  private request(
    request: Observable<AdminLinkCheckState>,
    onSuccess: (state: AdminLinkCheckState) => void = () => undefined
  ): void {
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (state) => {
        this.busy.set(false);
        onSuccess(state);
        this.show(state);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        if (error?.status === 409) {
          // started by another administrator: show that check
          this.request(this.adminService.getLatestLinkCheck(), () =>
            this.error.set('A check is already running.')
          );
        } else {
          this.error.set('The link check could not be reached.');
        }
      },
    });
  }

  private show(state: AdminLinkCheckState): void {
    const before = this.state()?.run;
    this.state.set(state);
    if (isLinkCheckActive(before) && !this.active()) {
      this.linkChecks.forgetCachedBookmarks();
    }
    const { run } = state;
    if (before && (before._id !== run?._id || before.done !== run?.done)) {
      this.loadResults(before._id === run?._id ? this.page() : 1);
    }
  }
}
