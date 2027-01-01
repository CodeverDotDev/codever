import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { ScrollStrategyOptions } from '@angular/cdk/overlay';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { PersonalNotesService } from '../../core/personal-notes.service';
import { PersonalModerationService } from '../../core/personal-moderation.service';
import { ModerationDecisionComponent } from '../moderation-decision/moderation-decision.component';
import { ReportDialogComponent } from '../report-dialog/report-dialog.component';
import { DeleteNotificationService } from '../../core/notifications/delete-notification.service';
import { Note } from '../../core/model/note';
import { SharedNote } from '../../core/model/share-link';
import { UserData } from '../../core/model/user-data';
import { UserInfoStore } from '../../core/user/user-info.store';
import { UserDataPinnedStore } from '../../core/user/userdata.pinned.store';
import { UserDataStore } from '../../core/user/userdata.store';
import { NoteDetailsComponent } from './note-details.component';
import { afterEach, beforeEach, describe, expect, it, vi, type Mocked } from 'vitest';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { EditShortcutService } from '../../core/shortcut/edit-shortcut.service';
import { ErrorService } from '../../core/error/error.service';
import { By } from '@angular/platform-browser';
import { environment } from '../../../environments/environment';
import { EntryCopyableInfoComponent } from '../copyable-fields/entry-copyable-info.component';
import { ReadingLayoutService } from '../../core/layout/reading-layout.service';

