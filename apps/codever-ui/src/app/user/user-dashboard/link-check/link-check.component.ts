import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { LinkChecksService } from '../../../core/link-checks.service';
import {
  LinkCheckExclusions,
  LinkCheckGroup,
  LinkCheckState,
  isLinkCheckActive,
} from '../../../core/model/link-check';
import { LinkCheckProgressComponent } from '../../../shared/link-check-progress/link-check-progress.component';
import { pollWhileActive } from '../../../shared/link-check-progress/poll-while-active';
import { LinkCheckGroupComponent } from './link-check-group.component';

/** The host name when somebody pastes a whole link, otherwise the text. */
const hostOfInput = (text: string): string => {
  if (!/^https?:\/\//i.test(text)) {
    return text;
  }
  try {
    return new URL(text).hostname;
  } catch {
    return text;
  }
};

interface GroupInfo {
  group: LinkCheckGroup;
  heading: string;
  explanation: string;
}

/** "Check my public links": start a check, follow it, handle the results. */
@Component({
  selector: 'app-link-check',
  templateUrl: './link-check.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    FormsModule,
    LinkCheckGroupComponent,
    LinkCheckProgressComponent,
    RouterLink,
  ],
})
export class LinkCheckComponent implements OnInit {
  private readonly linkChecks = inject(LinkChecksService);
  private readonly destroyRef = inject(DestroyRef);

  readonly userId = input.required<string>();

  readonly state = signal<LinkCheckState | null>(null);
  readonly active = computed(() => isLinkCheckActive(this.state()?.run));
  readonly allWork = computed(() => {
    const run = this.state()?.run;
    return (
      run?.state === 'finished' &&
      run.total > 0 &&
      run.counts?.works === run.total
    );
  });
  readonly exclusions = signal<LinkCheckExclusions>({
    sites: [],
    bookmarks: [],
  });
  /**
   * Hosts and bookmark ids whose exclusion was just removed. They stay in the
   * list, because without a result nothing else offers to exclude them again.
   */
  readonly removedExclusions = signal<string[]>([]);
  /** Host name or link in the "Exclude a site" field. */
  siteToExclude = '';
  readonly siteError = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  /** Increased to make all groups load again. */
  readonly version = signal(0);

  readonly groups: GroupInfo[] = [
    {
      group: 'dead',
      heading: 'Dead links',
      explanation:
        'Gone in at least 3 checks over 2 weeks or more. These bookmarks show the badge "link may be dead" to everyone.',
    },
    {
      group: 'suspect',
      heading: 'Suspect links',
      explanation:
        'Gone in the latest check. They only count as dead when later checks find the same.',
    },
    {
      group: 'suggestions',
      heading: 'Suggested new links',
      explanation:
        'Look at the new page first: sold domains redirect as well. Nothing changes until you accept.',
    },
    {
      group: 'updated',
      heading: 'Updated links',
      explanation:
        'Links you replaced, and links updated automatically because only https, www or a trailing slash changed.',
    },
    {
      group: 'unclear',
      heading: 'Could not be checked',
      explanation:
        'These may work for you. Open them yourself, and exclude them if they do.',
    },
  ];

  ngOnInit(): void {
    this.load(this.linkChecks.getLatest(this.userId()));
    this.loadExclusions();
    pollWhileActive(this.active, () =>
      this.linkChecks.getLatest(this.userId())
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((state) => this.show(state));
  }

  start(): void {
    this.load(this.linkChecks.start(this.userId()));
  }

  stop(): void {
    this.load(this.linkChecks.stop(this.userId()));
  }

  /** After an action on one result; it can be in another group now. */
  onChanged(): void {
    this.version.update((version) => version + 1);
    this.loadExclusions();
  }

  /** Excludes a typed site, also one that no check has found yet. */
  excludeSite(): void {
    const site = this.siteToExclude.trim();
    if (!site) {
      return;
    }
    this.siteError.set('');
    this.linkChecks.excludeSite(this.userId(), hostOfInput(site)).subscribe({
      next: () => {
        this.siteToExclude = '';
        this.onChanged();
      },
      error: (error: HttpErrorResponse) =>
        this.siteError.set(
          error?.status === 400
            ? `${
                error.error?.validationErrors?.[0] ?? 'This is not a host name'
              }.`
            : 'That did not work. Please try again later.'
        ),
    });
  }

  /** Removes the exclusion of a site, or sets it again. */
  toggleSite(host: string): void {
    this.toggle(
      host,
      this.isRemoved(host)
        ? this.linkChecks.excludeSite(this.userId(), host)
        : this.linkChecks.includeSite(this.userId(), host)
    );
  }

  /** Removes the exclusion of a bookmark, or sets it again. */
  toggleBookmark(bookmarkId: string): void {
    this.toggle(
      bookmarkId,
      this.isRemoved(bookmarkId)
        ? this.linkChecks.excludeBookmark(this.userId(), bookmarkId)
        : this.linkChecks.includeBookmark(this.userId(), bookmarkId)
    );
  }

  isRemoved(key: string): boolean {
    return this.removedExclusions().includes(key);
  }

  private toggle(key: string, request: Observable<unknown>): void {
    this.error.set('');
    request.subscribe({
      next: () => {
        this.version.update((version) => version + 1);
        this.removedExclusions.update((keys) =>
          keys.includes(key)
            ? keys.filter((other) => other !== key)
            : [...keys, key]
        );
      },
      error: () => this.error.set('That did not work. Please try again later.'),
    });
  }

  private loadExclusions(): void {
    this.linkChecks.getExclusions(this.userId()).subscribe({
      next: (exclusions) => {
        this.exclusions.set(exclusions);
        this.removedExclusions.set([]);
      },
      error: () =>
        this.error.set('What you excluded from checks could not be loaded.'),
    });
  }

  private load(request: Observable<LinkCheckState>): void {
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (state) => {
        this.busy.set(false);
        this.show(state);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(
          error?.status === 409
            ? 'A check is running, or the last one started less than 24 hours ago.'
            : 'The link check could not be reached. Please try again later.'
        );
      },
    });
  }

  private show(state: LinkCheckState): void {
    const before = this.state()?.run;
    this.state.set(state);
    const hasEnded = isLinkCheckActive(before) && !this.active();
    if (hasEnded) {
      this.linkChecks.forgetCachedBookmarks();
    }
    if (before && (hasEnded || before.done !== state.run?.done)) {
      this.version.update((version) => version + 1);
    }
  }
}
