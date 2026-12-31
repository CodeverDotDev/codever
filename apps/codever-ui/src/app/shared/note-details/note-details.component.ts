import {
  afterNextRender,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  ElementRef,
  HostListener,
  inject,
  Injector,
  Input,
  OnDestroy,
  OnInit,
  ChangeDetectionStrategy,
  Output,
  ViewChild,
} from '@angular/core';
import { environment } from '../../../environments/environment';
import { Note } from '../../core/model/note';
import {
  downloadText,
  noteDownloadFileName,
} from '../../core/helper/download-text.helper';
import { SharedNote } from '../../core/model/share-link';
import { combineLatest, Observable, of, Subscription } from 'rxjs';
import { UserInfoStore } from '../../core/user/user-info.store';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  catchError,
  distinctUntilChanged,
  map,
  shareReplay,
  startWith,
  switchMap,
  take,
  tap,
} from 'rxjs/operators';
import { PersonalNotesService } from '../../core/personal-notes.service';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { ScrollStrategy, ScrollStrategyOptions } from '@angular/cdk/overlay';
import { NoteSocialShareDialogComponent } from '../dialog/note-social-share-dialog/note-social-share-dialog.component';
import { DeleteResourceDialogComponent } from '../dialog/delete-bookmark-dialog/delete-resource-dialog.component';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { AddToCollectionDialogComponent } from '../add-to-collection-dialog/add-to-collection-dialog.component';
import { LoginRequiredDialogComponent } from '../dialog/login-required-dialog/login-required-dialog.component';
import { TocHeading, NoteTocComponent } from './note-toc/note-toc.component';
import { UserDataStore } from '../../core/user/userdata.store';
import { UserDataPinnedStore } from '../../core/user/userdata.pinned.store';
import { UserData } from '../../core/model/user-data';
import { DeleteNotificationService } from '../../core/notifications/delete-notification.service';
import { NgClass, AsyncPipe, DatePipe } from '@angular/common';
import { ErrorService } from '../../core/error/error.service';
import { CopyableField } from '../../core/model/copyable-field';
import { HttpErrorResponse } from '@angular/common/http';
import { NoteContentComponent } from './note-card-body/note-content.component';
import { HighLightPipe } from '../../common/pipes/highlight.pipe';
import { UndoLastSaveComponent } from '../undo-last-save/undo-last-save.component';
import { EntryReviewActionsComponent, PublicEntryRemoved } from '../entry-review-actions/entry-review-actions.component';
import { OwnerModerationNoticeComponent } from '../owner-moderation-notice/owner-moderation-notice.component';
import {
  EntryLoadError,
  EntryLoadErrorComponent,
  toEntryLoadError,
} from '../entry-load-error/entry-load-error.component';
import { takeUndoLastSave } from '../undo-last-save/undo-last-save';
import {
  EditShortcutContext,
  EditShortcutService,
} from '../../core/shortcut/edit-shortcut.service';
import { ReadingLayoutService } from '../../core/layout/reading-layout.service';
import { copyTextToClipboard } from '../share-details/share-details';
import { fitZoom } from './fit-zoom';
import {
  hasCommandModifier,
  isEditableTarget,
} from '../../core/shortcut/keyboard-guard.util';

type NoteDetailsResource =
  | Note
  | (SharedNote & { userId?: never; public?: never });

@Component({
  selector: 'app-note-details',
  templateUrl: './note-details.component.html',
  styleUrls: ['./note-details.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    NgClass,
    RouterLink,
    NoteContentComponent,
    NoteTocComponent,
    AsyncPipe,
    DatePipe,
    HighLightPipe,
    UndoLastSaveComponent,
    EntryLoadErrorComponent,
    EntryReviewActionsComponent,
    OwnerModerationNoticeComponent,
  ],
})
export class NoteDetailsComponent implements OnInit, OnDestroy {
  @Input()
  note$: Observable<NoteDetailsResource>;

  @Input()
  queryText: string;

  @Input()
  inSearchResults = false;

  @Input()
  partOfList = false;

  @Input()
  showMoreText = false;

  @Input()
  isSharedView = false;

  @Input()
  isPublicView = false;

  @Input()
  moderated = false;

  @Output()
  noteDeleted = new EventEmitter<Note>();

