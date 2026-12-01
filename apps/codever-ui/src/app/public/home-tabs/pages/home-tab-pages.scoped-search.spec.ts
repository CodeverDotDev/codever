import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_ERRORS_SCHEMA, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, Subject } from 'rxjs';

import { AuthenticationService } from '../../../core/auth/authentication.service';
import { PaginationNotificationService } from '../../../core/pagination-notification.service';
import { SearchNotificationService } from '../../../core/search-notification.service';
import { UserDataHistoryStore } from '../../../core/user/userdata.history.store';
import { UserDataPinnedStore } from '../../../core/user/userdata.pinned.store';
import { UserDataReadLaterStore } from '../../../core/user/userdata.readlater.store';
import { UserDataStore } from '../../../core/user/userdata.store';
import { UserDataWatchedTagsStore } from '../../../core/user/userdata.watched-tags.store';
import { AsyncBookmarkListComponent } from '../../../shared/async-bookmark-list/async-bookmark-list.component';
import { AsyncSearchResultListComponent } from '../../../shared/async-search-result-list/async-search-result-list.component';
import { HistoryPageComponent } from './history-page.component';
import { PinnedPageComponent } from './pinned-page.component';
import { ReadLaterPageComponent } from './read-later-page.component';

interface PageCase {
  name: string;
  component: Type<unknown>;
  listComponent: Type<unknown>;
  label: string;
  prefill: string;
}

const pageCases: PageCase[] = [
  {
    name: 'History',
    component: HistoryPageComponent,
    listComponent: AsyncSearchResultListComponent,
    label: 'Search history',
    prefill: 'in:history ',
  },
  {
    name: 'Pinned',
    component: PinnedPageComponent,
    listComponent: AsyncSearchResultListComponent,
    label: 'Search pinned',
    prefill: 'in:pinned ',
  },
  {
    name: 'Read Later',
    component: ReadLaterPageComponent,
    listComponent: AsyncBookmarkListComponent,
    label: 'Search read later',
    prefill: 'in:read-later ',
  },
];

describe.each(pageCases)('$name page scoped search button', (pageCase) => {
  let prefillSearchBar: ReturnType<typeof vi.fn>;

  const render = (isLoggedIn: boolean) => {
    prefillSearchBar = vi.fn();
    TestBed.configureTestingModule({
      imports: [pageCase.component],
      providers: [
        provideRouter([]),
        {
          provide: AuthenticationService,
          useValue: { isLoggedIn: () => isLoggedIn },
        },
        {
          provide: UserDataStore,
          useValue: { getUserData$: () => of({ userId: 'owner' }) },
        },
        {
          provide: PaginationNotificationService,
          useValue: { pageNavigationClicked$: new Subject() },
        },
        { provide: SearchNotificationService, useValue: { prefillSearchBar } },
        { provide: UserDataHistoryStore, useValue: { getHistory$: () => of([]) } },
        {
          provide: UserDataPinnedStore,
          useValue: { getPinnedResources$: () => of([]) },
        },
        {
          provide: UserDataReadLaterStore,
          useValue: { getReadLater$: () => of([]) },
        },
        { provide: UserDataWatchedTagsStore, useValue: {} },
        { provide: MatDialog, useValue: {} },
      ],
    });
    TestBed.overrideComponent(pageCase.component, {
      remove: { imports: [pageCase.listComponent] },
      add: { schemas: [NO_ERRORS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(pageCase.component);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  const findButton = (element: HTMLElement) =>
    element.querySelector<HTMLButtonElement>(
      '[data-test="scoped-search-button"]'
    );

  beforeEach(() => TestBed.resetTestingModule());

  it('shows the button to signed-in users and prefills the search', () => {
    const button = findButton(render(true));

    expect(button?.textContent?.trim()).toBe(pageCase.label);
    button?.click();
    expect(prefillSearchBar).toHaveBeenCalledWith(pageCase.prefill);
  });

  it('hides the button from anonymous visitors', () => {
    expect(findButton(render(false))).toBeNull();
  });

  it('hides the in-page filter box of the list', () => {
    const list = render(true).querySelector(
      'app-async-bookmark-list, app-async-search-result-list'
    ) as (HTMLElement & { showFilterBox?: boolean }) | null;

    expect(list?.showFilterBox).toBe(false);
  });
});
