import { UNDO_LAST_SAVE_STATE_KEY } from '../../shared/undo-last-save/undo-last-save';
import { map, startWith, switchMap, takeUntil } from 'rxjs/operators';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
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
import { COMMA, ENTER, SPACE } from '@angular/cdk/keycodes';
import { combineLatest, Observable, Subject } from 'rxjs';
import { languages } from '../../shared/constants/language-options';
import { tagsValidator } from '../../shared/directive/tags-validation.directive';
import {
  AI_TAG_GUIDANCE,
  MAX_TAGS,
  mergeFormTags,
  normalizeTags,
} from '../../shared/tags/tag-policy';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { UserDataStore } from '../../core/user/userdata.store';
import { Logger } from '../../core/logger.service';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { ErrorService } from '../../core/error/error.service';
import { UserDataService } from '../../core/user-data.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { SuggestedTagsStore } from '../../core/user/suggested-tags.store';
import { MyBookmarksStore } from '../../core/user/my-bookmarks.store';
import { AdminService } from '../../core/admin/admin.service';
import { WebpageInfoService } from '../../core/webpage-info/webpage-info.service';
import { UserDataHistoryStore } from '../../core/user/userdata.history.store';
import { UserDataReadLaterStore } from '../../core/user/userdata.readlater.store';
import { UserData } from '../../core/model/user-data';
import { Location, NgClass, AsyncPipe, NgTemplateOutlet } from '@angular/common';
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
import {
  MatAutocompleteActivatedEvent,
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
  MatAutocomplete,
  MatOption,
} from '@angular/material/autocomplete';
import { Note } from '../../core/model/note';
import { isEntryNotPublic, showNotSavedNowPrivate } from '../../core/entry-not-public';
import { OwnerModerationNoticeComponent } from '../../shared/owner-moderation-notice/owner-moderation-notice.component';
import { PersonalNotesService } from '../../core/personal-notes.service';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { DeleteResourceDialogComponent } from '../../shared/dialog/delete-bookmark-dialog/delete-resource-dialog.component';
import { ScrollStrategy, ScrollStrategyOptions } from '@angular/cdk/overlay';
import { DeleteNotificationService } from '../../core/notifications/delete-notification.service';
import { AddToCollectionDialogComponent } from '../../shared/add-to-collection-dialog/add-to-collection-dialog.component';
import { NotePreviewDialogComponent } from './note-preview-dialog/note-preview-dialog.component';
import {
  AiRefineDialogComponent,
  AiRefineDialogResult,
} from './ai-refine-dialog/ai-refine-dialog.component';
import {
  AiRefineResultDialogComponent,
  AiRefineAcceptedChanges,
} from './ai-refine-result-dialog/ai-refine-result-dialog.component';
import { PersonalCollectionsService } from '../../core/personal-collections.service';
import { FeatureToggleService } from '../../core/feature-toggle.service';
import { MatFormField, MatHint, MatError } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { CopyableFieldsEditorComponent } from '../../shared/copyable-fields/copyable-fields-editor.component';
import { copyableFieldsForm, copyableFieldsValue } from '../../shared/copyable-fields/copyable-fields.form';
import { EditorProtectionRegistry } from '../../core/editor-protection/editor-protection.registry';
import { AuthoringProtection } from '../../core/editor-protection/authoring-protection';
import { confirmCancel } from '../../core/editor-protection/confirm-cancel';
import {
  shouldLeaveFormOnEscape,
  submitFormOnShortcut,
} from '../../core/shortcut/form-shortcuts.util';
import { NoteDraftSnapshot, rawCopyableFields } from '../../core/model/entry-draft';
import { DraftRecoveryBannerComponent } from '../../shared/draft-recovery/draft-recovery-banner.component';
import {
  hasMarkdownExtension,
  parseMarkdownFile,
} from '../../shared/markdown-import/markdown-import';