  @Output()
  publicEntryRemoved = new EventEmitter<PublicEntryRemoved>();

  unavailableId: string | null = null;

  onPublicEntryRemoved(event: PublicEntryRemoved): void {
    if (this.isDetailsPage() && event.id === this.currentNote?._id) {
      this.exitWide();
      this.unavailableId = event.id;
      this.currentNote = null;
      this.changeDetectorRef.markForCheck();
    }
    this.publicEntryRemoved.emit(event);
  }

  /** "Copy to mine" on a shared page; the shared page handles it. */
  @Output()
  sharedCopyRequested = new EventEmitter<Note | SharedNote>();

  /** The note from before the save that opened this page, if any. */
  undoLastSave: Note | null = null;

  userId$: Observable<string> = of(null);
  userData$: Observable<UserData>;
  noteId: string;
  loadError: EntryLoadError | null = null;

  isFullScreen = false;
  markdownCopied = false;
  linkCopied = false;
  private linkCopiedTimer?: ReturnType<typeof setTimeout>;
  private fullscreenEl: HTMLElement | null = null;

  readonly ZOOM_STEP = 10;
  readonly ZOOM_MIN = 50;
  readonly ZOOM_MAX = 200;
  readonly ZOOM_DEFAULT = 100;
  /** Highest zoom wide mode sets on its own; the user can still zoom further. */
  readonly WIDE_ZOOM_MAX = 150;
  contentFontSize = this.ZOOM_DEFAULT;

  @ViewChild('noteEntry') private noteEntryRef?: ElementRef<HTMLElement>;

  /** Narrowest viewport that shows the wide toggle (see the component styles). */
  private static readonly WIDE_MIN_VIEWPORT = 1000;

  /** Wide mode: sidebar hidden, wider note, larger zoom. Never remembered. */
  isWide = false;
  /**
   * How far code is zoomed below the text: wide mode and fullscreen give
   * code only half of the zoom they add to the text, so code keeps more
   * columns. 0 in normal mode.
   */
  private codeZoomOffset = 0;
  /** Zoom (and code offset) to restore when wide mode or fullscreen ends. */
  private zoomBeforeWide: number | null = null;
  private zoomBeforeFullscreen: number | null = null;
  private codeOffsetBeforeWide = 0;
  private codeOffsetBeforeFullscreen = 0;
  private widthBeforeFullscreen = 0;

  tocHeadings: TocHeading[] = [];
  scrollStrategy: ScrollStrategy;

  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly injector = inject(Injector);
  private readonly editShortcutService = inject(EditShortcutService);
  private readonly errorService = inject(ErrorService);
  private readonly readingLayout = inject(ReadingLayoutService);

  /** Latest displayed note and user id, for the details page's `e` shortcut. */
  private currentNote: NoteDetailsResource | null = null;
  private currentUserId: string | null = null;
  private userIdSubscription: Subscription;
  private routeIdSubscription: Subscription;
  private readonly editShortcutContext: EditShortcutContext = {
    canEdit: () => this.canEditNote(),
    edit: () => this.editNote(this.currentNote as Note),
  };

  constructor(
    private personalNotesService: PersonalNotesService,
    private userInfoStore: UserInfoStore,
    private route: ActivatedRoute,
    private router: Router,
    private noteShareDialog: MatDialog,
    private keycloakService: AuthenticationService,
    private elementRef: ElementRef,
    private userDataStore: UserDataStore,
    private userDataPinnedStore: UserDataPinnedStore,
    private deleteNotificationService: DeleteNotificationService,
    private readonly scrollStrategyOptions: ScrollStrategyOptions
  ) {
    this.scrollStrategy = this.scrollStrategyOptions.noop();
  }

