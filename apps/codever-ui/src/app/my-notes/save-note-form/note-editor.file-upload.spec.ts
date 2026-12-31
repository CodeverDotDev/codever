import { provideZoneChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePipe } from '@angular/common';
import { HttpHeaders } from '@angular/common/http';
import { provideRouter, Router } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { EMPTY, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoteEditorComponent } from './note-editor.component';
import { Note } from '../../core/model/note';
import { MarkdownService } from '../../core/markdown/markdown.service';
import { PersonalNotesService } from '../../core/personal-notes.service';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { PersonalCollectionsService } from '../../core/personal-collections.service';
import { UserDataService } from '../../core/user-data.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { UserDataStore } from '../../core/user/userdata.store';
import { SuggestedTagsStore } from '../../core/user/suggested-tags.store';
import { MyBookmarksStore } from '../../core/user/my-bookmarks.store';
import { UserDataHistoryStore } from '../../core/user/userdata.history.store';
import { UserDataReadLaterStore } from '../../core/user/userdata.readlater.store';
import { UserDataPinnedStore } from '../../core/user/userdata.pinned.store';
import { AdminService } from '../../core/admin/admin.service';
import { WebpageInfoService } from '../../core/webpage-info/webpage-info.service';
import { StackoverflowHelper } from '../../core/helper/stackoverflow.helper';
import { Logger } from '../../core/logger.service';
import { ErrorService } from '../../core/error/error.service';
import { DeleteNotificationService } from '../../core/notifications/delete-notification.service';
import { FeatureToggleService } from '../../core/feature-toggle.service';
import { PersonalModerationService } from '../../core/personal-moderation.service';

const USER = 'owner';
const README = '---\ntitle: My Doc\ntags: [A, b]\n---\n# Readme\n\nBody';

