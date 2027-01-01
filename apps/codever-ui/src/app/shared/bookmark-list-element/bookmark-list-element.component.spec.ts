import { Clipboard } from '@angular/cdk/clipboard';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { ScrollStrategyOptions } from '@angular/cdk/overlay';
import { waitForAsync, ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { Bookmark } from '../../core/model/bookmark';
import { UserData } from '../../core/model/user-data';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { PersonalModerationService } from '../../core/personal-moderation.service';
import { ModerationDecisionComponent } from '../moderation-decision/moderation-decision.component';
import { ReportDialogComponent } from '../report-dialog/report-dialog.component';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { UserDataService } from '../../core/user-data.service';
import { DeleteNotificationService } from '../../core/notifications/delete-notification.service';
import { FeedStore } from '../../core/user/feed-store.service';
import { MyBookmarksStore } from '../../core/user/my-bookmarks.store';
import { NotifyStoresService } from '../../core/user/notify-stores.service';
import { AddToHistoryService } from '../../core/user/add-to-history.service';
import { UserDataHistoryStore } from '../../core/user/userdata.history.store';
import { UserDataPinnedStore } from '../../core/user/userdata.pinned.store';
import { UserDataReadLaterStore } from '../../core/user/userdata.readlater.store';
import { UserDataStore } from '../../core/user/userdata.store';
import { UserDataWatchedTagsStore } from '../../core/user/userdata.watched-tags.store';
import { LoginDialogHelperService } from '../../core/login-dialog-helper.service';
import { PublicBookmarksStore } from '../../public/bookmarks/store/public-bookmarks-store.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { BookmarkListElementComponent } from './bookmark-list-element.component';
import { describe, expect, it, vi, type Mocked } from 'vitest';
import { DeleteResourceDialogComponent } from '../dialog/delete-bookmark-dialog/delete-resource-dialog.component';
import { PersonalNotesService } from '../../core/personal-notes.service';
import { EditShortcutService } from '../../core/shortcut/edit-shortcut.service';
import { ErrorService } from '../../core/error/error.service';
import { By } from '@angular/platform-browser';
import { EntryCopyableInfoComponent } from '../copyable-fields/entry-copyable-info.component';

describe('BookmarkListElementComponent', () => {
  let fixture: ComponentFixture<BookmarkListElementComponent>;
  let authService: Mocked<
    Pick<AuthenticationService, 'isLoggedIn' | 'isUserInRole'>
  >;
  let dialog: { open: ReturnType<typeof vi.fn>; openDialogs: unknown[] };
  let deleteDialogResult: string | null;
  let personalBookmarksService: {
    deleteBookmark: ReturnType<typeof vi.fn>;
  };
  let identity: BehaviorSubject<{ sub: string }>;
  let notice: ReturnType<typeof vi.fn>;
  let deleteNotificationService: {
    showSuccessNotification: ReturnType<typeof vi.fn>;
    showErrorNotification: ReturnType<typeof vi.fn>;
  };
  let publicBookmarksStore: {
    removeBookmarkFromPublicStore: ReturnType<typeof vi.fn>;
  };
  let feedStore: { removeFromFeedBookmarks: ReturnType<typeof vi.fn> };
  let myBookmarksStore: { removeFromStoresAtDeletion: ReturnType<typeof vi.fn> };
  let userDataStore: Mocked<
    Pick<UserDataStore, 'toggleFavorite$' | 'removeFromStoresAtDeletion'>
  >;
  let bookmark: Bookmark;
  let userData: UserData;

  beforeEach(waitForAsync(() => {
    authService = {
      isLoggedIn: vi.fn<AuthenticationService['isLoggedIn']>(),
      isUserInRole: vi.fn<AuthenticationService['isUserInRole']>(),
    };
    authService.isLoggedIn.mockReturnValue(true);
    authService.isUserInRole.mockReturnValue(false);
    deleteDialogResult = null;
    dialog = {
      openDialogs: [],
      open: vi
        .fn()
        .mockImplementation(() => ({ afterClosed: () => of(deleteDialogResult) })),
    };
    personalBookmarksService = {
      deleteBookmark: vi.fn().mockReturnValue(of(undefined)),
    };
    identity = new BehaviorSubject({ sub: 'owner' });
    notice = vi.fn().mockReturnValue(of({ reason: 'spam', ownerMessage: 'Check the URL' }));
    deleteNotificationService = {
      showSuccessNotification: vi.fn(),
      showErrorNotification: vi.fn(),
    };
    publicBookmarksStore = {
      removeBookmarkFromPublicStore: vi.fn(),
    };
    feedStore = { removeFromFeedBookmarks: vi.fn() };
    myBookmarksStore = { removeFromStoresAtDeletion: vi.fn() };
    userDataStore = {
      toggleFavorite$: vi.fn<UserDataStore['toggleFavorite$']>(),
      removeFromStoresAtDeletion: vi.fn<
        UserDataStore['removeFromStoresAtDeletion']
      >(),
    };
    userDataStore.toggleFavorite$.mockReturnValue(
      of({
        resourceType: 'bookmark',
        resourceId: 'bookmark-1',
        favorite: true,
      })
    );

    TestBed.configureTestingModule({
      imports: [BookmarkListElementComponent],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: dialog },
        { provide: Clipboard, useValue: { copy: () => true } },
        { provide: ScrollStrategyOptions, useValue: { noop: () => ({}) } },
        { provide: AuthenticationService, useValue: authService },
        {
          provide: UserInfoStore,
          useValue: { getUserInfoOidc$: () => identity },
        },
        { provide: UserDataStore, useValue: userDataStore },
        { provide: PersonalModerationService, useValue: { notice } },
        { provide: PersonalBookmarksService, useValue: personalBookmarksService },
        { provide: PersonalNotesService, useValue: {} },
        { provide: DeleteNotificationService, useValue: deleteNotificationService },
        { provide: FeedStore, useValue: feedStore },
        { provide: MyBookmarksStore, useValue: myBookmarksStore },
        { provide: PublicBookmarksStore, useValue: publicBookmarksStore },
        ...[
          AddToHistoryService,
          UserDataHistoryStore,
          UserDataPinnedStore,
          UserDataReadLaterStore,
          UserDataWatchedTagsStore,
          UserDataService,
          NotifyStoresService,
        ].map((provider) => ({ provide: provider, useValue: {} })),
        {
          provide: LoginDialogHelperService,
          useValue: {
            loginDialogConfig: () => ({ data: {} }),
          },
        },
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    bookmark = {
      _id: 'bookmark-1',
      name: 'Bookmark',
      location: 'https://example.com',
      type: 'bookmark',
      tags: [],
      userDisplayName: 'Owner',
      userId: 'owner',
      public: true,
      likeCount: 0,
    };
    userData = {
      userId: 'owner',
      favorites: ['bookmark-1'],
      favoriteNotes: [],
      likes: [],
      watchedTags: [],
      ignoredTags: [],
      pinned: [],
      readLater: [],
    };
    fixture = TestBed.createComponent(BookmarkListElementComponent);
    fixture.componentRef.setInput('bookmark', bookmark);
    fixture.componentRef.setInput('userData$', of(userData));
    fixture.detectChanges();
  });

  it('shows the badge only when the link may be dead', () => {
    expect(fixture.nativeElement.querySelector('.link-may-be-dead')).toBeNull();

    fixture.componentRef.setInput('bookmark', {
      ...bookmark,
      linkMayBeDead: true,
    });
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.link-may-be-dead').textContent
    ).toContain('link may be dead');
  });

  it('shows the active favorite state on a bookmark', () => {
    const button: HTMLButtonElement =
      fixture.nativeElement.querySelector('.favorite-star-toggle');

    expect(button).toBeTruthy();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.classList).toContain('favorite-star-active');
  });

  it('sends a favorite toggle for a signed-in user', () => {
    const button: HTMLButtonElement =
      fixture.nativeElement.querySelector('.favorite-star-toggle');
    button.click();

    expect(userDataStore.toggleFavorite$).toHaveBeenCalledWith(
      'bookmark',
      'bookmark-1'
    );
  });

  it('prompts guests to log in without sending a mutation', () => {
    authService.isLoggedIn.mockReturnValue(false);
    fixture.destroy();
    fixture = TestBed.createComponent(BookmarkListElementComponent);
    fixture.componentRef.setInput('bookmark', bookmark);
    fixture.componentRef.setInput('userData$', of(null));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-entry-review-actions')).toBeNull();

    const button: HTMLButtonElement =
      fixture.nativeElement.querySelector('.favorite-star-toggle');
    button.click();

    expect(dialog.open).toHaveBeenCalled();
    expect(userDataStore.toggleFavorite$).not.toHaveBeenCalled();
  });

  it('requires confirmation before deleting a bookmark', () => {
    const deleteButton: HTMLButtonElement =
      fixture.nativeElement.querySelector('[title="Delete bookmark"]');

    deleteButton.click();

    expect(dialog.open).toHaveBeenCalledWith(
      DeleteResourceDialogComponent,
      expect.any(Object)
    );
    expect(personalBookmarksService.deleteBookmark).not.toHaveBeenCalled();
  });

  it('deletes only after the confirmation dialog is confirmed', () => {
    deleteDialogResult = 'DELETE_CONFIRMED';
    const bookmarkDeleted = vi.fn();
    fixture.componentInstance.bookmarkDeleted.subscribe(bookmarkDeleted);

    const deleteButton: HTMLButtonElement =
      fixture.nativeElement.querySelector('[title="Delete bookmark"]');
    deleteButton.click();

    expect(personalBookmarksService.deleteBookmark).toHaveBeenCalledWith(
      bookmark
    );
    expect(bookmarkDeleted).toHaveBeenCalledWith(bookmark);
    expect(deleteNotificationService.showSuccessNotification).toHaveBeenCalled();
  });

  it('reports a deletion failure without updating local stores', () => {
    personalBookmarksService.deleteBookmark.mockReturnValue(
      throwError(() => new Error('delete failed'))
    );

    fixture.componentInstance.deleteBookmark(bookmark);

    expect(deleteNotificationService.showErrorNotification).toHaveBeenCalledWith(
      'Bookmark "Bookmark" could not be deleted'
    );
    expect(userDataStore.removeFromStoresAtDeletion).not.toHaveBeenCalled();
    expect(publicBookmarksStore.removeBookmarkFromPublicStore).not.toHaveBeenCalled();
  });

  it('navigates home after an owner deletes a bookmark from its details page', () => {
    fixture.componentRef.setInput('isDetailsPage', true);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    fixture.componentInstance.deleteBookmark(bookmark);

    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('requires a decision for someone else’s bookmark and never deletes the owner copy on unpublish', () => {
    authService.isUserInRole.mockReturnValue(true);
    const otherUsersBookmark = { ...bookmark, userId: 'another-owner' };
    fixture.componentRef.setInput('bookmark', otherUsersBookmark);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[title^="Edit bookmark"], [title="Delete bookmark"]')).toBeNull();
    fixture.componentInstance.deleteBookmark(otherUsersBookmark);
    expect(personalBookmarksService.deleteBookmark).not.toHaveBeenCalled();
    const removed = vi.fn();
    fixture.componentInstance.publicEntryRemoved.subscribe(removed);
    deleteDialogResult = 'unpublish';
    fixture.nativeElement.querySelector('[title="Moderate bookmark"]').click();
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(ModerationDecisionComponent,
      expect.objectContaining({ data: { type: 'bookmark', id: bookmark._id } }));
    expect(removed).toHaveBeenCalledWith({ type: 'bookmark', id: bookmark._id, action: 'unpublish' });
    expect(feedStore.removeFromFeedBookmarks).toHaveBeenCalledWith(otherUsersBookmark);
    expect(publicBookmarksStore.removeBookmarkFromPublicStore).toHaveBeenCalledWith(otherUsersBookmark);
    expect(userDataStore.removeFromStoresAtDeletion).not.toHaveBeenCalled();
    expect(myBookmarksStore.removeFromStoresAtDeletion).not.toHaveBeenCalled();
  });

  it('requires resolved identities for management and offers Report to signed-in readers', () => {
    const el = fixture.nativeElement;
    expect(el.querySelector('[title="Report bookmark"]')).toBeNull(); // the owner
    identity.next({ sub: 'another-user' });
    fixture.detectChanges();
    expect(el.querySelector('[title="Delete bookmark"], [title="Moderate bookmark"]')).toBeNull();
    el.querySelector('[title="Report bookmark"]').click();
    expect(dialog.open).toHaveBeenCalledWith(ReportDialogComponent,
      expect.objectContaining({ data: { type: 'bookmark', id: bookmark._id } }));
    authService.isUserInRole.mockReturnValue(true);
    identity.next({ sub: null });
    fixture.detectChanges();
    expect(el.querySelector('app-entry-review-actions, [title="Delete bookmark"]')).toBeNull();
    identity.next({ sub: 'admin' });
    fixture.componentRef.setInput('bookmark', { ...bookmark, userId: undefined });
    fixture.detectChanges();
    expect(el.querySelector('[title="Moderate bookmark"], [title="Delete bookmark"]')).toBeNull();
    expect(el.querySelector('[title="Report bookmark"]')).not.toBeNull();
    fixture.componentRef.setInput('bookmark', { ...bookmark, public: false });
    fixture.detectChanges();
    expect(el.querySelector('app-entry-review-actions, [title="Delete bookmark"]')).toBeNull();
    expect(notice).not.toHaveBeenCalled();
  });

  it('keeps personal actions for admin owners and fetches notices only on private owner details', () => {
    authService.isUserInRole.mockReturnValue(true);
    fixture.componentRef.setInput('isDetailsPage', true);
    fixture.componentRef.setInput('userData$', undefined);
    fixture.detectChanges();
    const el = fixture.nativeElement;
    expect(el.querySelector('[title="Report bookmark"], [title="Moderate bookmark"]')).toBeNull();
    expect(el.querySelector('[title="Edit bookmark (e)"]')).not.toBeNull();
    expect(el.querySelector('[title="Delete bookmark"]')).not.toBeNull();
    fixture.componentRef.setInput('isPublicView', true);
    fixture.componentRef.setInput('bookmark', { ...bookmark, public: false });
    fixture.detectChanges();
    expect(notice).not.toHaveBeenCalled();
    fixture.componentRef.setInput('isPublicView', false);
    fixture.detectChanges();
    expect(el.textContent).toContain('Check the URL');
    expect(el.querySelector('app-entry-review-actions')).toBeNull();
    expect(el.querySelector('[title="Edit bookmark (e)"]')).not.toBeNull();
    deleteDialogResult = 'DELETE_CONFIRMED';
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    el.querySelector('[title="Delete bookmark"]').click();
    expect(personalBookmarksService.deleteBookmark).toHaveBeenCalledOnce();
    identity.next({ sub: 'reader' });
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Check the URL');
  });

  const undoAction = () =>
    fixture.nativeElement.querySelector(
      '.card-footer .undo-last-save-action'
    ) as HTMLButtonElement | null;

  it('offers "Undo last save" in the card footer of the details page', () => {
    fixture.componentRef.setInput('isDetailsPage', true);
    fixture.componentRef.setInput('undoLastSave', { ...bookmark, name: 'Before' });
    fixture.detectChanges();

    expect(undoAction()?.textContent).toContain('Undo last save');
  });

  it('offers no undo without a handed-over bookmark or in lists', () => {
    expect(undoAction()).toBeNull();

    fixture.componentRef.setInput('undoLastSave', { ...bookmark, name: 'Before' });
    fixture.detectChanges();

    expect(undoAction()).toBeNull();
  });

  describe('e shortcut', () => {
    const pressE = () =>
      TestBed.inject(EditShortcutService).handleKeydown(
        new KeyboardEvent('keydown', { key: 'e', cancelable: true })
      );

    const render = (isDetailsPage: boolean, userId: string | null) => {
      fixture.destroy();
      identity.next({ sub: userId });
      fixture = TestBed.createComponent(BookmarkListElementComponent);
      fixture.componentRef.setInput('bookmark', bookmark);
      fixture.componentRef.setInput(
        'userData$',
        of(userId ? { ...userData, userId } : null)
      );
      fixture.componentRef.setInput('isDetailsPage', isDetailsPage);
      fixture.detectChanges();
      return vi
        .spyOn(TestBed.inject(Router), 'navigate')
        .mockResolvedValue(true);
    };

    it('opens the edit form for the owner on the details page', () => {
      const navigate = render(true, 'owner');

      expect(pressE()).toBe(true);
      expect(navigate).toHaveBeenCalledWith(
        ['./my-bookmarks/bookmark-1/edit'],
        { state: { bookmark } }
      );
    });

    it('does not edit another user’s bookmark even as an administrator', () => {
      authService.isUserInRole.mockReturnValue(true);
      const navigate = render(true, 'someone-else');

      expect(pressE()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
      identity.next({ sub: 'owner' });
      expect(pressE()).toBe(true);
    });

    it('does nothing for other users or signed-out visitors', () => {
      const navigate = render(true, 'someone-else');
      expect(pressE()).toBe(false);

      render(true, null);
      expect(pressE()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('does nothing in lists and after leaving the details page', () => {
      const navigate = render(false, 'owner');
      expect(pressE()).toBe(false);

      render(true, 'owner');
      fixture.destroy();
      expect(pressE()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('copyable fields reorder', () => {
    const host = { label: 'Host', value: 'db.example.com' };
    const port = { label: 'Port', value: '5432' };
    let updateOrder: ReturnType<typeof vi.fn>;

    const render = (isDetailsPage: boolean, ownerId = 'owner') => {
      fixture.destroy();
      bookmark = { ...bookmark, userId: ownerId, copyableFields: [host, port] };
      updateOrder = vi.fn().mockReturnValue(of(bookmark));
      Object.assign(personalBookmarksService, {
        updateCopyableFieldsOrder: updateOrder,
      });
      fixture = TestBed.createComponent(BookmarkListElementComponent);
      fixture.componentRef.setInput('bookmark', bookmark);
      fixture.componentRef.setInput('userData$', of(userData));
      fixture.componentRef.setInput('isDetailsPage', isDetailsPage);
      fixture.detectChanges();
    };
    const handles = () =>
      fixture.nativeElement.querySelectorAll('.copyable-drag-handle');
    const labels = () =>
      Array.from(
        fixture.nativeElement.querySelectorAll('.copyable-row dt') as NodeListOf<HTMLElement>
      ).map((dt) => dt.textContent.trim());
    const reorder = (fields) => {
      fixture.debugElement
        .query(By.directive(EntryCopyableInfoComponent))
        .componentInstance.reordered.emit(fields);
      fixture.detectChanges();
    };

    it('lets the owner reorder on the details page and reports the saved order', () => {
      render(true);
      const reordered = vi.fn();
      fixture.componentInstance.copyableFieldsReordered.subscribe(reordered);
      expect(handles().length).toBe(2);

      reorder([port, host]);

      expect(updateOrder).toHaveBeenCalledWith('owner', 'bookmark-1', [port, host]);
      expect(labels()).toEqual(['Port', 'Host']);
      expect(reordered).toHaveBeenCalledWith(bookmark);
    });

    it('restores the previous order and reports a conflict', () => {
      render(true);
      updateOrder.mockReturnValue(throwError(() => ({ status: 409 })));
      const handleError = vi.spyOn(TestBed.inject(ErrorService), 'handleError');
      const reordered = vi.fn();
      fixture.componentInstance.copyableFieldsReordered.subscribe(reordered);

      reorder([port, host]);

      expect(labels()).toEqual(['Host', 'Port']);
      expect(reordered).not.toHaveBeenCalled();
      expect(handleError).toHaveBeenCalledWith({
        title: 'Unable to save field order',
        messages: [expect.stringContaining('changed elsewhere')],
      });
    });

    it('shows no handles in a list or on another user\'s bookmark', () => {
      render(false);
      expect(handles().length).toBe(0);
      render(true, 'someone-else');
      expect(handles().length).toBe(0);
    });
  });

  describe('Edit tooltip', () => {
    const editTitle = (isDetailsPage: boolean) => {
      fixture.destroy();
      fixture = TestBed.createComponent(BookmarkListElementComponent);
      fixture.componentRef.setInput('bookmark', bookmark);
      fixture.componentRef.setInput('userData$', of(userData));
      fixture.componentRef.setInput('isDetailsPage', isDetailsPage);
      fixture.detectChanges();
      const button: HTMLButtonElement | null =
        fixture.nativeElement.querySelector('button[title^="Edit bookmark"]');
      return button?.title;
    };

    it('names the e shortcut on the details page only', () => {
      expect(editTitle(true)).toBe('Edit bookmark (e)');
      expect(editTitle(false)).toBe('Edit bookmark');
    });
  });
});