  ngOnInit(): void {
    const isLoggedIn =
      !this.isSharedView && this.keycloakService.isLoggedIn();
    this.userId$ = isLoggedIn ? this.userInfoStore.getUserId$() : of(null);
    this.userData$ = isLoggedIn ? this.userDataStore.getUserData$() : of(null);

    if (!this.inSearchResults && !this.note$) {
      // The router reuses this component when only the :id changes (e.g. a
      // pinned or history link to another note), so follow the route
      // parameter instead of reading it once from the snapshot.
      this.routeIdSubscription = this.route.paramMap
        .pipe(
          map((params) => params.get('id')),
          distinctUntilChanged()
        )
        .subscribe((noteId) => this.loadNote(noteId, isLoggedIn));
    } else {
      if (this.isDetailsPage()) {
        this.note$ = this.note$.pipe(tap((note) => (this.currentNote = note)));
      }
      this.note$ = this.withTableOfContents(this.note$);
    }

    if (this.isDetailsPage()) {
      this.userIdSubscription = this.userId$.subscribe(
        (userId) => (this.currentUserId = userId)
      );
      this.editShortcutService.register(this.editShortcutContext);
    }
  }

  retry(): void {
    this.loadNote(this.noteId, this.keycloakService.isLoggedIn());
  }

  /** Loads the note with the given id from the API; runs again on every id change. */
  private loadNote(noteId: string, isLoggedIn: boolean): void {
    const isRetry = this.noteId === noteId;
    const isNoteChange = this.noteId !== undefined && !isRetry;
    this.noteId = noteId;
    this.currentNote = null;
    this.loadError = null;
    if (!isRetry) {
      this.undoLastSave =
        !this.partOfList && !this.isSharedView
          ? takeUndoLastSave<Note>(noteId)
          : null;
    }

    // Always fetch the latest version from the API so edits made elsewhere
    // (e.g. on another device) are reflected. A note passed through router
    // state (e.g. from the pinned / quick-access panel or search results)
    // can be stale, so it is only used as an instant placeholder while the
    // fresh copy loads, and only when it is the requested note.
    const stateNote: Note = window.history.state?.note;
    const placeholder = stateNote?._id === noteId ? stateNote : null;

    let note$ = this.userId$.pipe(
      switchMap((userId) =>
        this.personalNotesService.getPersonalNoteById(userId, noteId)
      )
    );

    if (isLoggedIn) {
      note$ = note$.pipe(shareReplay(1));
      // Visiting a note's details page promotes it to the user's history,
      // mirroring how visiting a bookmark records it. Wait for the user
      // data to be loaded first — on a hard refresh the note can arrive
      // before the user data, and promoting then would read history off an
      // undefined userData object and throw.
      combineLatest([note$, this.userData$])
        .pipe(take(1))
        .subscribe({
          next: ([note]) => this.promoteNoteInHistory(note),
          // shown by the page itself, see `loadError`
          error: () => undefined,
        });
    }

    note$ = note$.pipe(
      catchError((error: unknown) => {
        this.loadError = toEntryLoadError(error);
        // a deleted note must not stay visible as a stale copy
        return of(this.loadError === 'not-found' ? null : placeholder);
      })
    );

    // Seed with the router-state note for instant render, then replace it
    // with the freshly fetched copy.
    this.note$ = placeholder ? note$.pipe(startWith(placeholder)) : note$;
    if (this.isDetailsPage()) {
      this.note$ = this.note$.pipe(tap((note) => (this.currentNote = note)));
    }
    this.note$ = this.withTableOfContents(this.note$);

    if (isNoteChange) {
      this.exitWide();
      this.tocHeadings = [];
      this.markdownCopied = false;
      this.changeDetectorRef.markForCheck();
      window.scrollTo(0, 0);
    }
  }

  ngOnDestroy(): void {
    this.exitWide();
    clearTimeout(this.linkCopiedTimer);
    this.routeIdSubscription?.unsubscribe();
    this.userIdSubscription?.unsubscribe();
    this.editShortcutService.unregister(this.editShortcutContext);
  }

  /** A single note's own page, not a list, search result or shared link. */
  protected isDetailsPage(): boolean {
    return !this.partOfList && !this.inSearchResults && !this.isSharedView;
  }

  /** Wide mode is offered on a single note's page, shared links included. */
  protected canWiden(): boolean {
    return !this.partOfList && !this.inSearchResults;
  }

  /** Line length is capped while the note is wider than normal. */
  protected get isReadingCapped(): boolean {
    return this.isWide || this.isFullScreen;
  }

  /** Zoom of code blocks and notebook code cells. */
  get codeFontSize(): number {
    return Math.max(this.ZOOM_MIN, this.contentFontSize - this.codeZoomOffset);
  }