describe('NoteDetailsComponent favorites', () => {
  let authService: Mocked<Pick<AuthenticationService, 'isLoggedIn' | 'isUserInRole'>>;
  let notice: ReturnType<typeof vi.fn>;
  let userInfoStore: Mocked<Pick<UserInfoStore, 'getUserId$'>>;
  let dialog: { open: ReturnType<typeof vi.fn>; openDialogs: unknown[] };
  let userDataStore: Mocked<
    Pick<
      UserDataStore,
      | 'toggleFavorite$'
      | 'updateUserDataHistory$'
      | 'getUserData$'
      | 'removeNoteLocally'
    >
  >;
  let personalNotesService: Mocked<
    Pick<PersonalNotesService, 'deleteNoteById'>
  >;
  let deleteNotificationService: Mocked<
    Pick<
      DeleteNotificationService,
      'showSuccessNotification' | 'showErrorNotification'
    >
  >;
  let note: Note;
  let userData: UserData;

  beforeEach(() => {
    authService = {
      isLoggedIn: vi.fn<AuthenticationService['isLoggedIn']>(),
      isUserInRole: vi.fn<AuthenticationService['isUserInRole']>().mockReturnValue(false),
    };
    notice = vi.fn().mockReturnValue(of(null));
    authService.isLoggedIn.mockReturnValue(true);
    userInfoStore = {
      getUserId$: vi.fn<UserInfoStore['getUserId$']>().mockReturnValue(of('owner')),
    };
    dialog = {
      openDialogs: [],
      open: vi.fn().mockReturnValue({ afterClosed: () => of(null) }),
    };
    userDataStore = {
      toggleFavorite$: vi.fn<UserDataStore['toggleFavorite$']>(),
      updateUserDataHistory$: vi.fn<UserDataStore['updateUserDataHistory$']>(),
      getUserData$: vi
        .fn<UserDataStore['getUserData$']>()
        .mockReturnValue(of(userData)),
      removeNoteLocally: vi.fn<UserDataStore['removeNoteLocally']>(),
    };
    userDataStore.toggleFavorite$.mockReturnValue(
      of({
        resourceType: 'note',
        resourceId: 'note-1',
        favorite: true,
      })
    );
    personalNotesService = {
      deleteNoteById: vi
        .fn<PersonalNotesService['deleteNoteById']>()
        .mockReturnValue(of({})),
    };
    deleteNotificationService = {
      showSuccessNotification: vi.fn(),
      showErrorNotification: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [NoteDetailsComponent],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: dialog },
        { provide: ScrollStrategyOptions, useValue: { noop: () => ({}) } },
        { provide: AuthenticationService, useValue: authService },
        { provide: UserDataStore, useValue: userDataStore },
        { provide: PersonalNotesService, useValue: personalNotesService },
        { provide: PersonalModerationService, useValue: { notice } },
        { provide: UserInfoStore, useValue: userInfoStore },
        { provide: UserDataPinnedStore, useValue: {} },
        {
          provide: DeleteNotificationService,
          useValue: deleteNotificationService,
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})) },
        },
      ],
    });

    note = {
      _id: 'note-1',
      type: 'note',
      title: 'Note',
      content: 'Note content',
      color: 'white',
      tags: [],
      userId: 'owner',
      public: true,
    };
    userData = {
      userId: 'owner',
      favorites: [],
      favoriteNotes: ['note-1'],
    };
  });

  it('reads favorite state from the note-specific ID list', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;

    expect(component.isFavorite(userData, note)).toBe(true);
    expect(
      component.isFavorite(
        { ...userData, favoriteNotes: [] },
        note
      )
    ).toBe(false);
  });

  it('sends note favorite mutations for signed-in users', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);

    fixture.componentInstance.toggleFavorite(note);

    expect(userDataStore.toggleFavorite$).toHaveBeenCalledWith(
      'note',
      'note-1'
    );
  });

  it('prompts guests to log in without sending a mutation', () => {
    authService.isLoggedIn.mockReturnValue(false);
    const fixture = TestBed.createComponent(NoteDetailsComponent);

    fixture.componentInstance.toggleFavorite(note);

    expect(dialog.open).toHaveBeenCalled();
    expect(userDataStore.toggleFavorite$).not.toHaveBeenCalled();
  });

  it('keeps shared notes outside owner identity and history behavior', () => {
    authService.isLoggedIn.mockReturnValue(true);
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    const sharedNote: SharedNote = {
      _id: 'note-1',
      type: 'note',
      title: 'Shared note',
      content: 'Shared content',
      contentType: 'markdown',
      tags: [],
    };
    component.isSharedView = true;
    component.note$ = of(sharedNote);

    fixture.detectChanges();

    expect(authService.isLoggedIn).not.toHaveBeenCalled();
    expect(userDataStore.updateUserDataHistory$).not.toHaveBeenCalled();
    expect(component.userId$).toBeDefined();
    expect(component.noteId).toBeUndefined();
    expect(
      fixture.nativeElement.querySelector('.favorite-star-toggle')
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[title="Edit note"]')
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[title="Share via email or on social media"]')
    ).toBeNull();
  });

  it('keeps shared notes read-only for signed-out viewers', () => {
    authService.isLoggedIn.mockReturnValue(false);
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    component.isSharedView = true;
    component.note$ = of({
      _id: 'note-1',
      type: 'note',
      title: 'Shared note',
      content: 'Shared content',
      contentType: 'markdown',
      tags: [],
    });

    fixture.detectChanges();

    expect(authService.isLoggedIn).not.toHaveBeenCalled();
    expect(userDataStore.updateUserDataHistory$).not.toHaveBeenCalled();
    expect(
      fixture.nativeElement.querySelector('.favorite-star-toggle')
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[title="Edit note"]')
    ).toBeNull();
  });

  it('offers only Copy to mine on shared notes and emits the note', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    const sharedNote: SharedNote = {
      _id: 'note-1',
      type: 'note',
      title: 'Shared note',
      content: 'Shared content',
      contentType: 'markdown',
      tags: [],
    };
    const emitted: unknown[] = [];
    component.sharedCopyRequested.subscribe((value) => emitted.push(value));
    component.isSharedView = true;
    component.note$ = of(sharedNote);

    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    const copyButton = element.querySelector<HTMLButtonElement>(
      'button.shared-copy-to-mine'
    );
    expect(copyButton?.textContent).toContain('Copy to mine');
    for (const title of [
      'Edit note',
      'Delete note',
      'Clone note',
      'Share via email or on social media',
      'Save a copy to my notes',
    ]) {
      const matches = element.querySelectorAll(`[title="${title}"]`);
      expect(matches.length).toBe(
        title === 'Save a copy to my notes' ? 1 : 0
      );
    }
    expect(element.querySelector('.favorite-star-toggle')).toBeNull();
    expect(element.querySelectorAll('.card-footer button').length).toBe(1);

    copyButton.click();
    expect(emitted).toEqual([sharedNote]);
  });

  it('shows no shared Copy to mine outside shared views', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    fixture.componentInstance.note$ = of(note);
    fixture.componentInstance.inSearchResults = true;

    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('button.shared-copy-to-mine')
    ).toBeNull();
  });

  it('preserves shared notebook source for copy and original download', async () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    const source = '{"cells":[{"cell_type":"markdown","source":["shared"]}]}';
    const sharedNotebook: SharedNote = {
      _id: 'note-1',
      type: 'note',
      title: 'Shared notebook',
      content: 'shared',
      contentType: 'notebook',
      notebookContent: source,
      tags: [],
    };
    const clipboardWrite = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboardWrite },
    });
    const previousCreateObjectURL = Object.getOwnPropertyDescriptor(
      window.URL,
      'createObjectURL'
    );
    const previousRevokeObjectURL = Object.getOwnPropertyDescriptor(
      window.URL,
      'revokeObjectURL'
    );
    const createObjectURL = vi.fn().mockReturnValue('blob:shared-notebook');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(window.URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(window.URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('Shared notebook.ipynb');
      });

    component.copyNoteMarkdown(sharedNotebook);
    component.downloadNotebook(sharedNotebook);

    expect(clipboardWrite).toHaveBeenCalledWith('shared');
    expect(createObjectURL).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'application/x-ipynb+json',
        size: new Blob([source]).size,
      })
    );
    expect(click).toHaveBeenCalledOnce();
    const notebookBlob = createObjectURL.mock.calls[0][0] as Blob;
    expect(await notebookBlob.text()).toBe(source);

    if (previousCreateObjectURL) {
      Object.defineProperty(window.URL, 'createObjectURL', previousCreateObjectURL);
    } else {
      Reflect.deleteProperty(window.URL, 'createObjectURL');
    }
    if (previousRevokeObjectURL) {
      Object.defineProperty(window.URL, 'revokeObjectURL', previousRevokeObjectURL);
    } else {
      Reflect.deleteProperty(window.URL, 'revokeObjectURL');
    }
  });

  it('shows Delete only for the owner outside shared views', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    component.note$ = of(note);
    component.inSearchResults = true;
    component.partOfList = true;

    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[title="Delete note"]')
    ).not.toBeNull();

    component.partOfList = false;
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[title="Delete note"]')
    ).not.toBeNull();

    component.note$ = of({ ...note, userId: 'other', public: true });
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[title="Delete note"]')
    ).toBeNull();

    component.isSharedView = true;
    component.note$ = of(note);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[title="Delete note"]')
    ).toBeNull();

    component.isSharedView = false;
    authService.isLoggedIn.mockReturnValue(false);
    const anonymousFixture = TestBed.createComponent(NoteDetailsComponent);
    anonymousFixture.componentInstance.note$ = of(note);
    anonymousFixture.componentInstance.inSearchResults = true;
    anonymousFixture.detectChanges();
    expect(
      anonymousFixture.nativeElement.querySelector('[title="Delete note"]')
    ).toBeNull();
    expect(anonymousFixture.nativeElement.querySelector('app-entry-review-actions')).toBeNull();
  });

  it('updates Report, Moderate and owner actions with identity, role and visibility', () => {
    const id = new BehaviorSubject<string>(null);
    userInfoStore.getUserId$.mockReturnValue(id);
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const el = fixture.nativeElement;
    const entries = new BehaviorSubject(note);
    fixture.componentInstance.note$ = entries;
    fixture.detectChanges();
    expect(el.querySelector('app-entry-review-actions, [title="Delete note"]')).toBeNull();
    id.next('reader');
    fixture.detectChanges();
    el.querySelector('[title="Report note"]').click();
    expect(dialog.open).toHaveBeenCalledWith(ReportDialogComponent,
      expect.objectContaining({ data: { type: 'note', id: note._id } }));
    expect(el.querySelector('[title="Moderate note"]')).toBeNull();
    authService.isUserInRole.mockReturnValue(true);
    fixture.detectChanges();
    expect(el.querySelector('[title="Moderate note"]')).not.toBeNull();
    expect(el.querySelector('[title^="Edit note"], [title="Delete note"]')).toBeNull();
    entries.next({ ...note, userId: undefined });
    fixture.detectChanges();
    expect(el.querySelector('[title="Moderate note"]')).toBeNull();
    expect(el.querySelector('[title="Report note"]')).not.toBeNull();
    entries.next({ ...note, public: false });
    fixture.detectChanges();
    expect(el.querySelector('app-entry-review-actions, [title="Delete note"]')).toBeNull();
    expect(notice).not.toHaveBeenCalled();
    id.next('owner');
    fixture.detectChanges();
    expect(el.querySelector('[title="Delete note"]')).not.toBeNull();
    expect(el.querySelector('[title^="Edit note"]')).not.toBeNull();
    expect(el.querySelector('app-entry-review-actions')).toBeNull();
    entries.next(note);
    fixture.detectChanges();
    expect(el.querySelector('[title="Report note"], [title="Moderate note"]')).toBeNull();
    expect(el.querySelector('[title="Delete note"]')).not.toBeNull();
    fixture.componentRef.setInput('isSharedView', true);
    fixture.detectChanges();
    expect(el.querySelector('app-entry-review-actions, [title="Delete note"]')).toBeNull();
  });

  it.each(['unpublish', 'delete', 'unavailable'])('clears a public detail after %s, but not keep or cancel', (action) => {
    authService.isUserInRole.mockReturnValue(true);
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    fixture.componentInstance.note$ = of({ ...note, userId: 'other' });
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[title="Moderate note"]');
    for (const result of [undefined, 'keep', action]) {
      dialog.open.mockReturnValue({ afterClosed: () => of(result) });
      button.click();
      fixture.detectChanges();
      expect(dialog.open).toHaveBeenCalledWith(ModerationDecisionComponent,
        expect.objectContaining({ data: { type: 'note', id: note._id } }));
      expect(!!fixture.nativeElement.querySelector('app-note-content')).toBe(result !== action);
    }
    expect(fixture.nativeElement.textContent).toContain('no longer public');
    expect(userDataStore.removeNoteLocally).not.toHaveBeenCalled();
  });

  it('limits the full notice to the private owner detail and distinguishes errors from no notice', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const entries = new BehaviorSubject({ ...note, public: false });
    fixture.componentInstance.note$ = entries;
    fixture.componentRef.setInput('isPublicView', true);
    fixture.detectChanges();
    expect(notice).not.toHaveBeenCalled();
    fixture.componentRef.setInput('isPublicView', false);
    notice.mockReturnValueOnce(of({ reason: 'off_topic', ownerMessage: 'Try a separate share link' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Try a separate share link');
    expect(notice).toHaveBeenCalledWith('owner', { type: 'note', id: note._id });
    notice.mockReturnValueOnce(throwError(() => new Error()));
    entries.next({ ...note, _id: 'second', public: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Could not load moderation');
    expect(fixture.nativeElement.textContent).not.toContain('Try a separate share link');
    entries.next({ ...note, _id: 'third', public: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Could not load moderation');
    expect(fixture.nativeElement.querySelector('app-moderation-notice')).toBeNull();
  });

  describe('copy link to note', () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      'clipboard'
    );
    const writeText = vi.fn();

    const setClipboard = (value: unknown) =>
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value,
      });

    const render = (
      overrides: Partial<Note> = {},
      inputs: Partial<NoteDetailsComponent> = {
        partOfList: true,
        inSearchResults: true,
      }
    ) => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      Object.assign(fixture.componentInstance, inputs);
      fixture.componentInstance.note$ = of({ ...note, ...overrides });
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;
      return {
        fixture,
        button: element.querySelector<HTMLButtonElement>(
          'h5.card-title button[data-test="copy-note-link"]'
        ),
        status: () =>
          element.querySelector('.copy-note-link-status').textContent,
        titleHref: () =>
          element.querySelector('h5.card-title a').getAttribute('href'),
      };
    };

    beforeEach(() => {
      vi.useFakeTimers();
      writeText.mockReset().mockResolvedValue(undefined);
      setClipboard({ writeText });
    });

    afterEach(() => {
      vi.useRealTimers();
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    });

    it.each([
      ['own public note', true, { public: true }, '/my-notes'],
      ['own private note', true, { public: false }, '/my-notes'],
      ["another user's note", true, { userId: 'other' }, '/notes'],
      ['public note as a guest', false, {}, '/notes'],
    ])('copies the page the title links to: %s', (_, loggedIn, overrides, base) => {
      authService.isLoggedIn.mockReturnValue(loggedIn);
      const { button, titleHref } = render(overrides);

      button.click();

      expect(titleHref()).toBe(`${base}/note-1/details`);
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        `${environment.HOST}${base}/note-1/details`
      );
    });

    it('shows "Copied" for a moment', async () => {
      const { fixture, button, status } = render();
      expect(status()).toBe('');

      button.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(status()).toBe('Copied');

      await vi.advanceTimersByTimeAsync(1300);
      fixture.detectChanges();
      expect(status()).toBe('');
    });

    it.each([
      ['rejects', { writeText: () => Promise.reject(new Error('denied')) }],
      ['is missing', undefined],
    ])('reports an error when the clipboard %s', async (_, clipboard) => {
      setClipboard(clipboard);
      const { fixture, button, status } = render();

      button.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(
        deleteNotificationService.showErrorNotification
      ).toHaveBeenCalledWith('Link could not be copied');
      expect(status()).toBe('');
    });

    it.each([
      ['lists', {}, { partOfList: true }],
      ['the details page', {}, {}],
      ['notebook notes', { contentType: 'notebook' as const }, { partOfList: true }],
    ])('is a labelled button on %s', (_, overrides, inputs) => {
      const { button } = render(overrides, inputs);

      expect(button.type).toBe('button');
      expect(button.getAttribute('aria-label')).toBe('Copy link to note');
      expect(button.querySelector('i.fa-copy')).not.toBeNull();
    });

    it('is not offered on shared-link pages', () => {
      expect(render({}, { isSharedView: true }).button).toBeNull();
    });
  });

  it('requires confirmation before deleting a note', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    component.userId$ = of('owner');
    dialog.open.mockReturnValue({
      afterClosed: () => of('DELETE_CANCELED'),
    });

    component.openDeleteDialog(note);

    expect(dialog.open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        disableClose: true,
        data: {
          resourceName: note.title,
          type: 'note',
          isPublic: note.public,
        },
      })
    );
    expect(personalNotesService.deleteNoteById).not.toHaveBeenCalled();
  });

  it('deletes a confirmed list note and emits it after local cleanup', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    component.userId$ = of('owner');
    component.partOfList = true;
    const deleted = vi.fn();
    component.noteDeleted.subscribe(deleted);

    component.deleteNote(note);

    expect(personalNotesService.deleteNoteById).toHaveBeenCalledWith(
      'owner',
      'note-1'
    );
    expect(userDataStore.removeNoteLocally).toHaveBeenCalledWith(note);
    expect(deleted).toHaveBeenCalledWith(note);
    expect(
      deleteNotificationService.showSuccessNotification
    ).toHaveBeenCalledWith('Note - "Note" was deleted');
  });

  it('navigates home after deleting a details-page note', () => {
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    component.userId$ = of('owner');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    component.deleteNote(note);

    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('keeps a note in place and shows an error when deletion fails', () => {
    personalNotesService.deleteNoteById.mockReturnValue(
      throwError(() => new Error('failed'))
    );
    const fixture = TestBed.createComponent(NoteDetailsComponent);
    const component = fixture.componentInstance;
    component.userId$ = of('owner');
    component.partOfList = true;
    const deleted = vi.fn();
    component.noteDeleted.subscribe(deleted);

    component.deleteNote(note);

    expect(userDataStore.removeNoteLocally).not.toHaveBeenCalled();
    expect(deleted).not.toHaveBeenCalled();
    expect(
      deleteNotificationService.showErrorNotification
    ).toHaveBeenCalledWith('Note could not be deleted. Please try again later!');
  });

  describe('undo last save', () => {
    const beforeSave = { _id: 'note-1', title: 'Note', content: 'Important paragraph' };
    const undoAction = (fixture: { nativeElement: HTMLElement }) =>
      fixture.nativeElement.querySelector(
        '.undo-last-save-action'
      ) as HTMLButtonElement | null;

    beforeEach(() => {
      Object.assign(personalNotesService, {
        getPersonalNoteById: vi.fn().mockReturnValue(of(note)),
        updateNote: vi.fn((entry: Note) => of(entry)),
      });
      Object.assign(userDataStore, {
        getUserData$: vi.fn().mockReturnValue(of(userData)),
        updateUserDataHistory$: vi.fn().mockReturnValue(of(userData)),
      });
      TestBed.overrideProvider(ActivatedRoute, {
        useValue: { paramMap: of(convertToParamMap({ id: 'note-1' })) },
      });
      TestBed.overrideProvider(PersonalBookmarksService, { useValue: {} });
      window.history.replaceState({ undoLastSave: beforeSave }, '');
    });
    afterEach(() => window.history.replaceState({}, ''));

    it('offers the undo handed over by the editor and shows the result', () => {
      dialog.open.mockReturnValue({ afterClosed: () => of('CONFIRM') });
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.detectChanges();

      undoAction(fixture)?.click();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('Important paragraph');
      expect(undoAction(fixture)).toBeNull();
    });

    it('offers no undo in a list', () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.componentInstance.partOfList = true;
      fixture.detectChanges();

      expect(undoAction(fixture)).toBeNull();
    });
  });

  describe('a note that cannot be loaded', () => {
    let getPersonalNoteById: ReturnType<typeof vi.fn>;
    const failWith = (status: number) =>
      getPersonalNoteById.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status }))
      );
    const show = () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.detectChanges();
      return fixture;
    };

    beforeEach(() => {
      getPersonalNoteById = vi.fn().mockReturnValue(of(note));
      Object.assign(personalNotesService, { getPersonalNoteById });
      Object.assign(userDataStore, {
        getUserData$: vi.fn().mockReturnValue(of(userData)),
        updateUserDataHistory$: vi.fn().mockReturnValue(of(userData)),
      });
      TestBed.overrideProvider(ActivatedRoute, {
        useValue: { paramMap: of(convertToParamMap({ id: 'note-1' })) },
      });
      TestBed.overrideProvider(PersonalBookmarksService, { useValue: {} });
      window.history.replaceState({ note }, '');
    });
    afterEach(() => window.history.replaceState({}, ''));

    it('says that it does not exist and drops the stale copy', () => {
      failWith(404);
      const element: HTMLElement = show().nativeElement;
      expect(element.querySelector('.note-container')).toBeNull();
      expect(element.querySelector('[role=alert]').textContent).toContain(
        'Note not found'
      );
      expect(userDataStore.updateUserDataHistory$).not.toHaveBeenCalled();
    });

    it('keeps the copy it has when loading fails, and can retry', () => {
      failWith(503);
      const fixture = show();
      const element: HTMLElement = fixture.nativeElement;
      expect(element.querySelector('.note-container')).not.toBeNull();
      expect(element.querySelector('[role=alert]').textContent).toContain(
        'The note could not be loaded'
      );

      getPersonalNoteById.mockReturnValue(of(note));
      element.querySelector<HTMLElement>('[role=alert] button').click();
      fixture.detectChanges();
      expect(element.querySelector('[role=alert]')).toBeNull();
      expect(element.querySelector('.note-container')).not.toBeNull();
    });
  });

  describe('switching to another note on the same route', () => {
    let second: Note;
    let paramMap$: BehaviorSubject<ParamMap>;

    beforeEach(() => {
      second = { ...note, _id: 'note-2', title: 'Second', content: 'Second content' };
      paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'note-1' }));
      Object.assign(personalNotesService, {
        getPersonalNoteById: vi.fn((_userId: string, id: string) =>
          of(id === 'note-2' ? second : note)
        ),
      });
      Object.assign(userDataStore, {
        getUserData$: vi.fn().mockReturnValue(of(userData)),
        updateUserDataHistory$: vi.fn().mockReturnValue(of(userData)),
      });
      TestBed.overrideProvider(ActivatedRoute, {
        useValue: { paramMap: paramMap$ },
      });
      TestBed.overrideProvider(PersonalBookmarksService, { useValue: {} });
    });
    afterEach(() => window.history.replaceState({}, ''));

    it('loads and shows the new note when only the id changes', () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Note content');

      paramMap$.next(convertToParamMap({ id: 'note-2' }));
      fixture.detectChanges();

      expect(
        (personalNotesService as unknown as { getPersonalNoteById: ReturnType<typeof vi.fn> })
          .getPersonalNoteById
      ).toHaveBeenLastCalledWith('owner', 'note-2');
      expect(fixture.nativeElement.textContent).toContain('Second content');
      expect(fixture.nativeElement.textContent).not.toContain('Note content');
    });

    it('opens the next note in normal mode at the previous zoom', async () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.detectChanges();
      const component = fixture.componentInstance;
      const layout = TestBed.inject(ReadingLayoutService);
      component.toggleWide(fixture.nativeElement.querySelector('.card'));
      component.contentFontSize = 150;
      expect(layout.wide()).toBe(true);

      paramMap$.next(convertToParamMap({ id: 'note-2' }));
      fixture.detectChanges();

      expect(component.isWide).toBe(false);
      expect(layout.wide()).toBe(false);
      expect(component.contentFontSize).toBe(100);
      expect(component.codeFontSize).toBe(100);
    });

    it('does not show a router-state note that belongs to the previous id', () => {
      window.history.replaceState({ note }, '');
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Note content');
      Object.assign(personalNotesService, {
        getPersonalNoteById: vi.fn().mockReturnValue(of()),
      });

      paramMap$.next(convertToParamMap({ id: 'note-2' }));
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).not.toContain('Note content');
    });
  });

  describe('table of contents', () => {
    let paramMap$: BehaviorSubject<ParamMap>;
    let arrivals: Record<string, Subject<Note>>;
    const withHeadings = (id: string, headings: string[]): Note => ({
      ...note,
      _id: id,
      content: headings.map((h) => `## ${h}\n\ntext`).join('\n\n'),
    });
    const tocLinks = (fixture: { nativeElement: HTMLElement }) =>
      Array.from(
        fixture.nativeElement.querySelectorAll<HTMLAnchorElement>('.toc-link')
      ).map((link) => link.textContent.trim());
    const settle = async (fixture: {
      detectChanges(): void;
      whenStable(): Promise<unknown>;
    }) => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    beforeEach(() => {
      paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'note-1' }));
      arrivals = { 'note-1': new Subject<Note>(), 'note-2': new Subject<Note>() };
      Object.assign(personalNotesService, {
        getPersonalNoteById: vi.fn((_userId: string, id: string) => arrivals[id]),
      });
      Object.assign(userDataStore, {
        getUserData$: vi.fn().mockReturnValue(of(userData)),
        updateUserDataHistory$: vi.fn().mockReturnValue(of(userData)),
      });
      TestBed.overrideProvider(ActivatedRoute, {
        useValue: { paramMap: paramMap$ },
      });
      TestBed.overrideProvider(PersonalBookmarksService, { useValue: {} });
    });

    it('shows the headings of a note that arrives after a slow load', async () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      await settle(fixture);
      expect(tocLinks(fixture)).toEqual([]);

      // Longer than the fixed delay the headings used to be read after.
      await new Promise((resolve) => setTimeout(resolve, 200));
      arrivals['note-1'].next(withHeadings('note-1', ['Goal', 'Tiers']));
      await settle(fixture);

      expect(tocLinks(fixture)).toEqual(['Goal', 'Tiers']);
      expect(fixture.nativeElement.querySelector('#goal')).not.toBeNull();
    });

    it('replaces the headings when switching to another note', async () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      await settle(fixture);
      arrivals['note-1'].next(withHeadings('note-1', ['Goal']));
      await settle(fixture);
      expect(tocLinks(fixture)).toEqual(['Goal']);

      paramMap$.next(convertToParamMap({ id: 'note-2' }));
      await settle(fixture);
      expect(tocLinks(fixture)).toEqual([]);

      arrivals['note-2'].next(withHeadings('note-2', ['Billing', 'Rollout']));
      await settle(fixture);
      expect(tocLinks(fixture)).toEqual(['Billing', 'Rollout']);
    });
  });

  describe('e shortcut', () => {
    const pressE = () =>
      TestBed.inject(EditShortcutService).handleKeydown(
        new KeyboardEvent('keydown', { key: 'e', cancelable: true })
      );

    const render = (inputs: Record<string, unknown> = {}) => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.componentRef.setInput('note$', of(note));
      Object.entries(inputs).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value)
      );
      fixture.detectChanges();
      const navigate = vi
        .spyOn(TestBed.inject(Router), 'navigate')
        .mockResolvedValue(true);
      return { fixture, navigate };
    };

    it('opens the edit form of the owner\'s note on its details page', () => {
      const { navigate } = render();

      expect(pressE()).toBe(true);
      expect(navigate).toHaveBeenCalledWith(['/my-notes/note-1/edit'], {
        state: { note },
      });
    });

    it('does nothing on another user\'s note or when signed out', () => {
      authService.isUserInRole.mockReturnValue(true);
      userInfoStore.getUserId$.mockReturnValue(of('someone-else'));
      const first = render();
      expect(pressE()).toBe(false);
      first.fixture.destroy();

      authService.isLoggedIn.mockReturnValue(false);
      const second = render();
      expect(pressE()).toBe(false);
      expect(second.navigate).not.toHaveBeenCalled();
    });

    it.each([
      ['a list', { partOfList: true }],
      ['search results', { inSearchResults: true }],
      ['a shared-link view', { isSharedView: true }],
    ])('does nothing in %s', (_label, inputs) => {
      const { navigate } = render(inputs);

      expect(pressE()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('stops responding once the details page is left', () => {
      const { fixture, navigate } = render();
      fixture.destroy();

      expect(pressE()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('copyable fields reorder', () => {
    const host = { label: 'Host', value: 'db.example.com' };
    const port = { label: 'Port', value: '5432' };
    let updateOrder: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      note = { ...note, copyableFields: [host, port] };
      updateOrder = vi.fn().mockReturnValue(of(note));
      Object.assign(personalNotesService, {
        updateCopyableFieldsOrder: updateOrder,
      });
    });

    const render = (inputs: Record<string, unknown> = {}) => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.componentRef.setInput('note$', of(note));
      Object.entries(inputs).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value)
      );
      fixture.detectChanges();
      return fixture;
    };
    const fieldsDisplay = (fixture): EntryCopyableInfoComponent =>
      fixture.debugElement.query(By.directive(EntryCopyableInfoComponent))
        .componentInstance;
    const handles = (fixture) =>
      fixture.nativeElement.querySelectorAll('.copyable-drag-handle');
    const labels = (fixture) =>
      Array.from(
        fixture.nativeElement.querySelectorAll('.copyable-row dt') as NodeListOf<HTMLElement>
      ).map((dt) => dt.textContent.trim());

    it('lets the owner reorder on the details page and saves only the order', () => {
      const fixture = render();
      fixture.componentInstance.undoLastSave = note;
      expect(handles(fixture).length).toBe(2);

      fieldsDisplay(fixture).reordered.emit([port, host]);
      fixture.detectChanges();

      expect(updateOrder).toHaveBeenCalledWith('owner', 'note-1', [port, host]);
      expect(labels(fixture)).toEqual(['Port', 'Host']);
      expect(fixture.componentInstance.undoLastSave).toBeNull();
    });

    it('restores the previous order and reports a conflict', () => {
      updateOrder.mockReturnValue(throwError(() => ({ status: 409 })));
      TestBed.overrideProvider(PersonalBookmarksService, { useValue: {} });
      const handleError = vi.spyOn(TestBed.inject(ErrorService), 'handleError');
      const fixture = render();
      fixture.componentInstance.undoLastSave = note;

      fieldsDisplay(fixture).reordered.emit([port, host]);
      fixture.detectChanges();

      expect(labels(fixture)).toEqual(['Host', 'Port']);
      expect(fixture.componentInstance.undoLastSave).toBe(note);
      expect(handleError).toHaveBeenCalledWith({
        title: 'Unable to save field order',
        messages: [expect.stringContaining('changed elsewhere')],
      });
    });

    it('shows no handles to other users', () => {
      userInfoStore.getUserId$.mockReturnValue(of('someone-else'));
      expect(handles(render()).length).toBe(0);
    });

    it.each([
      ['a list', { partOfList: true }],
      ['search results', { inSearchResults: true }],
      ['a shared-link view', { isSharedView: true }],
    ])('shows no handles in %s', (_label, inputs) => {
      expect(handles(render(inputs)).length).toBe(0);
    });
  });

  describe('Edit tooltip', () => {
    const editTitle = (inputs: Record<string, unknown> = {}) => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.componentRef.setInput('note$', of(note));
      Object.entries(inputs).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value)
      );
      fixture.detectChanges();
      const button: HTMLButtonElement | null = fixture.nativeElement.querySelector(
        'button[title^="Edit note"]'
      );
      return button?.title;
    };

    it('names the e shortcut on the details page only', () => {
      expect(editTitle()).toBe('Edit note (e)');
      expect(editTitle({ partOfList: true })).toBe('Edit note');
    });
  });

  describe('file downloads', () => {
    let saved: { name: string; blob: Blob }[];
    let restoreUrl: () => void;

    beforeEach(() => {
      saved = [];
      const previous = Object.getOwnPropertyDescriptors(window.URL);
      let lastBlob: Blob;
      Object.defineProperty(window.URL, 'createObjectURL', {
        configurable: true,
        value: vi.fn((blob: Blob) => {
          lastBlob = blob;
          return 'blob:download';
        }),
      });
      Object.defineProperty(window.URL, 'revokeObjectURL', {
        configurable: true,
        value: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
        function (this: HTMLAnchorElement) {
          saved.push({ name: this.download, blob: lastBlob });
        }
      );
      restoreUrl = () => {
        for (const key of ['createObjectURL', 'revokeObjectURL']) {
          if (previous[key]) {
            Object.defineProperty(window.URL, key, previous[key]);
          } else {
            Reflect.deleteProperty(window.URL, key);
          }
        }
      };
    });

    afterEach(() => {
      restoreUrl();
      vi.mocked(HTMLAnchorElement.prototype.click).mockRestore();
    });

    const markdownNote = (extra: Partial<Note> = {}): Note => ({
      ...note,
      contentType: 'markdown',
      content: '---\ntitle: Readme\n---\n# Readme',
      ...extra,
    });

    const downloadButton = (shown: Note, inputs: Record<string, unknown> = {}) => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.componentRef.setInput('note$', of(shown));
      Object.entries(inputs).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value)
      );
      fixture.detectChanges();
      return fixture.nativeElement.querySelector(
        '[data-test=download-markdown]'
      ) as HTMLElement | null;
    };

    it('downloads the full content named after the source file', async () => {
      const shown = markdownNote({ sourceFileName: 'README.md' });

      downloadButton(shown)?.click();

      expect(saved).toHaveLength(1);
      expect(saved[0].name).toBe('README.md');
      expect(saved[0].blob.type).toBe('text/markdown;charset=utf-8');
      expect(await saved[0].blob.text()).toBe(shown.content);
    });

    it('falls back to the title with a .md extension', () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);

      fixture.componentInstance.downloadMarkdown(
        markdownNote({ title: 'My Doc: draft', sourceFileName: undefined })
      );

      expect(saved[0].name).toBe('My Doc- draft.md');
    });

    it('adds the extension to a source file name without one', () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);

      fixture.componentInstance.downloadMarkdown(
        markdownNote({ sourceFileName: 'notes' })
      );
      fixture.componentInstance.downloadMarkdown(
        markdownNote({ sourceFileName: 'guide.markdown' })
      );

      expect(saved.map((file) => file.name)).toEqual([
        'notes.md',
        'guide.markdown',
      ]);
    });

    it('is offered to other viewers but not for notebooks or in lists', () => {
      expect(
        downloadButton(markdownNote({ userId: 'other', public: true }))
      ).not.toBeNull();
      expect(downloadButton(markdownNote(), { partOfList: true })).toBeNull();
      expect(
        downloadButton(
          markdownNote({
            contentType: 'notebook',
            notebookContent: '{"cells":[]}',
          })
        )
      ).toBeNull();
    });

    it('names a notebook download after its source file name', () => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      const notebook = markdownNote({
        contentType: 'notebook',
        notebookContent: '{"cells":[]}',
      });

      fixture.componentInstance.downloadNotebook({
        ...notebook,
        sourceFileName: 'analysis.ipynb',
      });
      fixture.componentInstance.downloadNotebook(notebook);

      expect(saved.map((file) => file.name)).toEqual([
        'analysis.ipynb',
        `${note.title}.ipynb`,
      ]);
      expect(saved[0].blob.type).toBe('application/x-ipynb+json');
    });
  });

  describe('reading modes', () => {
    let cardWidth: number;
    let activeFullscreen: Element | null;
    const docProps = ['fullscreenEnabled', 'fullscreenElement'] as const;

    const render = async (inputs: Record<string, unknown> = {}) => {
      const fixture = TestBed.createComponent(NoteDetailsComponent);
      fixture.componentRef.setInput('note$', of(note));
      Object.entries(inputs).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value)
      );
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const card = fixture.nativeElement.querySelector('.card') as HTMLElement;
      Object.defineProperty(card, 'clientWidth', { get: () => cardWidth });
      (card as unknown as { requestFullscreen: () => Promise<void> }).requestFullscreen =
        () => {
          activeFullscreen = card;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        };
      return fixture;
    };
    const settle = async (fixture: {
      detectChanges(): void;
      whenStable(): Promise<unknown>;
    }) => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const button = (fixture: { nativeElement: HTMLElement }, test: string) =>
      fixture.nativeElement.querySelector(
        `[data-test="${test}"]`
      ) as HTMLButtonElement;
    const exitFullscreen = () => {
      activeFullscreen = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    };

    beforeEach(() => {
      cardWidth = 1000;
      activeFullscreen = null;
      Object.defineProperty(document, 'fullscreenEnabled', {
        configurable: true,
        get: () => true,
      });
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => activeFullscreen,
      });
      Object.defineProperty(document, 'exitFullscreen', {
        configurable: true,
        value: () => {
          exitFullscreen();
          return Promise.resolve();
        },
      });
    });
    afterEach(() => {
      docProps.forEach((prop) => delete (document as unknown as Record<string, unknown>)[prop]);
      delete (document as unknown as Record<string, unknown>)['exitFullscreen'];
      TestBed.inject(ReadingLayoutService).setWide(false);
    });

    it('groups zoom and view toggles below the title', async () => {
      const fixture = await render();
      const bar = fixture.nativeElement.querySelector('.zoom-bar') as HTMLElement;

      expect(bar.querySelector('.zoom-divider')?.getAttribute('aria-hidden')).toBe('true');
      expect(bar.querySelector('[data-test="wide-toggle"]')).not.toBeNull();
      expect(bar.querySelector('[data-test="fullscreen-toggle"]')).not.toBeNull();
      expect(
        fixture.nativeElement.querySelector('.header-wrapper .fa-expand')
      ).toBeNull();
    });

    it('offers no wide toggle in lists or search results', async () => {
      expect(button(await render({ partOfList: true }), 'wide-toggle')).toBeNull();
      expect(button(await render({ inSearchResults: true }), 'wide-toggle')).toBeNull();
      expect(
        button(await render({ partOfList: true }), 'fullscreen-toggle')
      ).not.toBeNull();
    });

    it('offers wide mode on shared-link notes', async () => {
      expect(button(await render({ isSharedView: true }), 'wide-toggle')).not.toBeNull();
    });

    it('widens the layout and fits the zoom to the new width', async () => {
      const fixture = await render();
      const layout = TestBed.inject(ReadingLayoutService);

      button(fixture, 'wide-toggle').click();
      cardWidth = 1480;
      await settle(fixture);

      expect(layout.wide()).toBe(true);
      expect(fixture.componentInstance.contentFontSize).toBe(150);
      // code gets half of the 50% boost, rounded down to 10%
      expect(fixture.componentInstance.codeFontSize).toBe(120);
      const content = fixture.nativeElement.querySelector(
        '.note-zoomable-content'
      ) as HTMLElement;
      expect(content.style.getPropertyValue('--code-scale')).toBe('0.8');
      expect(content.getAttribute('data-content-font-size')).toBe('120');
      expect(button(fixture, 'wide-toggle').getAttribute('aria-pressed')).toBe('true');
      expect(fixture.nativeElement.querySelector('.note-reading-cap')).not.toBeNull();
    });

    it('restores the exact previous zoom when wide mode ends', async () => {
      const fixture = await render();
      const component = fixture.componentInstance;
      component.zoomIn();
      button(fixture, 'wide-toggle').click();
      cardWidth = 1500;
      await settle(fixture);
      expect([component.contentFontSize, component.codeFontSize]).toEqual([150, 130]);
      component.zoomIn();
      component.zoomIn();
      expect([component.contentFontSize, component.codeFontSize]).toEqual([170, 150]);

      button(fixture, 'wide-toggle').click();
      await settle(fixture);

      expect(component.contentFontSize).toBe(110);
      expect(component.codeFontSize).toBe(110);
      expect(TestBed.inject(ReadingLayoutService).wide()).toBe(false);
      expect(fixture.nativeElement.querySelector('.note-reading-cap')).toBeNull();
    });

    it('raises the zoom with the fullscreen width, capped at 200%', async () => {
      const fixture = await render();
      const component = fixture.componentInstance;
      const card = fixture.nativeElement.querySelector('.card') as HTMLElement;
      (card as unknown as { requestFullscreen: () => Promise<void> }).requestFullscreen =
        () => {
          activeFullscreen = card;
          cardWidth = 3500;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        };

      button(fixture, 'fullscreen-toggle').click();
      await settle(fixture);
      expect(component.contentFontSize).toBe(200);
      expect(component.codeFontSize).toBe(150);
      expect(button(fixture, 'wide-toggle').disabled).toBe(true);

      // Esc: the browser ends fullscreen without the toggle
      exitFullscreen();
      await settle(fixture);
      expect(component.isFullScreen).toBe(false);
      expect(component.contentFontSize).toBe(100);
      expect(component.codeFontSize).toBe(100);
    });

    it('returns from fullscreen to wide mode, then to the original zoom', async () => {
      const fixture = await render();
      const component = fixture.componentInstance;
      const card = fixture.nativeElement.querySelector('.card') as HTMLElement;
      (card as unknown as { requestFullscreen: () => Promise<void> }).requestFullscreen =
        () => {
          activeFullscreen = card;
          cardWidth = 1920;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        };

      button(fixture, 'wide-toggle').click();
      cardWidth = 1500;
      await settle(fixture);
      expect([component.contentFontSize, component.codeFontSize]).toEqual([150, 120]);

      button(fixture, 'fullscreen-toggle').click();
      await settle(fixture);
      // text 150 -> 190; code gets half of the 40% boost: 120 -> 140
      expect([component.contentFontSize, component.codeFontSize]).toEqual([190, 140]);

      exitFullscreen();
      await settle(fixture);
      expect(component.isWide).toBe(true);
      expect([component.contentFontSize, component.codeFontSize]).toEqual([150, 120]);

      button(fixture, 'wide-toggle').click();
      await settle(fixture);
      expect([component.contentFontSize, component.codeFontSize]).toEqual([100, 100]);
    });

    describe('keyboard', () => {
      const press = (
        key: string,
        init: KeyboardEventInit = {},
        target: EventTarget = window
      ) => {
        const event = new KeyboardEvent('keydown', {
          key,
          bubbles: true,
          cancelable: true,
          ...init,
        });
        target.dispatchEvent(event);
        return event;
      };

      it('toggles wide mode with w and restores the zoom', async () => {
        const fixture = await render();
        const component = fixture.componentInstance;

        const event = press('w');
        cardWidth = 1500;
        await settle(fixture);
        expect(event.defaultPrevented).toBe(true);
        expect(component.isWide).toBe(true);
        expect(component.contentFontSize).toBe(150);

        press('w');
        await settle(fixture);
        expect(component.isWide).toBe(false);
        expect(component.contentFontSize).toBe(100);
      });

      it('leaves wide mode with Esc', async () => {
        const fixture = await render();
        const component = fixture.componentInstance;
        press('w');
        await settle(fixture);

        press('Escape');
        await settle(fixture);

        expect(component.isWide).toBe(false);
        expect(TestBed.inject(ReadingLayoutService).wide()).toBe(false);
      });

      it('ignores Esc when wide mode is off or the key was handled', async () => {
        const fixture = await render();
        const component = fixture.componentInstance;
        expect(press('Escape').defaultPrevented).toBe(false);

        press('w');
        await settle(fixture);
        const handled = new KeyboardEvent('keydown', {
          key: 'Escape',
          cancelable: true,
        });
        handled.preventDefault();
        window.dispatchEvent(handled);

        expect(component.isWide).toBe(true);
      });

      it('ignores the keys while typing, with modifiers or on repeat', async () => {
        const fixture = await render();
        const component = fixture.componentInstance;
        const input = document.createElement('input');
        document.body.appendChild(input);

        press('w', {}, input);
        press('w', { ctrlKey: true });
        press('w', { metaKey: true });
        press('w', { repeat: true });
        input.remove();

        expect(component.isWide).toBe(false);
      });

      it('ignores the keys while a dialog is open or in fullscreen', async () => {
        const fixture = await render();
        const component = fixture.componentInstance;
        dialog.openDialogs = [{}];
        press('w');
        expect(component.isWide).toBe(false);
        dialog.openDialogs = [];

        button(fixture, 'fullscreen-toggle').click();
        await settle(fixture);
        press('w');
        expect(component.isWide).toBe(false);
      });

      it('lets Esc close a code block fullscreen view without leaving wide mode', async () => {
        note = { ...note, content: '```\nconst a = 1;\n```' };
        const fixture = await render();
        press('w');
        await settle(fixture);
        const codeButton = fixture.nativeElement.querySelector(
          '.fullscreen-code-btn'
        ) as HTMLButtonElement;
        codeButton.click();
        expect(document.querySelector('.fullscreen-code-overlay')).not.toBeNull();

        press('Escape', {}, document);

        expect(document.querySelector('.fullscreen-code-overlay')).toBeNull();
        expect(fixture.componentInstance.isWide).toBe(true);
      });

      it('ignores w in lists and on narrow screens', async () => {
        const list = await render({ partOfList: true });
        press('w');
        expect(list.componentInstance.isWide).toBe(false);
        list.destroy();

        const fixture = await render();
        const width = window.innerWidth;
        Object.defineProperty(window, 'innerWidth', {
          configurable: true,
          value: 800,
        });
        try {
          press('w');
          expect(fixture.componentInstance.isWide).toBe(false);
        } finally {
          Object.defineProperty(window, 'innerWidth', {
            configurable: true,
            value: width,
          });
        }
      });
    });

    it('leaves wide mode when the page is left', async () => {
      const fixture = await render();
      button(fixture, 'wide-toggle').click();
      await settle(fixture);
      expect(TestBed.inject(ReadingLayoutService).wide()).toBe(true);

      fixture.destroy();

      expect(TestBed.inject(ReadingLayoutService).wide()).toBe(false);
    });
  });
});