describe('NoteEditorComponent file uploads', () => {
  let createNote: ReturnType<typeof vi.fn>;
  let updateNote: ReturnType<typeof vi.fn>;
  let confirmSpy: ReturnType<typeof vi.spyOn>;
  let fixtures: ComponentFixture<NoteEditorComponent>[];

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    fixtures = [];
    createNote = vi.fn().mockReturnValue(
      of({ headers: new HttpHeaders({ location: '/api/x/new-note' }) })
    );
    updateNote = vi.fn().mockReturnValue(of({}));
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await TestBed.configureTestingModule({
      imports: [NoteEditorComponent],
      providers: [
        provideZoneChangeDetection(),
        provideRouter([]),
        provideNoopAnimations(),
        DatePipe,
        { provide: MatDialog, useValue: { open: vi.fn() } },
        { provide: PersonalModerationService, useValue: { notice: () => of(null) } },
        {
          provide: UserInfoStore,
          useValue: { getUserId$: () => of(USER) },
        },
        {
          provide: UserDataStore,
          useValue: {
            getUserData$: () => of({}),
            updateUserDataHistory$: () => EMPTY,
          },
        },
        {
          provide: PersonalNotesService,
          useValue: {
            getSuggestedNoteTags: () => of([]),
            createNote,
            updateNote,
          },
        },
        {
          provide: MarkdownService,
          useValue: { toHtml: (value: string) => value },
        },
        {
          provide: FeatureToggleService,
          useValue: { isAiNoteRefineEnabled: () => of(false) },
        },
        ...[
          UserDataService,
          PersonalBookmarksService,
          MyBookmarksStore,
          WebpageInfoService,
          AdminService,
          SuggestedTagsStore,
          UserDataHistoryStore,
          UserDataReadLaterStore,
          UserDataPinnedStore,
          StackoverflowHelper,
          Logger,
          ErrorService,
          DeleteNotificationService,
          PersonalCollectionsService,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    fixtures.forEach((fixture) => fixture.destroy());
    confirmSpy.mockRestore();
    localStorage.clear();
    sessionStorage.clear();
  });

  function mount(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(NoteEditorComponent);
    Object.entries(inputs).forEach(([name, value]) =>
      fixture.componentRef.setInput(name, value)
    );
    fixture.detectChanges();
    fixtures.push(fixture);
    return fixture;
  }

  const existing = (extra: Partial<Note> = {}): Note => ({
    _id: 'n1',
    userId: USER,
    type: 'note',
    title: 'Existing',
    content: 'Saved content',
    tags: ['saved'],
    public: false,
    ...extra,
  });

  const query = (fixture: ComponentFixture<unknown>, selector: string) => {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector(
      selector
    ) as HTMLElement | null;
  };

  /** Selects `file` in the file input inside `labelSelector`. */
  function selectFile(
    fixture: ComponentFixture<unknown>,
    labelSelector: string,
    file: File
  ) {
    const input = query(fixture, `${labelSelector} input[type=file]`) as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      value: [file],
      configurable: true,
    });
    input.dispatchEvent(new Event('change'));
  }

  const markdownInput = '[data-test=upload-markdown-file]';
  const notebookLabel = 'label:has(input[accept=".ipynb"])';

  /** Waits until FileReader has delivered the file to the editor. */
  async function until(condition: () => boolean) {
    for (let i = 0; i < 50 && !condition(); i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(condition()).toBe(true);
  }

  describe('upload action', () => {
    it.each([
      ['create', {}],
      ['edit', { isEditMode: true, note: existing() }],
      ['clone', { cloneNote: true, note: existing() }],
    ])('is offered when the editor is used to %s', (_name, inputs) => {
      const fixture = mount(inputs);

      const label = query(fixture, markdownInput);
      expect(label?.textContent).toContain('Upload Markdown file (.md)');
      expect(label?.querySelector('input')?.getAttribute('accept')).toBe(
        '.md,.markdown,text/markdown'
      );
    });

    it('is still offered while a notebook is loaded', () => {
      const fixture = mount({
        isEditMode: true,
        note: existing({
          contentType: 'notebook',
          notebookContent: '{"cells":[]}',
        }),
      });

      expect(fixture.componentInstance.isNotebookMode).toBe(true);
      expect(query(fixture, markdownInput)).not.toBeNull();
    });
  });

  describe('importing a Markdown file', () => {
    it('fills an empty editor with the full text and maps front matter', async () => {
      const fixture = mount();
      const editor = fixture.componentInstance;

      selectFile(fixture, markdownInput, new File([README], 'README.md'));
      await until(() => editor.content.value === README);

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(editor.noteForm.value.title).toBe('My Doc');
      expect(editor.tags.value).toEqual(['a', 'b']);
      expect(editor.sourceFileName).toBe('README.md');
      expect(query(fixture, '[data-test=markdown-import-notices]')).toBeNull();
      const textarea = query(fixture, 'textarea#content') as HTMLTextAreaElement;
      expect(textarea.readOnly).toBe(false);
    });

    it('saves a markdown note whose content equals the editor content', () => {
      const fixture = mount();
      const editor = fixture.componentInstance;
      editor.importMarkdownFile('README.md', README);
      editor.noteForm.patchValue({ content: `${README}\n\nEdited` });

      editor.saveNote(editor.noteForm.value);

      const [, saved] = createNote.mock.calls[0];
      expect(saved).toMatchObject({
        contentType: 'markdown',
        content: `${README}\n\nEdited`,
        sourceFileName: 'README.md',
        title: 'My Doc',
      });
      expect(saved).not.toHaveProperty('notebookContent');
    });

    it('rejects a file without a Markdown extension', () => {
      const fixture = mount();
      const editor = fixture.componentInstance;
      editor.noteForm.patchValue({ content: 'Keep me' });

      selectFile(fixture, markdownInput, new File(['text'], 'notes.txt'));

      expect(query(fixture, '[data-test=markdown-upload-error]')?.textContent).toContain(
        '.md or .markdown'
      );
      expect(editor.content.value).toBe('Keep me');
      expect(editor.sourceFileName).toBe('');
    });

    it('rejects a file over the content limit without changing the editor', () => {
      const fixture = mount();
      const editor = fixture.componentInstance;
      editor.noteForm.patchValue({ title: 'Title', content: 'Keep me' });
      editor.tags.push(editor['formBuilder'].control('kept'));

      const imported = editor.importMarkdownFile(
        'big.md',
        `---\ntitle: Big\n---\n${'x'.repeat(editor.maxNumberOfCharacters)}`
      );

      expect(imported).toBe(false);
      expect(query(fixture, '[data-test=markdown-upload-error]')?.textContent).toContain(
        '100,000'
      );
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(editor.noteForm.value).toMatchObject({
        title: 'Title',
        content: 'Keep me',
        sourceFileName: '',
      });
      expect(editor.tags.value).toEqual(['kept']);
    });

    it('replaces existing content after confirmation', () => {
      const fixture = mount({ isEditMode: true, note: existing() });
      const editor = fixture.componentInstance;

      editor.importMarkdownFile('README.md', README);

      expect(confirmSpy).toHaveBeenCalledWith(
        'Replace the current note content with "README.md"?'
      );
      expect(editor.content.value).toBe(README);
      expect(editor.noteForm.value.title).toBe('Existing');
      expect(editor.tags.value).toEqual(['saved', 'a', 'b']);
    });

    it('changes nothing when the replacement is cancelled', () => {
      confirmSpy.mockReturnValue(false);
      const fixture = mount({
        isEditMode: true,
        note: existing({ sourceFileName: 'old.md' }),
      });
      const editor = fixture.componentInstance;

      expect(editor.importMarkdownFile('README.md', README)).toBe(false);

      expect(editor.noteForm.value).toMatchObject({
        title: 'Existing',
        content: 'Saved content',
        sourceFileName: 'old.md',
      });
      expect(editor.tags.value).toEqual(['saved']);
    });

    it('falls back to the file name for an empty title', () => {
      const editor = mount().componentInstance;

      editor.importMarkdownFile('setup-guide.markdown', '# Setup');

      expect(editor.noteForm.value.title).toBe('setup-guide');
    });

    it('keeps all merged tags and blocks saving above thirteen', () => {
      const fixture = mount();
      const editor = fixture.componentInstance;
      const tags = Array.from({ length: 14 }, (_, i) => `t${i}`);

      editor.importMarkdownFile(
        'many.md',
        `---\ntags: [${tags.join(', ')}]\n---\nBody`
      );

      expect(editor.tags.value).toEqual(tags);
      expect(editor.tags.valid).toBe(false);
      editor.saveNote(editor.noteForm.value);
      expect(createNote).not.toHaveBeenCalled();
    });

    it('imports malformed front matter unchanged with a notice', () => {
      const fixture = mount();
      const editor = fixture.componentInstance;
      const text = '---\ntitle: Ignored\ntags: [a\n---\nBody';

      editor.importMarkdownFile('broken.md', text);

      expect(editor.content.value).toBe(text);
      expect(editor.noteForm.value.title).toBe('broken');
      expect(editor.tags.value).toEqual([]);
      expect(query(fixture, '[data-test=markdown-import-notices]')?.textContent).toContain(
        'could not be read'
      );
    });

    it('warns about relative references but imports the content', () => {
      const fixture = mount();
      const editor = fixture.componentInstance;
      const text = '# Doc\n\n![diagram](./img/diagram.png)';

      editor.importMarkdownFile('doc.md', text);

      expect(editor.content.value).toBe(text);
      expect(query(fixture, '[data-test=markdown-import-notices]')?.textContent).toContain(
        'relative paths'
      );
    });

    it('does not warn for absolute references only', () => {
      const fixture = mount();

      fixture.componentInstance.importMarkdownFile(
        'doc.md',
        '[site](https://example.com) ![logo](https://example.com/l.png)'
      );

      expect(query(fixture, '[data-test=markdown-import-notices]')).toBeNull();
    });

    it('leaves notebook mode and saves a markdown note', () => {
      const fixture = mount({
        isEditMode: true,
        note: existing({
          contentType: 'notebook',
          notebookContent: '{"cells":[]}',
          sourceFileName: 'analysis.ipynb',
        }),
      });
      const editor = fixture.componentInstance;

      editor.importMarkdownFile('README.md', README);
      editor.saveNote(editor.noteForm.value);

      expect(editor.isNotebookMode).toBe(false);
      const [saved] = updateNote.mock.calls[0];
      expect(saved).toMatchObject({
        contentType: 'markdown',
        content: README,
        sourceFileName: 'README.md',
      });
      expect(saved).not.toHaveProperty('notebookContent');
    });

    it('never rewrites front matter when title or tags change', () => {
      const editor = mount().componentInstance;
      editor.importMarkdownFile('README.md', README);
      editor.noteForm.patchValue({ title: 'Renamed' });
      editor.tags.push(editor['formBuilder'].control('extra'));

      editor.saveNote(editor.noteForm.value);

      const [, saved] = createNote.mock.calls[0];
      expect(saved.content).toBe(README);
      expect(saved.title).toBe('Renamed');
    });
  });

  describe('source file name', () => {
    it('shows a clearable source chip and sends the cleared value', () => {
      const fixture = mount({
        isEditMode: true,
        note: existing({ sourceFileName: 'README.md' }),
      });
      const editor = fixture.componentInstance;

      expect(query(fixture, '[data-test=source-file-name]')?.textContent).toContain(
        'Source: README.md'
      );
      query(fixture, '[data-test=clear-source-file-name]')?.click();
      expect(query(fixture, '[data-test=source-file-name]')).toBeNull();
      editor.saveNote(editor.noteForm.value);

      const [saved] = updateNote.mock.calls[0];
      expect(saved.sourceFileName).toBe('');
      expect(saved.content).toBe('Saved content');
    });

    it('keeps the source file name when only the content is edited', () => {
      const editor = mount({
        isEditMode: true,
        note: existing({ sourceFileName: 'README.md' }),
      }).componentInstance;

      editor.noteForm.patchValue({ content: 'Changed' });
      editor.saveNote(editor.noteForm.value);

      expect(updateNote.mock.calls[0][0].sourceFileName).toBe('README.md');
    });

    it('is copied when a note is cloned', () => {
      const editor = mount({
        cloneNote: true,
        note: existing({ sourceFileName: 'README.md' }),
      }).componentInstance;

      editor.saveNote(editor.noteForm.value);

      expect(createNote.mock.calls[0][1].sourceFileName).toBe('README.md');
    });
  });

  describe('notebook uploads', () => {
    const notebook = JSON.stringify({
      cells: [{ cell_type: 'markdown', source: ['# Analysis'] }],
    });

    it('records the notebook file name and clears it on removal', async () => {
      const fixture = mount();
      const editor = fixture.componentInstance;

      selectFile(
        fixture,
        notebookLabel,
        new File([notebook], 'analysis.ipynb')
      );
      await until(() => editor.isNotebookMode);

      expect(editor.sourceFileName).toBe('analysis.ipynb');
      // A note needs at least one tag to be saved
      editor.tags.push(editor['formBuilder'].control('python'));
      editor.saveNote(editor.noteForm.value);
      expect(createNote.mock.calls[0][1]).toMatchObject({
        contentType: 'notebook',
        sourceFileName: 'analysis.ipynb',
      });

      editor.removeNotebook();
      editor.noteForm.patchValue({ title: 'Plain', content: 'Markdown' });
      editor.saveNote(editor.noteForm.value);
      expect(createNote.mock.calls[1][1]).toMatchObject({
        contentType: 'markdown',
        sourceFileName: '',
      });
    });

    it('labels an existing notebook with its source file name', () => {
      const editor = mount({
        isEditMode: true,
        note: existing({
          contentType: 'notebook',
          notebookContent: notebook,
          sourceFileName: 'original.ipynb',
        }),
      }).componentInstance;

      expect(editor.notebookFileName).toBe('original.ipynb');
    });

    it('falls back to the title for notebooks without a source file name', () => {
      const editor = mount({
        isEditMode: true,
        note: existing({ contentType: 'notebook', notebookContent: notebook }),
      }).componentInstance;

      expect(editor.notebookFileName).toBe('Existing.ipynb');
    });
  });
});