  /**
   * Applies a reading mode's fitted zoom to the text and half of the added
   * zoom (rounded down to 10%) to code.
   */
  private applyModeZoom(zoomBefore: number, fittedZoom: number): void {
    const boost = fittedZoom - zoomBefore;
    const codeBoost = Math.floor(boost / 2 / 10) * 10;
    this.codeZoomOffset += boost - codeBoost;
    this.contentFontSize = fittedZoom;
  }

  toggleWide(card: HTMLElement): void {
    if (this.isFullScreen) {
      return;
    }
    if (this.isWide) {
      this.exitWide();
      return;
    }
    const oldWidth = card.clientWidth;
    this.zoomBeforeWide = this.contentFontSize;
    this.codeOffsetBeforeWide = this.codeZoomOffset;
    this.isWide = true;
    this.readingLayout.setWide(true);
    // Measure once the shell has hidden the sidebar and widened the page.
    afterNextRender(
      {
        read: () => {
          if (!this.isWide || this.zoomBeforeWide === null) {
            return;
          }
          this.applyModeZoom(
            this.contentFontSize,
            fitZoom(
              this.contentFontSize,
              oldWidth,
              card.clientWidth,
              this.WIDE_ZOOM_MAX
            )
          );
          this.changeDetectorRef.markForCheck();
        },
      },
      { injector: this.injector }
    );
  }

  /**
   * `w` toggles wide mode and Esc leaves it. Listens on window so that
   * document-level handlers (a code block's fullscreen view) and focused
   * controls (the search box) see the key first and can mark it handled.
   */
  @HostListener('window:keydown', ['$event'])
  onWideModeKey(event: KeyboardEvent): void {
    const isW = event.key === 'w' || event.key === 'W';
    const isEscape = event.key === 'Escape';
    if (
      (!isW && !isEscape) ||
      (isEscape && !this.isWide) ||
      !this.canWiden() ||
      this.isFullScreen ||
      event.repeat ||
      event.defaultPrevented ||
      hasCommandModifier(event) ||
      isEditableTarget(event.target) ||
      this.noteShareDialog.openDialogs.length > 0 ||
      window.innerWidth < NoteDetailsComponent.WIDE_MIN_VIEWPORT
    ) {
      return;
    }
    const card = this.noteEntryRef?.nativeElement;
    if (!card) {
      return;
    }
    event.preventDefault();
    if (isEscape) {
      this.exitWide();
    } else {
      this.toggleWide(card);
    }
  }

  /** Leaves wide mode, restoring the sidebar and the exact previous zoom. */
  private exitWide(): void {
    if (!this.isWide) {
      return;
    }
    this.isWide = false;
    this.readingLayout.setWide(false);
    if (this.zoomBeforeWide !== null) {
      this.contentFontSize = this.zoomBeforeWide;
      this.codeZoomOffset = this.codeOffsetBeforeWide;
    }
    this.zoomBeforeWide = null;
  }

  isOwner(note: NoteDetailsResource, userId: string | null): boolean {
    return !this.isSharedView && !!userId && note?.userId === userId &&
      this.keycloakService.isLoggedIn();
  }

  private canEditNote(): boolean {
    return this.isOwner(this.currentNote, this.currentUserId);
  }

  /**
   * Shows the new field order at once and saves only the order; on failure
   * the previous order comes back. A saved reorder ends the "Undo last save"
   * offer, so undo cannot silently revert it.
   */
  onCopyableFieldsReordered(
    note: NoteDetailsResource,
    copyableFields: CopyableField[]
  ): void {
    const previous = note.copyableFields;
    note.copyableFields = copyableFields;
    this.changeDetectorRef.markForCheck();
    this.personalNotesService
      .updateCopyableFieldsOrder(note.userId, note._id, copyableFields)
      .subscribe({
        next: () => {
          this.undoLastSave = null;
          this.changeDetectorRef.markForCheck();
        },
        error: (error: HttpErrorResponse) => {
          note.copyableFields = previous;
          this.changeDetectorRef.markForCheck();
          this.errorService.handleError({
            title: 'Unable to save field order',
            messages: [
              error?.status === 409
                ? 'The fields of this note were changed elsewhere. Reload the page and try again.'
                : 'Please try again.',
            ],
          });
        },
      });
  }