@Component({
  selector: 'app-note-editor',
  templateUrl: './note-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OwnerModerationNoticeComponent,
    CopyableFieldsEditorComponent,
    DraftRecoveryBannerComponent,
    NgTemplateOutlet,
    NgClass,
    FormsModule,
    ReactiveFormsModule,
    MatFormField,
    MatChipGrid,
    MatChipRow,
    MatIcon,
    MatChipRemove,
    MatChipInput,
    MatAutocompleteTrigger,
    MatHint,
    MatAutocomplete,
    MatOption,
    MatError,
    AsyncPipe,
  ],
})
export class NoteEditorComponent implements OnInit, OnDestroy, OnChanges {
  readonly maxTags = MAX_TAGS;
  noteForm: UntypedFormGroup;
  userId = null;
  private userData: UserData;

  // chips
  removable = true;
  addOnBlur = true;

  autocompleteTagsOptionActivated = false;

  // Enter, comma, space
  separatorKeysCodes = [ENTER, COMMA, SPACE];

  languages = languages;

  autocompleteTags = [];

  tagsControl = new UntypedFormControl();

  filteredTags: Observable<any[]>;

  readonly maxNumberOfCharacters = 100000;

  // --- Notebook upload state ---
  /** Whether a notebook file has been loaded (switches UI from textarea to notebook indicator) */
  isNotebookMode = false;
  /** Name of the uploaded .ipynb file (shown in the UI) */
  notebookFileName = '';
  /** Raw .ipynb JSON string to be stored in notebookContent */
  notebookRawJson = '';

  // --- Markdown file upload state ---
  /** Why the last Markdown file was rejected; empty when it wasn't. */
  markdownUploadError = '';
  /** Non-blocking notes about the last imported Markdown file. */
  markdownImportNotices: string[] = [];

  /** When true, after saving the dialog to add to collection is opened */
  selectedCollectionIds: string[] = [];

  /** Whether the AI note refine feature is enabled for the current user */
  isAiNoteRefineEnabled$: Observable<boolean>;
  /** Whether an AI refine request is in progress (shows loader on button) */
  isRefining = false;
  isFullScreen = false;
  private fullscreenEl: HTMLElement | null = null;

  @Input()
  title; // value of "title" query parameter if present

  @Input()
  passedContent = ''; // value of "title" query parameter if present

  @Input()
  isEditMode = false;

  @ViewChild('tagInput', { static: false })
  tagInput: ElementRef;

  @Input()
  note: Note;
  /** The note as loaded, for "Undo last save" after an update. */
  private noteBeforeEdit: Note | undefined;

  @Input()
  cloneNote = false;

  @Input()
  copyToMine = false;

  @Input()
  initiator: string;

  @Input()
  reference = '';

  /** Tags pre-populated from IDE extension params (e.g. language tag + 'code-snippet') */
  @Input()
  passedTags: string[] = [];

  /** Origin metadata from IDE extensions */
  @Input()
  originLocation: string;

  @Input()
  originFile: string;

  @Input()
  originProject: string;

  @Input()
  originWorkspace: string;

  /** Set by the create wrapper for blank-start creates only. */
  @Input()
  draftEligible = false;

  /** Change tracking and create-draft session for this editor visit. */
  protection: AuthoringProtection<NoteDraftSnapshot> | undefined;
  private protectedForm: UntypedFormGroup | null = null;
  private readonly editorProtection = inject(EditorProtectionRegistry, {
    optional: true,
  });

  scrollStrategy: ScrollStrategy;

  private destroy$: Subject<void> = new Subject<void>();

  constructor(
    private formBuilder: UntypedFormBuilder,
    private userDataService: UserDataService,
    private markdownService: MarkdownService,
    private personalNotesService: PersonalNotesService,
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
    private _location: Location,
    private logger: Logger,
    private router: Router,
    private route: ActivatedRoute,
    private errorService: ErrorService,
    private readonly scrollStrategyOptions: ScrollStrategyOptions,
    private deleteDialog: MatDialog,
    private deleteNotificationService: DeleteNotificationService,
    private personalCollectionsService: PersonalCollectionsService,
    private featureToggleService: FeatureToggleService,
    private cd: ChangeDetectorRef
  ) {
    combineLatest([
      this.userInfoStore.getUserId$(),
      this.userDataStore.getUserData$(),
    ])
      .pipe(
        takeUntil(this.destroy$),
        switchMap(([userId, userData]) => {
          this.userId = userId;
          this.userData = userData;
          this.protection?.setIdentity(userId);
          return this.personalNotesService.getSuggestedNoteTags(this.userId);
        })
      )
      .subscribe((tags) => {
        this.autocompleteTags = tags;
        this.filteredTags = this.tagsControl.valueChanges.pipe(
          startWith(null),
          map((tag: string | null) => {
            return tag ? this.filter(tag) : this.autocompleteTags.slice();
          })
        );
      });

    this.scrollStrategy = this.scrollStrategyOptions.noop();
  }

