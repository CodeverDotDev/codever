import {
  concatMap,
  debounceTime,
  distinctUntilChanged,
  map,
  startWith,
  takeUntil,
  tap,
} from 'rxjs/operators';
import {
  Component,
  ElementRef,
  HostListener,
  inject,
  Input,
  OnDestroy,
  OnInit,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Bookmark } from '../../core/model/bookmark';
import { isEntryNotPublic, showNotSavedNowPrivate } from '../../core/entry-not-public';
import { OwnerModerationNoticeComponent } from '../../shared/owner-moderation-notice/owner-moderation-notice.component';
import {
  UntypedFormArray,
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  Validators,
  FormGroupDirective,
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { MarkdownService } from '../../core/markdown/markdown.service';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { COMMA, ENTER, SPACE } from '@angular/cdk/keycodes';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { Observable, Subject, throwError as observableThrowError } from 'rxjs';
import { languages } from '../../shared/constants/language-options';
import { tagsValidator } from '../../shared/directive/tags-validation.directive';
import {
  AI_TAG_GUIDANCE,
  MAX_TAGS,
  mergeFormTags,
  normalizeTags,
} from '../../shared/tags/tag-policy';
import { PublicBookmarksStore } from '../../public/bookmarks/store/public-bookmarks-store.service';
import { PublicBookmarksService } from '../../public/bookmarks/public-bookmarks.service';
import { HttpResponse } from '@angular/common/http';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { UserDataStore } from '../../core/user/userdata.store';
import { Logger } from '../../core/logger.service';
import { ActivatedRoute, Router } from '@angular/router';
import { ErrorService } from '../../core/error/error.service';
import { UserDataService } from '../../core/user-data.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { SuggestedTagsStore } from '../../core/user/suggested-tags.store';
import { WebpageInfo } from '../../core/model/webpage-info';
import { MyBookmarksStore } from '../../core/user/my-bookmarks.store';
import { PublicBookmarkPresentDialogComponent } from './public-bookmark-present-dialog/public-bookmark-present-dialog.component';
import { AdminService } from '../../core/admin/admin.service';
import { WebpageInfoService } from '../../core/webpage-info/webpage-info.service';
import { UNDO_LAST_SAVE_STATE_KEY } from '../../shared/undo-last-save/undo-last-save';
import { UserDataHistoryStore } from '../../core/user/userdata.history.store';
import { UserDataReadLaterStore } from '../../core/user/userdata.readlater.store';
import { UserData } from '../../core/model/user-data';
import {
  DatePipe,
  NgClass,
  AsyncPipe,
  NgTemplateOutlet,
} from '@angular/common';
import { textSizeValidator } from '../../core/validators/text-size.validator';
import { StackoverflowHelper } from '../../core/helper/stackoverflow.helper';
import { UserDataPinnedStore } from '../../core/user/userdata.pinned.store';
import {
  MatChipInputEvent,
  MatChipGrid,
  MatChipRow,
  MatChipRemove,
  MatChipInput,
} from '@angular/material/chips';
import { Location } from '@angular/common';
import {
  MatAutocompleteActivatedEvent,
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
  MatAutocomplete,
  MatOption,
} from '@angular/material/autocomplete';
import iziToast, { IziToastSettings } from 'izitoast';
import { AddToCollectionDialogComponent } from '../../shared/add-to-collection-dialog/add-to-collection-dialog.component';
import { PersonalCollectionsService } from '../../core/personal-collections.service';
import { FeatureToggleService } from '../../core/feature-toggle.service';
import {
  AiRefineBookmarkDialogComponent,
  AiRefineBookmarkDialogResult,
} from './ai-refine-bookmark-dialog/ai-refine-bookmark-dialog.component';
import {
  AiRefineResultDialogComponent,
  AiRefineAcceptedChanges,
} from '../../my-notes/save-note-form/ai-refine-result-dialog/ai-refine-result-dialog.component';
import {
  MatFormField,
  MatLabel,
  MatHint,
  MatError,
} from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { CopyableFieldsEditorComponent } from '../../shared/copyable-fields/copyable-fields-editor.component';
import {
  copyableFieldsForm,
  copyableFieldsValue,
} from '../../shared/copyable-fields/copyable-fields.form';
import { EditorProtectionRegistry } from '../../core/editor-protection/editor-protection.registry';
import { AuthoringProtection } from '../../core/editor-protection/authoring-protection';
import { confirmCancel } from '../../core/editor-protection/confirm-cancel';
import {
  shouldLeaveFormOnEscape,
  submitFormOnShortcut,
} from '../../core/shortcut/form-shortcuts.util';
import {
  BookmarkDraftSnapshot,
  rawCopyableFields,
} from '../../core/model/entry-draft';
import { DraftRecoveryBannerComponent } from '../../shared/draft-recovery/draft-recovery-banner.component';


@Component({
  selector: 'app-save-bookmark-form',
  templateUrl: './save-bookmark-form.component.html',
  styleUrls: ['./save-bookmark-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    OwnerModerationNoticeComponent,
    CopyableFieldsEditorComponent,
    DraftRecoveryBannerComponent,
    NgTemplateOutlet,
    NgClass,
    FormsModule,
    ReactiveFormsModule,
    MatFormField,
    MatLabel,
    MatChipGrid,
    MatChipRow,
    MatIcon,
    MatChipRemove,
    MatAutocompleteTrigger,
    MatChipInput,
    MatHint,
    MatAutocomplete,
    MatOption,
    MatError,
    AsyncPipe,
  ],
})
export class SaveBookmarkFormComponent implements OnInit, OnDestroy {
  readonly maxTags = MAX_TAGS;
  readonly maxDescriptionCharacters = 30000;
  readonly maxDescriptionLines = 1000;
  bookmarkForm: UntypedFormGroup;
  userId = null;
  private userData: UserData;
  makePublic = false;
  personalBookmarkPresent = false;
  existingPersonalBookmark: Bookmark;

  // chips
  removable = true;

  autocompleteTagsOptionActivated = false;

  // Enter, comma, space
  separatorKeysCodes = [ENTER, COMMA, SPACE];

  languages = languages;

  autocompleteTags = [];

  tagsControl = new UntypedFormControl();

  filteredTags: Observable<any[]>;

  @Input()
  url; // value of "url" query parameter if present

  @Input()
  popup; // if present will go popup to the submitted url

  @Input()
  desc; // value of "desc" query parameter if present

  @Input()
  title; // value of "title" query parameter if present

  @Input()
  initiator;

  @Input()
  bookmark$: Observable<Bookmark>;

  @ViewChild('tagInput', { static: false })
  tagInput: ElementRef;

  @Input()
  isUpdate = false;

  @Input()
  copyToMine = false;

  @Input()
  cloneBookmark = false;

  /** Set by the create wrapper for blank-start creates only. */
  @Input()
  draftEligible = false;

  /** Change tracking and create-draft session for this editor visit. */
  protection: AuthoringProtection<BookmarkDraftSnapshot> | undefined;
  private readonly editorProtection = inject(EditorProtectionRegistry, {
    optional: true,
  });
  /** Incremented on draft restore so stale metadata responses are ignored. */
  private scrapeGeneration = 0;
  private readonly destroy$ = new Subject<void>();

  bookmark: Bookmark;
  /** The bookmark as loaded, for "Undo last save" after an update. */
  private bookmarkBeforeEdit: Bookmark | undefined;

  hidePublicCheckbox = false;
  selectedCollectionIds: string[] = [];

  /** Whether the AI refine feature is enabled for the current user */
  isAiRefineEnabled$: Observable<boolean>;
  /** Whether an AI refine request is in progress */
  isRefining = false;
  isFullScreen = false;
  private fullscreenEl: HTMLElement | null = null;
  constructor(
    private publicBookmarkPresentDialog: MatDialog,
    private formBuilder: UntypedFormBuilder,
    protected keycloakService: AuthenticationService,
    private publicBookmarksService: PublicBookmarksService,
    private userDataService: UserDataService,
    private markdownService: MarkdownService,
    private publicBookmarksStore: PublicBookmarksStore,
    private myBookmarksStore: MyBookmarksStore,
    private personalBookmarksService: PersonalBookmarksService,
    private webpageInfoService: WebpageInfoService,
    private adminService: AdminService,
    private suggestedTagsStore: SuggestedTagsStore,
    private userInfoStore: UserInfoStore,
    private userDataStore: UserDataStore,
    private userdataHistoryStore: UserDataHistoryStore,
    private userDataReadLaterStore: UserDataReadLaterStore,
    private userDataPinnedStore: UserDataPinnedStore,
    private stackoverflowHelper: StackoverflowHelper,
    private datePipe: DatePipe,
    private _location: Location,
    private logger: Logger,
    private router: Router,
    private route: ActivatedRoute,
    private errorService: ErrorService,
    private personalCollectionsService: PersonalCollectionsService,
    private featureToggleService: FeatureToggleService
  ) {
    this.userInfoStore.getUserInfoOidc$().subscribe((userInfo) => {
      this.userId = userInfo.sub;
      this.protection?.setIdentity(userInfo.sub);
      this.userDataStore.getUserData$().subscribe((userData) => {
        this.userData = userData;
      });
      this.suggestedTagsStore
        .getSuggestedBookmarkTags$(this.userId)
        .subscribe((tags) => {
          this.autocompleteTags = tags;

          this.filteredTags = this.tagsControl.valueChanges.pipe(
            startWith(null),
            map((tag: string | null) => {
              return tag ? this.filter(tag) : this.autocompleteTags.slice();
            })
          );
        });
    });
  }

  ngOnInit(): void {
    this.isAiRefineEnabled$ = this.featureToggleService.isAiNoteRefineEnabled();
    this.buildForm();
    if (this.isUpdate || this.copyToMine || this.cloneBookmark) {
      this.bookmark$.subscribe((bookmark) => {
        this.bookmark = { ...bookmark };
        if (this.isUpdate) {
          this.bookmarkBeforeEdit = structuredClone(bookmark);
        }
        this.makePublic = this.bookmark.public;
        if (this.copyToMine) {
          this.makePublic = false;
          this.bookmark._id = null;
          this.bookmark.public = false;
          this.verifyExistenceInPersonalBookmarks(bookmark.location);
        }
        if (this.cloneBookmark) {
          this.bookmark._id = null;
          this.makePublic = false;
          this.bookmark.public = false;
          this.bookmark.location = 'CHANGE ME';
        }
        this.bookmarkForm.patchValue(this.bookmark);
        this.bookmarkForm
          .get('publishedOn')
          .patchValue(
            this.datePipe.transform(bookmark.publishedOn, 'yyyy-MM-dd')
          ); // issue setting date otherwise on date field
        mergeFormTags(this.tags, this.bookmark.tags);
        this.bookmarkForm.setControl(
          'copyableFields',
          copyableFieldsForm(bookmark.copyableFields)
        );

        this.tagsControl.setValue(null);
        this.tags.markAsDirty();
        if (!this.protection?.hasInitialSnapshot) {
          this.startProtection();
        }
      });
    } else {
      this.startProtection();
    }

    this.hidePublicCheckbox =
      this.route.snapshot.queryParams.hidePublicCheckbox;
  }

  ngOnDestroy(): void {
    this.protection?.destroy();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Records the initial (blank, prefilled or loaded) form as the
   * change-tracking baseline; eligible blank creates also start drafting.
   *
   * Runs right after `buildForm()` for creates, and after the `bookmark$`
   * patch for edit, clone and copy-to-mine. Prefill metadata that arrives
   * later re-baselines via `afterMetadataPatch`.
   */
  private startProtection(): void {
    // Missing in prototype-based unit tests that bypass dependency injection.
    if (!this.editorProtection) {
      return;
    }
    if (!this.protection) {
      this.protection = this.editorProtection.create<BookmarkDraftSnapshot>({
        type: 'bookmark',
        // The wrapper decides eligibility (no prefill params); the mode flags
        // are rechecked so edits, clones and copies never write drafts.
        draftEligible:
          this.draftEligible &&
          !this.isUpdate &&
          !this.copyToMine &&
          !this.cloneBookmark,
        capture: () => this.captureDraftSnapshot(),
        apply: (snapshot) => this.applyDraftSnapshot(snapshot),
        // Bookmarks are often saved untitled; the URL still identifies them.
        describe: (snapshot) =>
          snapshot.form.name?.trim() || snapshot.form.location,
      });
      this.bookmarkForm.valueChanges
        .pipe(takeUntil(this.destroy$))
        .subscribe(() => this.protection?.notifyChange());
    }
    this.protection.markInitial();
    // The user ID may still be unknown here; the constructor subscription
    // sets the identity later, and drafting starts once both are ready.
    this.protection.setIdentity(this.userId);
  }

  /**
   * Captures the raw editable state used for drafts and change tracking.
   *
   * Uses `getRawValue()` so incomplete input is kept as typed. Read-later,
   * pinned and selected collections are not part of the saved bookmark
   * itself, so they are stored as options.
   */
  private captureDraftSnapshot(): BookmarkDraftSnapshot {
    const raw = this.bookmarkForm.getRawValue();
    return {
      form: {
        name: raw.name ?? '',
        location: raw.location ?? '',
        tags: [...(raw.tags ?? [])],
        publishedOn: raw.publishedOn ?? null,
        sourceCodeURL: raw.sourceCodeURL ?? '',
        description: raw.description ?? '',
        public: !!raw.public,
        language: raw.language ?? null,
        youtubeVideoId: raw.youtubeVideoId ?? null,
        stackoverflowQuestionId: raw.stackoverflowQuestionId ?? null,
        copyableFields: rawCopyableFields(raw.copyableFields),
      },
      options: {
        readLater: !!raw.readLater,
        pinned: !!raw.pinned,
        collectionIds: [...this.selectedCollectionIds],
      },
    };
  }

  /**
   * Applies a restored draft to the form.
   *
   * Bumping `scrapeGeneration` first drops in-flight metadata responses, so
   * they cannot overwrite restored values. Updates suppress events, so no
   * draft write or URL lookup is triggered; arrays are rebuilt because
   * `patchValue` cannot add or remove rows.
   */
  private applyDraftSnapshot(snapshot: BookmarkDraftSnapshot): void {
    const { form, options } = snapshot;
    this.scrapeGeneration++;
    this.bookmarkForm.patchValue(
      {
        name: form.name,
        location: form.location,
        publishedOn: form.publishedOn,
        sourceCodeURL: form.sourceCodeURL,
        description: form.description,
        public: form.public,
        language: form.language,
        youtubeVideoId: form.youtubeVideoId,
        stackoverflowQuestionId: form.stackoverflowQuestionId,
        readLater: options.readLater,
        pinned: options.pinned,
      },
      { emitEvent: false }
    );
    this.tags.clear({ emitEvent: false });
    form.tags.forEach((tag) =>
      this.tags.push(new UntypedFormControl(tag), { emitEvent: false })
    );
    this.tags.updateValueAndValidity({ emitEvent: false });
    this.bookmarkForm.setControl(
      'copyableFields',
      copyableFieldsForm(form.copyableFields),
      { emitEvent: false }
    );
    this.bookmarkForm.markAsDirty();
    // The public checkbox is bound to makePublic, not only to the control.
    this.makePublic = form.public;
    // Collection IDs are restored as stored; they are not revalidated here.
    this.selectedCollectionIds = [...options.collectionIds];
  }

  /**
   * Metadata patches use `emitEvent: false`, so the protection is notified
   * explicitly. Metadata fetched for a prefilled URL (extension, bookmarklet)
   * is part of the initial state while the user hasn't edited anything yet;
   * metadata fetched for a URL the user typed is a normal change.
   *
   * @param wasUnchanged whether the form was unchanged before this patch
   */
  private afterMetadataPatch(initiatedByPrefill: boolean, wasUnchanged: boolean) {
    if (initiatedByPrefill) {
      this.protection?.acceptInitialUpdate(wasUnchanged);
    } else {
      this.protection?.notifyChange();
    }
  }

  /** Must be read before a metadata patch, to pass to `afterMetadataPatch`. */
  private isUnchanged(): boolean {
    return !this.protection?.isChanged();
  }

  buildForm(): void {
    this.bookmarkForm = this.formBuilder.group({
      name: [this.title ? this.title : '', Validators.required],
      location: [this.url ? this.url : '', Validators.required],
      tags: this.formBuilder.array([], [tagsValidator, Validators.required]),
      publishedOn: null,
      sourceCodeURL: '',
      description: [
        this.desc ? this.desc : '',
        textSizeValidator(
          this.maxDescriptionCharacters,
          this.maxDescriptionLines
        ),
      ],
      public: false,
      readLater: false,
      pinned: false,
      language: null,
      youtubeVideoId: null,
      stackoverflowQuestionId: null,
      copyableFields: copyableFieldsForm(),
    });

    if (this.url) {
      this.verifyExistenceInPersonalBookmarks(this.url, true);
    }

    this.onChanges();
  }

  private onChanges() {
    const isNewBookmark =
      !this.isUpdate && !this.copyToMine && !this.cloneBookmark;
    if (isNewBookmark) {
      this.bookmarkForm
        .get('location')
        .valueChanges.pipe(debounceTime(1000), distinctUntilChanged())
        .subscribe((location) => {
          this.verifyExistenceInPersonalBookmarks(location);
        });
    }
  }

  private verifyExistenceInPersonalBookmarks(
    location,
    initiatedByPrefill = false
  ) {
    const generation = this.scrapeGeneration;
    this.personalBookmarksService
      .getPersonalBookmarkByLocation(this.userId, location)
      .subscribe((bookmarks: Bookmark[]) => {
        if (generation !== this.scrapeGeneration) {
          return;
        }
        if (bookmarks.length === 1) {
          this.personalBookmarkPresent = true;
          this.existingPersonalBookmark = bookmarks[0];
        } else if (!this.copyToMine) {
          this.getWebPageInfo(location, initiatedByPrefill);
        }
      });
  }

  private getWebPageInfo(location, initiatedByPrefill = false) {
    const generation = this.scrapeGeneration;
    const isCurrent = () => generation === this.scrapeGeneration;
    this.personalBookmarkPresent = false;
    const youtubeVideoId = this.getYoutubeVideoId(location);
    if (youtubeVideoId) {
      const wasUnchanged = this.isUnchanged();
      this.bookmarkForm
        .get('youtubeVideoId')
        .patchValue(youtubeVideoId, { emitEvent: false });
      this.afterMetadataPatch(initiatedByPrefill, wasUnchanged);
      this.webpageInfoService.getYoutubeVideoData(youtubeVideoId).subscribe(
        (webpageData: WebpageInfo) => {
          if (isCurrent()) {
            this.patchFormAttributesWithWebPageData(
              webpageData,
              initiatedByPrefill
            );
          }
        },
        (error) => {
          console.error(
            `Problems when scraping data for youtube id ${youtubeVideoId}`,
            error
          );
          // fallback to scrape from location
          if (isCurrent()) {
            this.updateFormWithScrapingDataFromLocation(
              location,
              initiatedByPrefill
            );
          }
        }
      );
    } else {
      const stackoverflowQuestionId =
        this.stackoverflowHelper.getStackoverflowQuestionIdFromUrl(location);
      if (stackoverflowQuestionId) {
        const wasUnchanged = this.isUnchanged();
        this.bookmarkForm
          .get('stackoverflowQuestionId')
          .patchValue(stackoverflowQuestionId, { emitEvent: false });
        this.afterMetadataPatch(initiatedByPrefill, wasUnchanged);
        this.webpageInfoService
          .getStackoverflowQuestionData(stackoverflowQuestionId)
          .subscribe(
            (webpageData: WebpageInfo) => {
              if (isCurrent()) {
                this.patchFormAttributesWithWebPageData(
                  webpageData,
                  initiatedByPrefill
                );
              }
            },
            (error) => {
              console.error(
                `Problems when scraping data for stackoverflow id ${stackoverflowQuestionId}`,
                error
              );
              // fallback to scrape from location
              if (isCurrent()) {
                this.updateFormWithScrapingDataFromLocation(
                  location,
                  initiatedByPrefill
                );
              }
            }
          );
      } else {
        // for everything else try to scrape the web page for the location
        this.updateFormWithScrapingDataFromLocation(
          location,
          initiatedByPrefill
        );
      }
    }
  }

  private patchFormAttributesWithWebPageData(
    webpageData,
    initiatedByPrefill = false
  ) {
    const wasUnchanged = this.isUnchanged();
    if (webpageData.title) {
      this.bookmarkForm
        .get('name')
        .patchValue(webpageData.title, { emitEvent: false });
    }
    if (webpageData.publishedOn) {
      this.bookmarkForm
        .get('publishedOn')
        .patchValue(webpageData.publishedOn, { emitEvent: false });
    }
    if (this.desc) {
      // use user selected text if present
      this.bookmarkForm
        .get('description')
        .patchValue(this.desc, { emitEvent: false });
    } else if (webpageData.metaDescription) {
      this.bookmarkForm
        .get('description')
        .patchValue(webpageData.metaDescription, { emitEvent: false });
    }
    if (webpageData.tags) {
      mergeFormTags(this.tags, webpageData.tags);

      this.tagsControl.setValue(null);
      this.tags.markAsDirty();
    }
    this.afterMetadataPatch(initiatedByPrefill, wasUnchanged);
  }

  private updateFormWithScrapingDataFromLocation(
    location,
    initiatedByPrefill = false
  ) {
    if (this.desc) {
      const webpageData: WebpageInfo = {
        title: this.title,
        metaDescription: this.desc,
      };
      this.patchFormAttributesWithWebPageData(webpageData, initiatedByPrefill);
    } else {
      // go try to scrape for description and title if user did not select any text
      const generation = this.scrapeGeneration;
      this.webpageInfoService.getScrapingData(location).subscribe(
        (webpageData: WebpageInfo) => {
          if (generation === this.scrapeGeneration) {
            this.patchFormAttributesWithWebPageData(
              webpageData,
              initiatedByPrefill
            );
          }
        },
        (error) => {
          console.error(
            `Problems when scraping data for location ${location}`,
            error
          );
        }
      );
    }
  }

  private getYoutubeVideoId(bookmarkUrl): string {
    let youtubeVideoId = null;
    if (bookmarkUrl.startsWith('https://youtu.be/')) {
      youtubeVideoId = bookmarkUrl.split('/').pop();
    } else if (bookmarkUrl.startsWith('https://www.youtube.com/watch')) {
      youtubeVideoId = bookmarkUrl.split('v=')[1];
      const ampersandPosition = youtubeVideoId.indexOf('&');
      if (ampersandPosition !== -1) {
        youtubeVideoId = youtubeVideoId.substring(0, ampersandPosition);
      }
    }

    return youtubeVideoId;
  }

  addTag(event: MatChipInputEvent): void {
    const input = event.input;
    const value = event.value;

    // Add our tag (avoid double adding in angular material 9 see - https://stackoverflow.com/questions/52608700/angular-material-mat-chips-autocomplete-bug-matchipinputtokenend-executed-befo)
    if ((value || '').trim() && !this.autocompleteTagsOptionActivated) {
      mergeFormTags(this.tags, [value]);
    }

    // Reset the input value
    if (input) {
      input.value = '';
    }

    this.tagsControl.setValue(null);
    this.tags.markAsDirty();
  }

  optionActivated($event: MatAutocompleteActivatedEvent) {
    if ($event.option) {
      this.autocompleteTagsOptionActivated = true;
    }
  }

  selectedTag(event: MatAutocompleteSelectedEvent): void {
    mergeFormTags(this.tags, [event.option.viewValue]);
    this.tagInput.nativeElement.value = '';
    this.tagsControl.setValue(null);
    this.autocompleteTagsOptionActivated = false;
  }

  removeTagByIndex(index: number): void {
    const tags = this.bookmarkForm.get('tags') as UntypedFormArray;

    if (index >= 0) {
      tags.removeAt(index);
    }
    this.tags.markAsDirty();
  }

  filter(name: string) {
    return this.autocompleteTags.filter(
      (tag) => tag.toLowerCase().indexOf(name.toLowerCase()) === 0
    );
  }

  get copyableFields(): ReturnType<typeof copyableFieldsForm> {
    return this.bookmarkForm.get('copyableFields') as ReturnType<
      typeof copyableFieldsForm
    >;
  }

  /** Ctrl/Cmd+Enter: the same as Save, only when Save is enabled. */
  saveWithShortcut(event: Event, form: FormGroupDirective): void {
    submitFormOnShortcut(
      event,
      form,
      this.bookmarkForm.valid && !this.personalBookmarkPresent
    );
  }

  /** Escape while editing an existing bookmark: the same as Cancel. */
  @HostListener('window:keydown.escape', ['$event'])
  leaveWithEscape(event: Event): void {
    if (
      this.isUpdate &&
      shouldLeaveFormOnEscape(event, this.publicBookmarkPresentDialog)
    ) {
      this.cancelUpdate();
    }
  }

  saveBookmark(bookmark: Bookmark) {
    if (this.bookmarkForm.invalid) {
      this.bookmarkForm.markAllAsTouched();
      return;
    }
    bookmark.tags = normalizeTags(this.tags.getRawValue());
    bookmark.copyableFields = copyableFieldsValue(this.copyableFields);
    if (this.isUpdate) {
      this.updateBookmark(bookmark);
    } else if (this.copyToMine || this.cloneBookmark) {
      this.copyBookmarkToMine(bookmark);
    } else {
      this.createBookmark(bookmark);
    }
  }

  updateBookmark(bookmark: Bookmark): void {
    bookmark.descriptionHtml = this.markdownService.toHtml(
      bookmark.description
    );
    const now = new Date();
    bookmark.updatedAt = now;
    bookmark.lastAccessedAt = now;
    bookmark.userId = this.bookmark.userId;
    bookmark.userDisplayName = this.bookmark.userDisplayName;
    bookmark._id = this.bookmark._id;

    const updateAsAdmin =
      this.keycloakService.isUserInRole('ROLE_ADMIN') &&
      bookmark.userId !== this.userId;
    if (updateAsAdmin) {
      this.adminService.updateBookmark(bookmark).subscribe(
        () => {
          this.protection?.markSaved();
          this.navigateToHomePageHistoryTab();
        },
        () => this.navigateToHomePageHistoryTab() // TODO add error handling - popover
      );
    } else {
      this.personalBookmarksService
        .updateBookmark(bookmark, !!this.bookmark.public)
        .pipe(
          tap(() => this.protection?.markSaved()),
          concatMap((updatedBookmark) =>
            this.userDataStore.updateUserDataHistory$(updatedBookmark)
          )
        )
        .subscribe(
          // the details page shows the result and the restore action; Back
          // returns to where the edit started, not to the editor
          () =>
            this.navigateToBookmarkDetails(bookmark, {
              replaceUrl: true,
              undoLastSave: this.bookmarkBeforeEdit,
            }),
          (response) => {
            if (isEntryNotPublic(response)) {
              this.onMadePrivateMeanwhile();
              return;
            }
            const iziToastSettings: IziToastSettings = {
              title: `Error when updating ${bookmark.name}`,
              messageLineHeight: '5',
              timeout: false,
              message: response.message + ' ' + response?.validationErrors,
            };
            iziToast.error(iziToastSettings);
            this.navigateToHomePageHistoryTab();
          } // TODO add error handling - popover}
        );
    }
  }

  /** Keeps the edits; the form now shows the bookmark and any notice as private. */
  private onMadePrivateMeanwhile(): void {
    this.bookmark = { ...this.bookmark, public: false };
    this.bookmarkBeforeEdit = { ...this.bookmarkBeforeEdit, public: false };
    this.makePublic = false;
    this.bookmarkForm.patchValue({ public: false });
    showNotSavedNowPrivate();
  }

  openAddToCollectionDialog(): void {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.width = '420px';
    dialogConfig.data = {
      resourceType: 'bookmark' as const,
      userId: this.userId as unknown as string,
    };

    const dialogRef = this.publicBookmarkPresentDialog.open(
      AddToCollectionDialogComponent,
      dialogConfig
    );
    dialogRef.afterClosed().subscribe((selectedIds: string[] | undefined) => {
      if (selectedIds) {
        this.selectedCollectionIds = selectedIds;
        this.protection?.notifyChange();
      }
    });
  }

  /** After resource is saved, add it to each selected collection */
  private addToSelectedCollections(resourceId: string): void {
    if (this.selectedCollectionIds.length === 0) {
      return;
    }
    const ids = [...this.selectedCollectionIds];
    this.selectedCollectionIds = [];
    ids.forEach((collectionId) => {
      this.personalCollectionsService
        .addItemToCollection(
          this.userId as unknown as string,
          collectionId,
          resourceId,
          'bookmark'
        )
        .subscribe();
    });
  }

  navigateToHomePageHistoryTab(): void {
    this.router.navigate(['/history']);
  }

  private createBookmark(bookmark: Bookmark) {
    const newBookmark: Bookmark = {
      type: 'bookmark',
      name: bookmark.name,
      location: bookmark.location,
      language: bookmark.language,
      tags: bookmark.tags,
      initiator: this.initiator,
      publishedOn: bookmark.publishedOn,
      sourceCodeURL: bookmark.sourceCodeURL,
      description: bookmark.description,
      copyableFields: bookmark.copyableFields,
      descriptionHtml: this.markdownService.toHtml(bookmark.description),
      userId: this.userId,
      userDisplayName: this.userData.profile.displayName,
      public: bookmark.public,
      lastAccessedAt: new Date(),
      likeCount: 0,
    };

    if (bookmark.youtubeVideoId) {
      newBookmark.youtubeVideoId = bookmark.youtubeVideoId;
    }

    if (bookmark.stackoverflowQuestionId) {
      newBookmark.stackoverflowQuestionId = bookmark.stackoverflowQuestionId;
    }

    this.personalBookmarksService
      .createBookmark(this.userId, newBookmark)
      .subscribe(
        (response) => {
          const headers = response.headers;
          // get the bookmark id, which lies in the "location" response header
          const lastSlashIndex = headers.get('location').lastIndexOf('/');
          const newBookmarkId = headers
            .get('location')
            .substring(lastSlashIndex + 1);
          newBookmark._id = newBookmarkId;
          this.protection?.markSaved();

          this.myBookmarksStore.addToLastCreated(bookmark);

          if (bookmark.public) {
            this.publicBookmarksStore.addBookmarkToPublicStore(newBookmark);
          }

          const readLater = this.bookmarkForm.controls['readLater'].value;
          const pinned = this.bookmarkForm.controls['pinned'].value;
          this.userDataStore
            .updateHistoryReadLaterAndPinned$(newBookmark, readLater, pinned)
            .subscribe(() => {
              this.publishInUserDataStores(newBookmark, readLater, pinned);
              this.addToSelectedCollections(newBookmarkId);
              this.navigateToBookmarkDetails(newBookmark);
            });
        },
        (error: HttpResponse<any>) => {
          this.errorService.handleError(error.body.json());
          return observableThrowError(error.body.json());
        }
      );
  }

  navigateToBookmarkDetails(
    bookmark: Bookmark,
    {
      replaceUrl = false,
      undoLastSave,
    }: { replaceUrl?: boolean; undoLastSave?: Bookmark } = {}
  ): void {
    const link = [`./my-bookmarks/${bookmark._id}/details`];
    this.router.navigate(link, {
      state: { bookmark: bookmark, [UNDO_LAST_SAVE_STATE_KEY]: undoLastSave },
      queryParams: { popup: this.popup },
      replaceUrl,
    });
  }

  private publishInUserDataStores(bookmark: Bookmark, readLater, pinned) {
    this.userdataHistoryStore.updateHistoryStore(bookmark);
    if (readLater) {
      this.userDataReadLaterStore.publishReadLaterAfterCreation(bookmark);
    }
    if (pinned) {
      this.userDataPinnedStore.publishPinnedAfterCreation(bookmark);
    }
  }

  onClickMakePublic(checkboxValue) {
    if (checkboxValue) {
      const location: string = this.bookmarkForm.controls['location'].value;
      this.publicBookmarksService
        .getPublicBookmarkByLocation(location)
        .subscribe((bookmarksForLocation) => {
          if (bookmarksForLocation.length === 0) {
            this.makePublic = true;
            this.bookmarkForm.controls['language'].setValue('en');
          } else {
            this.openPublicBookmarkPresentDialog(bookmarksForLocation[0]);
          }
        });
    } else {
      this.makePublic = false;
      this.bookmarkForm.controls['language'].setValue(null);
    }
  }

  openPublicBookmarkPresentDialog(bookmark: Bookmark) {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.disableClose = true;
    dialogConfig.autoFocus = true;
    dialogConfig.data = {
      bookmark: bookmark,
    };

    const dialogRef = this.publicBookmarkPresentDialog.open(
      PublicBookmarkPresentDialogComponent,
      dialogConfig
    );
    dialogRef.afterClosed().subscribe((data) => {
      if (data === 'LIKE_BOOKMARK') {
        this.likeExistingPublicBookmak(bookmark);
      }
      this.makePublic = false;
      this.bookmarkForm.patchValue({
        public: false,
      });
    });
  }

  likeExistingPublicBookmak(bookmark: Bookmark): void {
    this.userDataStore.getUserData$().subscribe((userData) => {
      if (userData.likes.indexOf(bookmark._id) === -1) {
        this.userDataStore.likeBookmark(bookmark);
      }
    });
  }

  /**
   * Open the AI refine prompt dialog, then the result comparison dialog,
   * then apply accepted changes to the form.
   */
  refineBookmarkWithAi(): void {
    const DEFAULT_INSTRUCTIONS = `You are a helpful assistant that refines bookmark metadata.
Given a bookmark's URL, name, tags, and description:
1. If the URL page content is provided, create a concise summary as the description.
2. ${AI_TAG_GUIDANCE}
3. Suggest a better bookmark name if the current one could be improved.`;

    const dialogConfig = new MatDialogConfig();
    dialogConfig.width = '700px';
    dialogConfig.maxHeight = '90vh';
    dialogConfig.disableClose = true;
    dialogConfig.data = {
      userId: this.userId,
      name: this.bookmarkForm.get('name').value || '',
      location: this.bookmarkForm.get('location').value || '',
      tags: this.bookmarkForm.get('tags').value || [],
      description: this.bookmarkForm.get('description').value || '',
      defaultPrompt: DEFAULT_INSTRUCTIONS,
    };

    const dialogRef = this.publicBookmarkPresentDialog.open(
      AiRefineBookmarkDialogComponent,
      dialogConfig
    );

    dialogRef
      .afterClosed()
      .subscribe((result: AiRefineBookmarkDialogResult | undefined) => {
        if (!result) {
          return;
        }

        this.isRefining = true;

        const resultDialogConfig = new MatDialogConfig();
        resultDialogConfig.width = '95vw';
        resultDialogConfig.maxHeight = '95vh';
        resultDialogConfig.disableClose = true;
        resultDialogConfig.data = {
          resourceType: 'bookmark' as const,
          originalTitle: this.bookmarkForm.get('name').value || '',
          originalContent: this.bookmarkForm.get('description').value || '',
          originalTags: this.bookmarkForm.get('tags').value || [],
          refinedTitle: result.refinedName,
          refinedContent: result.refinedDescription,
          suggestedTags: result.suggestedTags,
          pageReachable: result.pageReachable,
        };

        const resultDialogRef = this.publicBookmarkPresentDialog.open(
          AiRefineResultDialogComponent,
          resultDialogConfig
        );

        resultDialogRef
          .afterClosed()
          .subscribe((accepted: AiRefineAcceptedChanges | null) => {
            this.isRefining = false;
            if (!accepted) {
              return;
            }

            if (accepted.content) {
              this.bookmarkForm
                .get('description')
                .patchValue(accepted.content, { emitEvent: false });
              this.bookmarkForm.get('description').markAsDirty();
            }

            if (
              accepted.title &&
              accepted.title !== this.bookmarkForm.get('name').value
            ) {
              this.bookmarkForm
                .get('name')
                .patchValue(accepted.title, { emitEvent: false });
              this.bookmarkForm.get('name').markAsDirty();
            }

            if (accepted.tags && accepted.tags.length > 0) {
              mergeFormTags(this.tags, accepted.tags);
            }
            this.protection?.notifyChange();
          });
      });
  }

  get tags() {
    return <UntypedFormArray>this.bookmarkForm.get('tags');
  }

  get description() {
    return this.bookmarkForm.get('description');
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

  toggleFullScreen(part: HTMLElement): void {
    if (!this.isNativeFullscreenEnabled()) {
      return;
    }

    // If THIS element is already the fullscreen element, exit; otherwise request fullscreen for it.
    if (this.getActiveFullscreenElement() === part) {
      this.exitNativeFullscreen();
    } else {
      this.fullscreenEl = part;
      this.requestNativeFullscreen(part);
    }
  }

  @HostListener('document:fullscreenchange')
  @HostListener('document:webkitfullscreenchange')
  fullscreenChangeHandler(): void {
    if (this.isNativeFullscreenEnabled()) {
      this.isFullScreen =
        !!this.getActiveFullscreenElement() &&
        this.getActiveFullscreenElement() === this.fullscreenEl;
      if (!this.getActiveFullscreenElement()) {
        this.fullscreenEl = null;
      }
    }
  }

  private copyBookmarkToMine(bookmark: Bookmark) {
    bookmark.descriptionHtml = this.markdownService.toHtml(
      bookmark.description
    );
    const now = new Date();
    bookmark.updatedAt = now;
    bookmark.lastAccessedAt = now;
    bookmark.userId = this.userId;
    bookmark.userDisplayName = this.userData.profile.displayName;

    this.personalBookmarksService
      .createBookmark(this.userId, bookmark)
      .subscribe(
        (response) => {
          const headers = response.headers;
          // get the bookmark id, which lies in the "location" response header
          const lastSlashIndex = headers.get('location').lastIndexOf('/');
          const newBookmarkId = headers
            .get('location')
            .substring(lastSlashIndex + 1);
          bookmark._id = newBookmarkId;
          this.protection?.markSaved();

          this.myBookmarksStore.addToLastCreated(bookmark);

          const readLater = this.bookmarkForm.controls['readLater'].value;
          const pinned = this.bookmarkForm.controls['pinned'].value;
          this.userDataStore
            .updateHistoryReadLaterAndPinned$(bookmark, readLater, pinned)
            .subscribe(() => {
              this.publishInUserDataStores(bookmark, readLater, pinned);
              this.addToSelectedCollections(newBookmarkId);
              this.navigateToHomePageHistoryTab();
            });
        },
        (error: HttpResponse<any>) => {
          this.errorService.handleError(error.body.json());
          return observableThrowError(error.body.json());
        }
      );
  }

  editExistingBookmark(): void {
    const link = [`./my-bookmarks/${this.existingPersonalBookmark._id}/edit`];
    this.router.navigate(link, {
      state: { bookmark: this.existingPersonalBookmark },
    });
  }

  /**
   * Cancel: a changed new bookmark asks to discard it (and its draft) first;
   * other cases leave and rely on the unsaved-changes guard or popup prompt.
   */
  cancelUpdate() {
    confirmCancel(
      this.protection,
      this.publicBookmarkPresentDialog,
      'bookmark'
    ).subscribe((leave) => {
      if (!leave) {
        return;
      }
      if (this.popup) {
        window.close();
      } else {
        this._location.back();
      }
    });
  }
}