  onLastSaveUndone(note: Note): void {
    this.undoLastSave = null;
    this.currentNote = note;
    this.note$ = this.withTableOfContents(of(note));
    this.changeDetectorRef.markForCheck();
  }

  /**
   * Rebuild the "On this page" headings after every note the stream emits
   * has been rendered. The note arrives asynchronously (slowly on a cold
   * page load), so a fixed delay after view init can run before the content
   * exists and leave the table of contents empty.
   */
  private withTableOfContents(
    note$: Observable<NoteDetailsResource>
  ): Observable<NoteDetailsResource> {
    if (this.partOfList) {
      return note$;
    }
    return note$.pipe(
      tap(() =>
        afterNextRender(
          () => {
            this.extractHeadings();
            this.changeDetectorRef.markForCheck();
          },
          { injector: this.injector }
        )
      )
    );
  }

  /** Scan the rendered markdown content for h1–h4, assign IDs, and build the TOC. */
  extractHeadings(): void {
    const host: HTMLElement = this.elementRef.nativeElement;
    const headingElements = host.querySelectorAll('h1, h2, h3, h4');

    const headings: TocHeading[] = [];
    const usedIds = new Set<string>();

    headingElements.forEach((el: Element) => {
      const htmlEl = el as HTMLElement;
      const level = parseInt(htmlEl.tagName.charAt(1), 10);
      const rawText = htmlEl.textContent?.trim() || '';

      // Generate a stable ID from the text
      let baseId = rawText
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!baseId) {
        baseId = `heading-${headings.length}`;
      }

      // Ensure uniqueness
      let id = baseId;
      let suffix = 0;
      while (usedIds.has(id)) {
        suffix++;
        id = `${baseId}-${suffix}`;
      }
      usedIds.add(id);

      htmlEl.id = id;
      headings.push({ id, text: rawText, level });
    });