  ngOnInit(): void {
    this.isAiNoteRefineEnabled$ =
      this.featureToggleService.isAiNoteRefineEnabled();

    if (!this.isEditMode && !this.cloneNote && !this.copyToMine) {
      this.buildForm();
      this.startProtection();
    }
  }

  buildForm(): void {
    this.noteForm = this.formBuilder.group({
      title: [this.title ? this.title : '', Validators.required],
      reference: this.reference,
      tags: this.formBuilder.array([], [tagsValidator, Validators.required]),
      content: [
        this.passedContent,
        textSizeValidator(this.maxNumberOfCharacters),
      ],
      public: false,
      copyableFields: copyableFieldsForm(),
      // Name of the uploaded .md/.ipynb file; '' means none
      sourceFileName: '',
    });

    // Pre-populate tags passed from IDE extensions
    if (this.passedTags && this.passedTags.length > 0) {
      mergeFormTags(this.tags, this.passedTags);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.noteForm) {
      this.buildForm();
    }
    if (this.note && this.isEditMode && changes['note']) {
      this.noteBeforeEdit = structuredClone(this.note);
    }
    if (this.note && (this.isEditMode || this.cloneNote || this.copyToMine)) {
      this.noteForm.patchValue({
        // copy-to-mine keeps the original title; only clones get a prefix
        title:
          this.cloneNote && !this.copyToMine
            ? `CLONE - ${this.note.title}`
            : this.note.title,
        content: this.note.content,
        reference: this.note.reference,
        // cloned and copy-to-mine notes are always private
        public: this.cloneNote || this.copyToMine ? false : !!this.note.public,
        sourceFileName: this.note.sourceFileName ?? '',
      });
      mergeFormTags(this.tags, this.note.tags);
      this.noteForm.setControl('copyableFields', copyableFieldsForm(this.note.copyableFields));

      // Restore notebook mode if editing/cloning a notebook note
      if (this.note.contentType === 'notebook' && this.note.notebookContent) {
        this.isNotebookMode = true;
        this.notebookRawJson = this.note.notebookContent;
        this.notebookFileName =
          this.note.sourceFileName || this.note.title + '.ipynb';
      }

      this.tagsControl.setValue(null);
      this.tags.markAsDirty();
      if (changes['note'] && !this.protection?.hasInitialSnapshot) {
        this.startProtection();
      }
    }
  }

  ngOnDestroy(): void {
    this.protection?.destroy();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Records the loaded or blank initial form as the change-tracking baseline
   * and starts the draft session for eligible blank-start creates.
   *
   * Called once the initial content has settled: from `ngOnInit` for creates,
   * and from `ngOnChanges` after the loaded note was patched for edit, clone
   * and copy-to-mine. Calling it again only re-baselines the existing
   * protection, so it is never registered twice.
   */
  private startProtection(): void {
    // Missing in prototype-based unit tests that bypass dependency injection.
    if (!this.editorProtection) {
      return;
    }
    if (!this.protection) {
      this.protection = this.editorProtection.create<NoteDraftSnapshot>({
        type: 'note',
        // The wrapper decides eligibility (no prefill params); the mode flags
        // are rechecked so edits, clones and copies never write drafts.
        draftEligible:
          this.draftEligible &&
          !this.isEditMode &&
          !this.cloneNote &&
          !this.copyToMine,
        capture: () => this.captureDraftSnapshot(),
        apply: (snapshot) => this.applyDraftSnapshot(snapshot),
        describe: (snapshot) => snapshot.form.title,
        // Notebook content is not part of drafts, but uploading or removing
        // a notebook must still count as an unsaved change for the guard.
        trackExtra: () => ({
          notebook: this.isNotebookMode ? this.notebookRawJson : null,
        }),
      });
    }
    this.bindProtectionToForm();
    this.protection.markInitial();
    // The user ID may still be unknown here; the constructor subscription
    // sets the identity later, and drafting starts once both are ready.
    this.protection.setIdentity(this.userId);
  }

  /**
   * Forwards value changes of the current form instance to the protection.
   *
   * `buildForm()` can run more than once (in `ngOnChanges` and `ngOnInit`),
   * replacing `noteForm`. Each new instance is subscribed once, and changes
   * of a replaced instance are ignored so they cannot trigger draft writes.
   */
  private bindProtectionToForm(): void {
    if (!this.protection || this.protectedForm === this.noteForm) {
      return;
    }
    this.protectedForm = this.noteForm;
    const form = this.noteForm;
    form.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => {
      if (this.noteForm === form) {
        this.protection?.notifyChange();
      }
    });
  }

  /**
   * Captures the raw editable state used for drafts and change tracking.
   *
   * Uses `getRawValue()` so disabled controls and invalid input are kept as
   * typed; normalization only happens on save. Missing values fall back to
   * empty defaults so equal forms always produce equal snapshots. Selected
   * collections live outside the form and are stored as options.
   */
  private captureDraftSnapshot(): NoteDraftSnapshot {
    const raw = this.noteForm.getRawValue();
    return {
      form: {
        title: raw.title ?? '',
        reference: raw.reference ?? '',
        tags: [...(raw.tags ?? [])],
        content: raw.content ?? '',
        public: !!raw.public,
        copyableFields: rawCopyableFields(raw.copyableFields),
        sourceFileName: raw.sourceFileName ?? '',
      },
      options: { collectionIds: [...this.selectedCollectionIds] },
    };
  }

  /**
   * Applies a restored draft to the form.
   *
   * All updates suppress events, so restoring does not schedule a draft
   * write; the protection records the restored state as already written.
   * Form arrays are rebuilt rather than patched, because `patchValue` cannot
   * add or remove tag and copyable-field rows.
   */
  private applyDraftSnapshot(snapshot: NoteDraftSnapshot): void {
    const { form, options } = snapshot;
    this.noteForm.patchValue(
      {
        title: form.title,
        reference: form.reference,
        content: form.content,
        public: form.public,
        // Drafts saved before source file names existed have none
        sourceFileName: form.sourceFileName ?? '',
      },
      { emitEvent: false }
    );
    this.tags.clear({ emitEvent: false });
    form.tags.forEach((tag) =>
      this.tags.push(new UntypedFormControl(tag), { emitEvent: false })
    );
    // Recompute tag validity for the final, rebuilt array.
    this.tags.updateValueAndValidity({ emitEvent: false });
    this.noteForm.setControl(
      'copyableFields',
      copyableFieldsForm(form.copyableFields),
      { emitEvent: false }
    );
    // Show validation messages for restored input, as for typed input.
    this.noteForm.markAsDirty();
    // Collection IDs are restored as stored; they are not revalidated here.
    this.selectedCollectionIds = [...options.collectionIds];
    // Suppressed events don't trigger change detection on their own.
    this.cd.markForCheck();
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
    const tags = this.noteForm.get('tags') as UntypedFormArray;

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

  /** Ctrl/Cmd+Enter: the same as Save, only when Save is enabled. */
  saveWithShortcut(event: Event, form: FormGroupDirective): void {
    submitFormOnShortcut(event, form, this.noteForm.valid);
  }

  /** Escape while editing an existing note: the same as Cancel. */
  @HostListener('window:keydown.escape', ['$event'])
  leaveWithEscape(event: Event): void {
    if (this.isEditMode && shouldLeaveFormOnEscape(event, this.deleteDialog)) {
      this.cancelUpdate();
    }
  }

  saveNote(note: Note) {
    // Validate content is not empty before proceeding
    const contentControl = this.noteForm.get('content');
    if (!contentControl.value || !contentControl.value.trim()) {
      contentControl.setErrors({ required: true });
      contentControl.markAsTouched();
      contentControl.markAsDirty();
      return;
    }

    if (this.noteForm.invalid) {
      this.noteForm.markAllAsTouched();
      return;
    }
    note.tags = normalizeTags(this.tags.getRawValue());
    note.copyableFields = copyableFieldsValue(this.copyableFields);
    if (this.note?.origin) note.origin = { ...this.note.origin };

    // Attach notebook fields before saving
    if (this.isNotebookMode) {
      note.contentType = 'notebook';
      note.notebookContent = this.notebookRawJson;
    } else {
      note.contentType = 'markdown';
    }

    if (this.isEditMode) {
      this.updateNote(note);
    } else if (this.cloneNote) {
      this.cloneNoteFunction(note);
    } else {
      this.createNote(note);
    }
  }

  openAddToCollectionDialog(): void {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.width = '420px';
    dialogConfig.data = {
      resourceType: 'note' as const,
      userId: this.userId as unknown as string,
    };

    const dialogRef = this.deleteDialog.open(
      AddToCollectionDialogComponent,
      dialogConfig
    );
    dialogRef.afterClosed().subscribe((selectedIds: string[] | undefined) => {
      if (selectedIds) {
        this.selectedCollectionIds = selectedIds;
        this.protection?.notifyChange();
        this.cd.markForCheck();
      }
    });
  }

  /**
   * Open a dialog showing the rendered markdown preview of the note content.
   */
  openPreview(): void {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.width = '95vw';
    dialogConfig.maxHeight = '90vh';
    dialogConfig.data = {
      title: this.noteForm.get('title').value || 'Untitled',
      content: this.noteForm.get('content').value || '',
      contentType: this.isNotebookMode ? 'notebook' : 'markdown',
      notebookContent: this.isNotebookMode ? this.notebookRawJson : undefined,
    };

    this.deleteDialog.open(NotePreviewDialogComponent, dialogConfig);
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
    this.cd.markForCheck();
  }

  /**
   * Open a dialog where the user can review and customize the AI system prompt,
   * then trigger the AI refine. On success, patches the form with the result.
   */
  refineWithAi(): void {
    if (this.isNotebookMode) {
      return;
    }

    const DEFAULT_INSTRUCTIONS = `You are a helpful assistant that refines markdown notes.
Given a note's title, content, tags, and optional reference URL, you should:
1. Polish the content for grammar, clarity, and structure while preserving the original meaning and markdown formatting.
2. ${AI_TAG_GUIDANCE}
3. Suggest a better title if the current one could be improved.`;

    const dialogConfig = new MatDialogConfig();
    dialogConfig.width = '700px';
    dialogConfig.maxHeight = '90vh';
    dialogConfig.disableClose = true;
    dialogConfig.data = {
      userId: this.userId,
      title: this.noteForm.get('title').value || '',
      content: this.noteForm.get('content').value || '',
      tags: this.noteForm.get('tags').value || [],
      reference: this.noteForm.get('reference').value || '',
      defaultPrompt: DEFAULT_INSTRUCTIONS,
    };

    const dialogRef = this.deleteDialog.open(
      AiRefineDialogComponent,
      dialogConfig
    );

    dialogRef
      .afterClosed()
      .subscribe((result: AiRefineDialogResult | undefined) => {
        if (!result) {
          return; // user cancelled
        }

        this.isRefining = true;
        this.cd.markForCheck();

        // Open the result comparison dialog
        this.openRefineResultDialog({
          resourceType: 'note',
          originalTitle: this.noteForm.get('title').value || '',
          originalContent: this.noteForm.get('content').value || '',
          originalTags: this.noteForm.get('tags').value || [],
          refinedTitle: result.suggestedTitle,
          refinedContent: result.refinedContent,
          suggestedTags: result.suggestedTags,
        });

        this.isRefining = false;
        this.cd.markForCheck();
      });
  }

  /**
   * Open a dialog showing the before/after comparison of AI-refined content,
   * letting the user choose which changes to apply.
   */
  private openRefineResultDialog(data: {
    resourceType: 'note' | 'bookmark';
    originalTitle: string;
    originalContent: string;
    originalTags: string[];
    refinedTitle: string;
    refinedContent: string;
    suggestedTags: string[];
  }): void {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.width = '95vw';
    dialogConfig.maxHeight = '95vh';
    dialogConfig.disableClose = true;
    dialogConfig.data = data;

    const dialogRef = this.deleteDialog.open(
      AiRefineResultDialogComponent,
      dialogConfig
    );

    dialogRef
      .afterClosed()
      .subscribe((accepted: AiRefineAcceptedChanges | null) => {
        if (!accepted) {
          return; // user discarded all
        }

        // Apply only the accepted changes
        if (accepted.content) {
          this.noteForm
            .get('content')
            .patchValue(accepted.content, { emitEvent: false });
          this.noteForm.get('content').markAsDirty();
        }

        if (
          accepted.title &&
          accepted.title !== this.noteForm.get('title').value
        ) {
          this.noteForm
            .get('title')
            .patchValue(accepted.title, { emitEvent: false });
          this.noteForm.get('title').markAsDirty();
        }

        if (accepted.tags && accepted.tags.length > 0) {
          mergeFormTags(this.tags, accepted.tags);
        }

        this.protection?.notifyChange();
        this.cd.markForCheck();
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
          'note'
        )
        .subscribe();
    });
  }