    this.tocHeadings = headings;
  }

  editNote(note: Note) {
    const link = [`/my-notes/${note._id}/edit`];
    this.router.navigate(link, { state: { note: note } });
  }

  openDeleteDialog(note: Note): void {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.disableClose = true;
    dialogConfig.autoFocus = true;
    dialogConfig.scrollStrategy = this.scrollStrategy;
    dialogConfig.data = {
      resourceName: note.title,
      type: 'note',
      isPublic: note.public,
    };

    this.noteShareDialog
      .open(DeleteResourceDialogComponent, dialogConfig)
      .afterClosed()
      .subscribe((result) => {
        if (result === 'DELETE_CONFIRMED') {
          this.deleteNote(note);
        }
      });
  }

  deleteNote(note: Note): void {
    this.userId$.pipe(take(1)).subscribe((userId) => {
      if (!userId || userId !== note.userId || !note._id) {
        return;
      }

      this.personalNotesService
        .deleteNoteById(userId, note._id)
        .subscribe({
          next: () => {
            this.userDataStore.removeNoteLocally(note);
            this.deleteNotificationService.showSuccessNotification(
              `Note - "${note.title}" was deleted`
            );
            if (this.partOfList) {
              this.noteDeleted.emit(note);
            } else {
              this.router.navigate(['']);
            }
          },
          error: () =>
            this.deleteNotificationService.showErrorNotification(
              'Note could not be deleted. Please try again later!'
            ),
        });
    });
  }

  cloneNote(note: Note) {
    const link = [`/my-notes/${note._id}/clone`];
    this.router.navigate(link, { state: { note: note } });
  }

  copyToMine(note: Note) {
    const link = [`/my-notes/${note._id}/copy-to-mine`];
    this.router.navigate(link, { state: { note: note } });
  }

  shareNoteDialog(note: Note, userId: string) {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.disableClose = false;
    dialogConfig.autoFocus = true;
    dialogConfig.minWidth = 380;
    dialogConfig.data = {
      note: note,
      userId: userId,
    };

    this.noteShareDialog.open(NoteSocialShareDialogComponent, dialogConfig);
  }

  openAddToCollectionDialog(note: Note, userId: string): void {
    if (!userId) {
      const dialogConfig = new MatDialogConfig();
      dialogConfig.disableClose = true;
      dialogConfig.autoFocus = true;
      dialogConfig.data = {
        message: 'You need to be logged in to add notes to a collection',
      };
      this.noteShareDialog.open(LoginRequiredDialogComponent, dialogConfig);
    } else {
      const dialogConfig = new MatDialogConfig();
      dialogConfig.width = '420px';
      dialogConfig.data = {
        resourceId: note._id,
        resourceType: 'note',
        userId: userId,
      };
      this.noteShareDialog.open(AddToCollectionDialogComponent, dialogConfig);
    }
  }

  /** The note's own page: the personal one for its owner, else the public one. */
  protected notePath(note: NoteDetailsResource, userId: string | null): string {
    const base = userId && note.userId === userId ? '/my-notes' : '/notes';
    return `${base}/${note._id}/details`;
  }

  copyNoteLink(note: NoteDetailsResource, userId: string | null): void {
    clearTimeout(this.linkCopiedTimer);
    copyTextToClipboard(environment.HOST + this.notePath(note, userId)).then(
      () => {
        this.linkCopied = true;
        // Notify the OnPush list ancestor even though this card uses Default.
        this.changeDetectorRef.markForCheck();
        clearTimeout(this.linkCopiedTimer);
        this.linkCopiedTimer = setTimeout(() => {
          this.linkCopied = false;
          this.changeDetectorRef.markForCheck();
        }, 1300);
      },
      () => {
        this.linkCopied = false;
        this.changeDetectorRef.markForCheck();
        this.deleteNotificationService.showErrorNotification(
          'Link could not be copied'
        );
      }
    );
  }

  copyNoteMarkdown(note: Note) {
    navigator.clipboard.writeText(note.content || '').then(() => {
      this.markdownCopied = true;
      // Notify the OnPush list ancestor even though this card uses Default.
      this.changeDetectorRef.markForCheck();
      setTimeout(() => {
        this.markdownCopied = false;
        this.changeDetectorRef.markForCheck();
      }, 1300);
    });
  }

  /**
   * Saves the note's original .ipynb file.
   *
   * `notebookContent` stores the uploaded notebook JSON verbatim, so writing it
   * back out as a blob round-trips the exact file the user stored. The template
   * only offers the action when that source is present, and never in list or
   * summary renders.
   */
  downloadNotebook(note: Note): void {
    if (!note?.notebookContent) {
      return;
    }
    downloadText(
      note.notebookContent,
      'application/x-ipynb+json',
      noteDownloadFileName(note, ['.ipynb'], 'notebook')
    );
  }

  /**
   * Saves a markdown note's full content, front matter included, as a .md
   * file named after its source file or title. Offered on details only.
   */
  downloadMarkdown(note: Note): void {
    if (!note || note.contentType === 'notebook') {
      return;
    }
    downloadText(
      note.content ?? '',
      'text/markdown;charset=utf-8',
      noteDownloadFileName(note, ['.md', '.markdown'], 'note')
    );
  }

  /** Whether the note is part of the user's typed pinned entries. */
  isPinned(userData: UserData | null, note: Note): boolean {
    return (userData?.pinned || []).some(
      (entry) => entry.type === 'note' && entry.id === note._id
    );
  }

  addToPinned(note: Note) {
    this.userDataPinnedStore.addToPinned(note);
  }

  removeFromPinned(note: Note) {
    this.userDataPinnedStore.removeFromPinned(note);
  }

  isFavorite(userData: UserData | null, note: Note): boolean {
    return (userData?.favoriteNotes || []).includes(note._id);
  }

  toggleFavorite(note: Note): void {
    if (!this.keycloakService.isLoggedIn()) {
      const dialogConfig = new MatDialogConfig();
      dialogConfig.disableClose = true;
      dialogConfig.autoFocus = true;
      dialogConfig.data = {
        message: 'You need to be logged in to favorite notes',
      };
      this.noteShareDialog.open(LoginRequiredDialogComponent, dialogConfig);
      return;
    }

    this.userDataStore.toggleFavorite$('note', note._id).subscribe({
      error: () =>
        this.deleteNotificationService.showErrorNotification(
          'Note favorite could not be updated'
        ),
    });
  }

  /** Record the visited note in the user's history (logged-in users only). */
  private promoteNoteInHistory(note: Note): void {
    if (note) {
      note.type = 'note';
      this.userDataStore.updateUserDataHistory$(note).subscribe();
    }
  }

  /**
   * Fullscreen helpers use the native Fullscreen API directly.
   *
   * The screenfull library was previously used via `import * as screenfull`, which turns its
   * getters (`isFullscreen`, `element`) into stale/undefined snapshots at import time and can
   * make `screenfull.exit()` no-op. That is why clicking the toggle never left fullscreen and
   * the icon stayed wrong, while the native Escape key still worked. `document.fullscreenElement`
   * is always live and correct.
   */
  private isNativeFullscreenEnabled(): boolean {
    const doc = document as any;
    return !!(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled);
  }

  private getActiveFullscreenElement(): Element | null {
    const doc = document as any;
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  }

  private requestNativeFullscreen(el: HTMLElement): void {
    const anyEl = el as any;
    const request = anyEl.requestFullscreen ?? anyEl.webkitRequestFullscreen;
    if (request) {
      Promise.resolve(request.call(el)).catch(() => undefined);
    }
  }

  private exitNativeFullscreen(): void {
    const doc = document as any;
    const exit = doc.exitFullscreen ?? doc.webkitExitFullscreen;
    if (exit) {
      Promise.resolve(exit.call(document)).catch(() => undefined);
    }
  }

  toggleFullScreen(part: HTMLElement) {
    if (this.isNativeFullscreenEnabled()) {
      // If THIS element is already the fullscreen element, exit; otherwise request fullscreen
      // for it (this also switches fullscreen away from a different element, e.g. a snippet).
      if (this.getActiveFullscreenElement() === part) {
        this.exitNativeFullscreen();
      } else {
        this.fullscreenEl = part;
        this.widthBeforeFullscreen = part.clientWidth;
        this.requestNativeFullscreen(part);
      }
    }
  }

  @HostListener('document:fullscreenchange', ['$event'])
  @HostListener('document:webkitfullscreenchange', ['$event'])
  fullscreenChangeHandler(event: Event) {
    if (this.isNativeFullscreenEnabled()) {
      const wasFullScreen = this.isFullScreen;
      const element = this.fullscreenEl;
      this.isFullScreen =
        !!this.getActiveFullscreenElement() &&
        this.getActiveFullscreenElement() === this.fullscreenEl;
      if (!this.getActiveFullscreenElement()) {
        this.fullscreenEl = null;
      }
      if (!wasFullScreen && this.isFullScreen && element) {
        this.zoomBeforeFullscreen = this.contentFontSize;
        this.codeOffsetBeforeFullscreen = this.codeZoomOffset;
        this.fitFullscreenZoom(element, true);
      } else if (wasFullScreen && !this.isFullScreen) {
        // Toggle and Esc both end here: restore the exact previous zoom.
        if (this.zoomBeforeFullscreen !== null) {
          this.contentFontSize = this.zoomBeforeFullscreen;
          this.codeZoomOffset = this.codeOffsetBeforeFullscreen;
        }
        this.zoomBeforeFullscreen = null;
      }
    }
  }

  private fitFullscreenZoom(element: HTMLElement, retry: boolean): void {
    if (!this.isFullScreen || this.zoomBeforeFullscreen === null) {
      return;
    }
    const width = element.clientWidth;
    if (retry && width <= this.widthBeforeFullscreen) {
      // Some browsers report the change before the new layout.
      requestAnimationFrame(() => this.fitFullscreenZoom(element, false));
      return;
    }
    this.applyModeZoom(
      this.zoomBeforeFullscreen,
      fitZoom(
        this.zoomBeforeFullscreen,
        this.widthBeforeFullscreen,
        width,
        this.ZOOM_MAX
      )
    );
    this.changeDetectorRef.markForCheck();
  }

  zoomIn() {
    this.contentFontSize = Math.min(
      this.contentFontSize + this.ZOOM_STEP,
      this.ZOOM_MAX
    );
  }

  zoomOut() {
    this.contentFontSize = Math.max(
      this.contentFontSize - this.ZOOM_STEP,
      this.ZOOM_MIN
    );
  }

  resetZoom() {
    this.contentFontSize = this.ZOOM_DEFAULT;
  }
}