  createNote(note: Note): void {
    const now = new Date();
    note.createdAt = now;
    note.updatedAt = now;
    note.userId = this.userId;
    note.initiator = this.initiator;

    // Attach origin metadata when coming from IDE extensions
    if (
      this.originLocation ||
      this.originFile ||
      this.originProject ||
      this.originWorkspace
    ) {
      note.origin = {
        location: this.originLocation || null,
        file: this.originFile || null,
        project: this.originProject || null,
        workspace: this.originWorkspace || null,
      };
    }

    this.personalNotesService
      .createNote(this.userId, note)
      .pipe(takeUntil(this.destroy$))
      .subscribe((response) => {
        const headers = response.headers;
        // get the snippet id, which lies in the "location" response header
        const lastSlashIndex = headers.get('location').lastIndexOf('/');
        const newNoteId = headers.get('location').substring(lastSlashIndex + 1);
        note._id = newNoteId;
        note.type = 'note';
        this.protection?.markSaved();
        this.addToSelectedCollections(newNoteId);
        this.userDataStore.updateUserDataHistory$(note).subscribe();
        this.navigateToNoteDetails(note, {});
      });
  }

  navigateToNoteDetails(
    note: Note,
    queryParams: Params,
    {
      replaceUrl = false,
      undoLastSave,
    }: { replaceUrl?: boolean; undoLastSave?: Note } = {}
  ): void {
    const link = [`./my-notes/${note._id}/details`];
    this.router.navigate(link, {
      state: { snippet: note, [UNDO_LAST_SAVE_STATE_KEY]: undoLastSave },
      queryParams: queryParams,
      replaceUrl,
    });
  }

  updateNote(note: Note): void {
    const now = new Date();
    note.updatedAt = now;
    note.userId = this.note.userId;
    note._id = this.note._id;
    note.type = 'note';
    this.personalNotesService
      .updateNote(note, !!this.note.public)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.protection?.markSaved();
          this.userDataStore.updateUserDataHistory$(note).subscribe();
          // Back from the details page returns to where the edit started
          this.navigateToNoteDetails(
            note,
            {},
            { replaceUrl: true, undoLastSave: this.noteBeforeEdit }
          );
        },
        error: (error) => {
          if (!isEntryNotPublic(error)) {
            throw error; // to the global error handler, as without a callback
          }
          this.onMadePrivateMeanwhile();
        },
      });
  }

  /** Keeps the edits; the form now shows the note and any notice as private. */
  private onMadePrivateMeanwhile(): void {
    this.note = { ...this.note, public: false };
    this.noteBeforeEdit = { ...this.noteBeforeEdit, public: false };
    this.noteForm.patchValue({ public: false });
    showNotSavedNowPrivate();
    this.cd.markForCheck();
  }

  cloneNoteFunction(note: Note): void {
    const now = new Date();
    note.createdAt = now;
    // For copy-to-mine, assign to the currently logged-in user; for clone, keep original owner
    note.userId = this.copyToMine ? this.userId : this.note.userId;
    note.public = false;
    delete note._id;
    this.personalNotesService
      .createNote(note.userId, note)
      .pipe(takeUntil(this.destroy$))
      .subscribe((response) => {
        const headers = response.headers;
        const lastSlashIndex = headers.get('location').lastIndexOf('/');
        const newNoteId = headers.get('location').substring(lastSlashIndex + 1);
        note._id = newNoteId;
        this.protection?.markSaved();
        this.addToSelectedCollections(newNoteId);
        this.navigateToNoteDetails(note, {});
      });
  }

  get tags() {
    return <UntypedFormArray>this.noteForm.get('tags');
  }

  get copyableFields(): ReturnType<typeof copyableFieldsForm> {
    return this.noteForm.get('copyableFields') as ReturnType<typeof copyableFieldsForm>;
  }

  get content() {
    return this.noteForm.get('content');
  }

  get sourceFileName(): string {
    return this.noteForm.get('sourceFileName')?.value ?? '';
  }

  /** Forgets which file the note came from; the content stays as it is. */
  clearSourceFileName(): void {
    this.noteForm.patchValue({ sourceFileName: '' });
    this.cd.markForCheck();
  }

  // ---------------------------------------------------------------------------
  // Markdown (.md) file upload handling
  // ---------------------------------------------------------------------------

  /** Reads the selected Markdown file and imports it into the editor. */
  onMarkdownFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Let the same file be selected again after a rejection or cancel
    input.value = '';
    if (!file) {
      return;
    }
    this.markdownUploadError = '';
    this.markdownImportNotices = [];
    if (!hasMarkdownExtension(file.name)) {
      this.markdownUploadError = `"${file.name}" is not a Markdown file. Please select a .md or .markdown file.`;
      this.cd.markForCheck();
      return;
    }

    const reader = new FileReader();
    reader.onload = () =>
      this.importMarkdownFile(file.name, reader.result as string);
    reader.onerror = () => {
      this.markdownUploadError = `"${file.name}" could not be read.`;
      this.cd.markForCheck();
    };
    reader.readAsText(file);
  }

  /**
   * Puts the file's full text, front matter included, into the content and
   * applies its title and tags once. Returns whether the file was imported.
   */
  importMarkdownFile(fileName: string, text: string): boolean {
    this.markdownUploadError = '';
    this.markdownImportNotices = [];
    if (text.length > this.maxNumberOfCharacters) {
      this.markdownUploadError = `"${fileName}" is too long: notes can have at most ${this.maxNumberOfCharacters.toLocaleString('en-US')} characters.`;
      this.cd.markForCheck();
      return false;
    }

    const currentContent: string = this.content.value ?? '';
    if (
      currentContent.trim() &&
      !confirm(`Replace the current note content with "${fileName}"?`)
    ) {
      return false;
    }

    const info = parseMarkdownFile(fileName, text);
    if (this.isNotebookMode) {
      this.leaveNotebookMode();
    }
    this.noteForm.patchValue({ content: text, sourceFileName: fileName });
    this.content.markAsDirty();
    if (!this.noteForm.get('title').value?.trim() && info.title) {
      this.noteForm.patchValue({ title: info.title });
    }
    if (info.tags.length > 0) {
      mergeFormTags(this.tags, info.tags);
    }

    if (info.frontMatterError) {
      this.markdownImportNotices.push(
        'The front matter at the top of the file could not be read, so its title and tags were not applied.'
      );
    }
    if (info.hasRelativeRefs) {
      this.markdownImportNotices.push(
        'The file links to relative paths, such as images next to it. These links will not work in Codever.'
      );
    }
    this.cd.markForCheck();
    return true;
  }

  dismissMarkdownMessages(): void {
    this.markdownUploadError = '';
    this.markdownImportNotices = [];
    this.cd.markForCheck();
  }

  // ---------------------------------------------------------------------------
  // Notebook (.ipynb) file upload handling
  // ---------------------------------------------------------------------------

  /**
   * Called when the user selects a .ipynb file.
   * Reads the file, validates it's a valid notebook JSON, extracts searchable
   * text into the 'content' form field, and stores the raw JSON for notebookContent.
   */
  onNotebookFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) {
      return;
    }

    const file = input.files[0];
    if (!file.name.endsWith('.ipynb')) {
      alert('Please select a .ipynb file');
      return;
    }

    // 5 MB limit matching backend MAX_NUMBER_OF_CHARS_FOR_NOTEBOOK_CONTENT
    if (file.size > 5_000_000) {
      alert('Notebook file is too large. Maximum 5 MB allowed.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const json = reader.result as string;
        const nb = JSON.parse(json);

        // Basic validation: must have a cells array (nbformat v4)
        if (!nb.cells || !Array.isArray(nb.cells)) {
          alert('Invalid notebook file: missing "cells" array.');
          return;
        }

        this.notebookRawJson = json;
        this.notebookFileName = file.name;
        this.isNotebookMode = true;
        this.markdownUploadError = '';
        this.markdownImportNotices = [];
        // Notebooks are never stored as drafts; keep the warning only
        this.protection?.suspendDrafting();
        this.cd.markForCheck();

        // Extract readable text from markdown + code cells for full-text search
        const searchableText = this.extractSearchableText(nb);

        // Clear the content size validator — extracted text from notebooks can exceed
        // the normal 30k char limit; the backend validates notebookContent separately
        this.noteForm.get('content').clearValidators();
        this.noteForm.patchValue({
          content: searchableText,
          sourceFileName: file.name,
        });
        this.noteForm.get('content').updateValueAndValidity();

        // Auto-fill the title from the filename if empty
        if (!this.noteForm.get('title').value) {
          const titleFromFile = file.name.replace(/\.ipynb$/, '');
          this.noteForm.patchValue({ title: titleFromFile });
        }
      } catch (e) {
        alert('Failed to parse notebook JSON: ' + (e as Error).message);
      }
    };
    reader.readAsText(file);
  }

  /** Remove the uploaded notebook and switch back to markdown mode */
  removeNotebook(): void {
    this.leaveNotebookMode();
    this.noteForm.patchValue({ content: '', sourceFileName: '' });
    this.noteForm.get('content').updateValueAndValidity();
    this.cd.markForCheck();
  }

  /** Switches back to markdown mode without touching the content. */
  private leaveNotebookMode(): void {
    this.isNotebookMode = false;
    this.notebookFileName = '';
    this.notebookRawJson = '';
    // Restore the default content size validator for markdown notes
    this.noteForm
      .get('content')
      .setValidators(textSizeValidator(this.maxNumberOfCharacters));
  }

  /**
   * Extract readable text from notebook cells for the full-text search index.
   * Concatenates markdown cell text and code cell source, separated by newlines.
   * This goes into the 'content' field (indexed by MongoDB), NOT the raw JSON.
   */
  private extractSearchableText(nb: any): string {
    const parts: string[] = [];
    for (const cell of nb.cells) {
      const source = Array.isArray(cell.source)
        ? cell.source.join('')
        : cell.source || '';
      if (cell.cell_type === 'markdown' || cell.cell_type === 'code') {
        parts.push(source);
      }
    }
    return parts.join('\n\n');
  }

  /**
   * Cancel: a changed new note asks to discard it (and its draft) first;
   * other cases go back and rely on the unsaved-changes guard.
   */
  cancelUpdate() {
    confirmCancel(this.protection, this.deleteDialog, 'note').subscribe(
      (leave) => {
        if (leave) {
          this._location.back();
        }
      }
    );
  }

  get formArrayTags() {
    return <UntypedFormArray>this.noteForm.get('tags');
  }

  openDeleteDialog(note: Note) {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.disableClose = true;
    dialogConfig.autoFocus = true;
    dialogConfig.scrollStrategy = this.scrollStrategy;
    dialogConfig.data = {
      resourceName: note.title,
      type: 'note',
    };

    const dialogRef = this.deleteDialog.open(
      DeleteResourceDialogComponent,
      dialogConfig
    );
    dialogRef.afterClosed().subscribe((data) => {
      if (data === 'DELETE_CONFIRMED') {
        this.deleteNote(note);
      }
    });
  }

  deleteNote(note: Note) {
    this.personalNotesService
      .deleteNoteById(this.userId, note._id)
      .pipe(takeUntil(this.destroy$))
      .subscribe(
        () => {
          this.protection?.end();
          this.userDataStore.removeNoteLocally(note);
          this.router.navigate(['']);
          this.deleteNotificationService.showSuccessNotification(
            `Note - "${note.title}" was deleted`
          );
        },
        () => {
          this.deleteNotificationService.showErrorNotification(
            'Note could not be deleted. Please try again later!'
          );
        }
      );
  }
}
