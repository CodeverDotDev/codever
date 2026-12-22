import {
  ChangeDetectorRef,
  provideZoneChangeDetection,
  SimpleChange,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UntypedFormBuilder } from '@angular/forms';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { of } from 'rxjs';
import {
  copyableFieldsForm,
  copyableFieldsValue,
} from './copyable-fields.form';
import { CopyableFieldsEditorComponent } from './copyable-fields-editor.component';
import { EntryCopyableInfoComponent } from './entry-copyable-info.component';
import { NoteEditorComponent } from '../../my-notes/save-note-form/note-editor.component';
import { SaveBookmarkFormComponent } from '../../my-bookmarks/save-bookmark-form/save-bookmark-form.component';
import { Note } from '../../core/model/note';
import { Bookmark } from '../../core/model/bookmark';
import { HttpClientLocalStorageService } from '../../core/cache/http-client-local-storage.service';
import { LocalStorageService } from '../../core/cache/local-storage.service';
import { localStorageKeys } from '../../core/model/localstorage.cache-keys';
import { PersonalNotesService } from '../../core/personal-notes.service';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { MatTooltip } from '@angular/material/tooltip';
import { CdkDragDrop } from '@angular/cdk/drag-drop';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const pair = { label: 'Command', value: 'npm test' };

describe('Copyable fields editor', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [CopyableFieldsEditorComponent],
      providers: [provideZoneChangeDetection()],
    })
  );

  it('accepts omission, exact limits, duplicate labels and trims only outer whitespace', () => {
    expect(copyableFieldsForm().valid).toBe(true);
    const fields = copyableFieldsForm([
      { label: ' Command ', value: ' npm  test ' },
      pair,
    ]);
    expect(fields.valid).toBe(true);
    expect(copyableFieldsValue(fields)).toEqual([
      { label: 'Command', value: 'npm  test' },
      pair,
    ]);
    expect(
      copyableFieldsForm(
        Array.from({ length: 10 }, () => ({
          label: 'l'.repeat(100),
          value: 'v'.repeat(1000),
        }))
      ).valid
    ).toBe(true);
  });

  it('rejects blank, multiline and over-limit fields without truncation', () => {
    for (const value of [
      '',
      '   ',
      'a\nb',
      'a\rb',
      'a\u2028b',
      'a\u2029b',
      'v'.repeat(1001),
    ]) {
      expect(copyableFieldsForm([{ label: 'Label', value }]).invalid, value)
        .toBe(true);
    }
    for (const label of ['', ' ', 'l'.repeat(101), 'a\nb']) {
      expect(
        copyableFieldsForm([{ label, value: 'Value' }]).invalid
      ).toBe(true);
    }
    expect(copyableFieldsForm(Array(11).fill(pair)).invalid).toBe(true);
  });

  it('adds, reorders, removes and limits rows in the actual editor', () => {
    const fixture = TestBed.createComponent(CopyableFieldsEditorComponent);
    const fields = copyableFieldsForm([
      pair,
      { label: 'Command', value: 'npm build' },
    ]);
    fixture.componentRef.setInput('fields', fields);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Add optional label/value pairs'
    );
    fixture.componentInstance.drop({
      previousIndex: 1,
      currentIndex: 0,
    } as CdkDragDrop<unknown>);
    expect(copyableFieldsValue(fields)[0].value).toBe('npm build');
    fixture.componentInstance.remove(1);
    fixture.componentInstance.add();
    fields.markAllAsTouched();
    fixture.detectChanges();
    expect(fields.invalid).toBe(true);
    expect(
      fixture.nativeElement.querySelector('[role="alert"]')
    ).not.toBeNull();
    for (let i = 0; i < 20; i++) fixture.componentInstance.add();
    expect(fields.length).toBe(10);
    fixture.detectChanges();
    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('button')
    );
    expect(
      buttons.find((button) => button.textContent.trim() === 'Add field')
        .disabled
    ).toBe(true);
    fixture.destroy();
  });

  describe('reordering', () => {
    const three = [
      { label: 'A', value: '1' },
      { label: 'B', value: '2' },
      { label: 'C', value: '3' },
    ];
    const setup = () => {
      const fixture = TestBed.createComponent(CopyableFieldsEditorComponent);
      const fields = copyableFieldsForm(three);
      fixture.componentRef.setInput('fields', fields);
      fixture.componentInstance.ngOnChanges({});
      fixture.detectChanges();
      return { fixture, fields };
    };
    const labels = (fields: ReturnType<typeof copyableFieldsForm>) =>
      copyableFieldsValue(fields).map((field) => field.label);
    const handle = (fixture, index: number): HTMLButtonElement =>
      fixture.nativeElement.querySelector(`[data-handle-index="${index}"]`);
    const pressAlt = (element: HTMLElement, key: string) =>
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key, altKey: true, bubbles: true })
      );

    it('has a drag handle per row and no Up/Down buttons', () => {
      const { fixture } = setup();
      const handles = fixture.nativeElement.querySelectorAll(
        '.copyable-field-drag-handle'
      );
      expect(handles.length).toBe(3);
      expect(handles[0].getAttribute('aria-label')).toContain(
        'Reorder field 1'
      );
      const texts = Array.from(
        fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>
      ).map((button) => button.textContent.trim());
      expect(texts).not.toContain('Up');
      expect(texts).not.toContain('Down');
      expect(
        fixture.nativeElement.querySelector('[aria-label^="Move field"]')
      ).toBeNull();
    });

    it('reorders the rows on drop and marks the form dirty', () => {
      const { fixture, fields } = setup();
      expect(fields.dirty).toBe(false);
      fixture.componentInstance.drop({
        previousIndex: 0,
        currentIndex: 2,
      } as CdkDragDrop<unknown>);
      expect(labels(fields)).toEqual(['B', 'C', 'A']);
      expect(fields.dirty).toBe(true);
    });

    it('puts focus back on the moved row after a drop, inside the form', () => {
      const { fixture } = setup();
      document.body.appendChild(fixture.nativeElement);
      (document.activeElement as HTMLElement | null)?.blur();
      fixture.componentInstance.drop({
        previousIndex: 0,
        currentIndex: 2,
      } as CdkDragDrop<unknown>);
      expect(document.activeElement).toBe(handle(fixture, 2));
      expect(handle(fixture, 2).getAttribute('aria-label')).toContain(
        'Reorder field 3'
      );
      fixture.nativeElement.remove();
    });

    it('ignores a drop at the same position', () => {
      const { fixture, fields } = setup();
      fixture.componentInstance.drop({
        previousIndex: 1,
        currentIndex: 1,
      } as CdkDragDrop<unknown>);
      expect(labels(fields)).toEqual(['A', 'B', 'C']);
      expect(fields.dirty).toBe(false);
    });

    it('moves a row with Alt+ArrowUp/Down on its handle and keeps focus on it', () => {
      const { fixture, fields } = setup();
      document.body.appendChild(fixture.nativeElement);
      pressAlt(handle(fixture, 0), 'ArrowDown');
      expect(labels(fields)).toEqual(['B', 'A', 'C']);
      expect(fields.dirty).toBe(true);
      expect(document.activeElement).toBe(handle(fixture, 1));
      pressAlt(handle(fixture, 2), 'ArrowUp');
      expect(labels(fields)).toEqual(['B', 'C', 'A']);
      expect(document.activeElement).toBe(handle(fixture, 1));
      fixture.nativeElement.remove();
    });

    it('does not move the first row up or the last row down', () => {
      const { fixture, fields } = setup();
      pressAlt(handle(fixture, 0), 'ArrowUp');
      pressAlt(handle(fixture, 2), 'ArrowDown');
      expect(labels(fields)).toEqual(['A', 'B', 'C']);
      expect(fields.dirty).toBe(false);
    });
  });

  it('starts collapsed without fields and expands from the accessible toggle', () => {
    const fixture = TestBed.createComponent(CopyableFieldsEditorComponent);
    fixture.componentRef.setInput('fields', copyableFieldsForm());
    fixture.detectChanges();
    const toggle = fixture.nativeElement.querySelector(
      '.copyable-fields-toggle'
    ) as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const tooltipTarget = fixture.debugElement.query(
      By.css('.copyable-fields-toggle')
    );
    expect(tooltipTarget.injector.get(MatTooltip).message).toBe(
      'Add optional label/value pairs you want to copy quickly, such as commands, ' +
        'URLs or config values (⚠️ no sensitive data such as passwords or API keys).'
    );
    expect(fixture.nativeElement.textContent).not.toContain(
      'Add optional label/value pairs'
    );
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain(
      'Add optional label/value pairs'
    );
    fixture.destroy();
  });

  it('rejects pasted line breaks in the single-row value editor', () => {
    const fixture = TestBed.createComponent(CopyableFieldsEditorComponent);
    const fields = copyableFieldsForm([pair]);
    fixture.componentRef.setInput('fields', fields);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector(
      '[aria-label="Field value"]'
    ) as HTMLTextAreaElement;
    input.value = 'first\nsecond';
    input.dispatchEvent(new Event('input'));
    expect(fields.invalid).toBe(true);
    fixture.destroy();
  });

  it('shows only the blurred field validation message', () => {
    const fixture = TestBed.createComponent(CopyableFieldsEditorComponent);
    const fields = copyableFieldsForm([{ label: '', value: '' }]);
    fixture.componentRef.setInput('fields', fields);
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelectorAll('[role="alert"]').length
    ).toBe(0);
    const label = fixture.nativeElement.querySelector(
      '[aria-label="Field label"]'
    ) as HTMLTextAreaElement;
    label.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    const alerts = Array.from(
      fixture.nativeElement.querySelectorAll('[role="alert"]')
    ).map((alert: Element) => alert.textContent.trim());
    expect(alerts).toEqual(['Label is required.']);
    fixture.destroy();
  });
});

describe('Editor save and copy state', () => {
  // Exercise the real form/save methods without unrelated authentication/dialog services.
  function noteEditor(note?: Note, copy = false): NoteEditorComponent {
    const editor = Object.create(
      NoteEditorComponent.prototype
    ) as NoteEditorComponent;
    Object.assign(editor, {
      formBuilder: new UntypedFormBuilder(),
      passedContent: 'content',
      passedTags: ['test'],
      title: 'Title',
      reference: '',
      maxNumberOfCharacters: 100000,
      tagsControl: new UntypedFormBuilder().control(''),
      note,
      isEditMode: !!note && !copy,
      cloneNote: copy,
      copyToMine: false,
    });
    editor.buildForm();
    if (note) editor.ngOnChanges({ note: new SimpleChange(null, note, true) });
    return editor;
  }

  it('loads an old note without fields and submits an empty collection', () => {
    const editor = noteEditor({
      title: 'Title',
      content: 'content',
      tags: ['test'],
    } as Note);
    const update = vi
      .spyOn(editor, 'updateNote')
      .mockImplementation(() => undefined);
    editor.saveNote(editor.noteForm.value);
    expect(update.mock.lastCall?.[0].copyableFields).toEqual([]);
  });

  it('copies fields independently and retains source metadata on note clone/save', () => {
    const original = {
      title: 'Title',
      content: 'content',
      tags: ['test'],
      copyableFields: [pair],
      origin: { file: 'src/example.ts', project: 'project' },
      public: true,
    } as Note;
    const editor = noteEditor(original, true);
    const clone = vi
      .spyOn(editor, 'cloneNoteFunction')
      .mockImplementation(() => undefined);
    editor.copyableFields.at(0).controls.value.setValue(' changed ');
    editor.saveNote(editor.noteForm.value);
    const submitted = clone.mock.lastCall?.[0] as Note;
    expect(submitted.copyableFields[0].value).toBe('changed');
    expect(submitted.public).toBe(false);
    expect(submitted.origin).toEqual(original.origin);
    expect(submitted.origin).not.toBe(original.origin);
    expect(original.copyableFields[0].value).toBe('npm test');
  });

  it('blocks an incomplete note row', () => {
    const editor = noteEditor();
    editor.noteForm.setControl(
      'copyableFields',
      copyableFieldsForm([{ label: 'Label', value: '' }])
    );
    const create = vi
      .spyOn(editor, 'createNote')
      .mockImplementation(() => undefined);
    editor.saveNote(editor.noteForm.value);
    expect(create).not.toHaveBeenCalled();
    expect(editor.copyableFields.touched).toBe(true);
  });

  it('includes fields in new bookmark payloads and validates copied bookmarks', () => {
    const editor: any = Object.create(SaveBookmarkFormComponent.prototype);
    Object.assign(editor, {
      formBuilder: new UntypedFormBuilder(),
      userId: 'owner',
      userData: { profile: { displayName: 'Owner' } },
      markdownService: { toHtml: () => '<p>content</p>' },
      personalBookmarksService: {
        createBookmark: vi.fn().mockReturnValue(of()),
      },
    });
    vi.spyOn(editor, 'onChanges').mockImplementation(() => undefined);
    editor.buildForm();
    editor.bookmarkForm.patchValue({
      name: 'Name',
      location: 'https://example.com',
      description: 'content',
    });
    editor.tags.push(new UntypedFormBuilder().control('test'));
    editor.bookmarkForm.setControl(
      'copyableFields',
      copyableFieldsForm([{ label: ' Label ', value: ' value ' }])
    );
    editor.saveBookmark(editor.bookmarkForm.value);
    expect(
      editor.personalBookmarksService.createBookmark.mock.lastCall?.[1]
        .copyableFields
    ).toEqual([{ label: 'Label', value: 'value' }]);
    editor.copyToMine = true;
    const copy = vi
      .spyOn(editor, 'copyBookmarkToMine')
      .mockImplementation(() => undefined);
    editor.copyableFields.at(0).controls.value.setValue('');
    editor.saveBookmark(editor.bookmarkForm.value);
    expect(copy).not.toHaveBeenCalled();
    editor.copyableFields.at(0).controls.value.setValue('changed');
    editor.saveBookmark(editor.bookmarkForm.value);
    expect(
      (copy.mock.lastCall?.[0] as Bookmark).copyableFields[0].value
    ).toBe('changed');
  });
});

describe('Entry copyable display', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [EntryCopyableInfoComponent],
      providers: [provideZoneChangeDetection()],
    })
  );

  it('omits empty sections and displays source separately without paths or workspace', () => {
    const fixture = TestBed.createComponent(EntryCopyableInfoComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('fieldset').length).toBe(0);
    fixture.componentRef.setInput('origin', {
      file: 'C:\\private\\Example.ts',
      project: 'Project',
      workspace: 'Secret workspace',
    });
    fixture.componentRef.setInput('fields', [
      pair,
      { label: 'Command', value: '<script>text</script>' },
    ]);
    fixture.detectChanges();
    const sections = fixture.nativeElement.querySelectorAll('fieldset');
    expect(sections.length).toBe(2);
    expect(sections[0].textContent).toContain('Source context');
    expect(sections[0].textContent).toContain('Example.ts');
    expect(sections[1].textContent).toContain('Additional fields (copyable)');
    expect(fixture.nativeElement.textContent).not.toContain('private');
    expect(fixture.nativeElement.textContent).not.toContain('Secret workspace');
    expect(fixture.nativeElement.querySelector('script')).toBeNull();
    expect(fixture.nativeElement.querySelector('input, textarea')).toBeNull();
    fixture.componentRef.setInput('origin', { project: 'Project' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('File name');
    fixture.destroy();
  });

  describe('source file name', () => {
    const fields = [{ label: 'Command', value: 'npm test' }];
    const render = (inputs: Record<string, unknown>) => {
      const fixture = TestBed.createComponent(EntryCopyableInfoComponent);
      fixture.componentRef.setInput('fields', fields);
      Object.entries(inputs).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value)
      );
      fixture.detectChanges();
      const sections = Array.from(
        fixture.nativeElement.querySelectorAll('fieldset')
      ) as HTMLElement[];
      const source = sections.find((s) =>
        s.textContent?.includes('Source context')
      );
      const copyable = sections.find((s) =>
        s.textContent?.includes('Additional fields (copyable)')
      );
      return { fixture, source, copyable };
    };

    it('shows an uploaded file name as the file', () => {
      const { fixture, source, copyable } = render({
        sourceFileName: 'README.md',
      });
      expect(source?.textContent).toContain('File name');
      expect(source?.textContent).toContain('README.md');
      expect(copyable?.textContent).not.toContain('README.md');
      expect(fixture.componentInstance.fields).toEqual(fields);
      fixture.destroy();
    });

    it('still shows the origin file without an uploaded file name', () => {
      const { fixture, source } = render({
        origin: { file: 'src/app/notes.ts', project: 'codever' },
      });
      expect(source?.textContent).toContain('notes.ts');
      expect(source?.textContent).toContain('codever');
      fixture.destroy();
    });

    it('prefers the uploaded file name and keeps the project', () => {
      const { fixture, source } = render({
        sourceFileName: 'README.md',
        origin: { file: 'src/app/notes.ts', project: 'codever' },
      });
      expect(source?.textContent).toContain('README.md');
      expect(source?.textContent).not.toContain('notes.ts');
      expect(source?.textContent).toContain('codever');
      fixture.destroy();
    });

    it('shows no Source context without any source', () => {
      const { fixture, source, copyable } = render({ sourceFileName: '' });
      expect(source).toBeUndefined();
      expect(copyable?.textContent).toContain('npm test');
      fixture.destroy();
    });
  });

  it('copies only values and gives feedback on success and denied permission', async () => {
    const cd = {
      markForCheck: vi.fn(),
    } as unknown as ChangeDetectorRef;
    const display = new EntryCopyableInfoComponent(cd);
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: write },
    });
    await display.copy(pair);
    expect(write).toHaveBeenCalledWith('npm test');
    expect(display.copiedField).toBe(pair);
    expect(display.feedback).toBe('');
    write.mockRejectedValue(new Error('Denied'));
    await display.copy(pair);
    expect(display.feedback).toContain('Select the value');
    expect(cd.markForCheck).toHaveBeenCalled();
  });

  it('renders HTTP(S) values as new-tab links and keeps copy controls', () => {
    const fixture = TestBed.createComponent(EntryCopyableInfoComponent);
    fixture.componentRef.setInput('fields', [
      pair,
      { label: 'Documentation', value: 'https://example.com/docs' },
      { label: 'Not a URL', value: 'example.com/docs' },
    ]);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector(
      '.copyable-link'
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://example.com/docs');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.querySelector('.fa-external-link-alt')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.copy-button').length).toBe(
      3
    );
    expect(fixture.nativeElement.textContent).toContain('example.com/docs');
    expect(
      fixture.nativeElement.querySelectorAll('.copyable-link').length
    ).toBe(1);
    fixture.destroy();
  });
  describe('reordering on the details page', () => {
    const three = [
      { label: 'A', value: '1' },
      { label: 'B', value: '2' },
      { label: 'C', value: '3' },
    ];
    const setup = (reorderable: boolean, fields = three) => {
      const fixture = TestBed.createComponent(EntryCopyableInfoComponent);
      fixture.componentRef.setInput('fields', fields);
      fixture.componentRef.setInput('reorderable', reorderable);
      fixture.componentRef.setInput('origin', { file: 'a.ts', project: 'p' });
      fixture.detectChanges();
      const emitted: { label: string }[][] = [];
      fixture.componentInstance.reordered.subscribe((value) =>
        emitted.push(value)
      );
      return { fixture, emitted };
    };
    const handles = (fixture): HTMLButtonElement[] =>
      Array.from(
        fixture.nativeElement.querySelectorAll('.copyable-drag-handle')
      );
    const pressAlt = (element: HTMLElement, key: string) =>
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key, altKey: true, bubbles: true })
      );

    it('shows handles only on the additional fields when reorderable', () => {
      const { fixture } = setup(true);
      expect(handles(fixture).length).toBe(3);
      const sections = fixture.nativeElement.querySelectorAll('fieldset');
      expect(sections[0].querySelector('.copyable-drag-handle')).toBeNull();
      expect(handles(fixture)[0].getAttribute('aria-label')).toContain(
        'Reorder A'
      );
    });

    it('shows no handles when not reorderable or with fewer than two fields', () => {
      expect(handles(setup(false).fixture).length).toBe(0);
      expect(handles(setup(true, [three[0]]).fixture).length).toBe(0);
    });

    it('emits the new order on drop without changing its input', () => {
      const { fixture, emitted } = setup(true);
      fixture.componentInstance.drop({
        previousIndex: 2,
        currentIndex: 0,
      } as CdkDragDrop<unknown>);
      expect(emitted).toEqual([[three[2], three[0], three[1]]]);
      expect(fixture.componentInstance.fields).toBe(three);
    });

    it('emits nothing for a drop in place or when not reorderable', () => {
      const same = setup(true);
      same.fixture.componentInstance.drop({
        previousIndex: 1,
        currentIndex: 1,
      } as CdkDragDrop<unknown>);
      expect(same.emitted).toEqual([]);
      const readOnly = setup(false);
      readOnly.fixture.componentInstance.drop({
        previousIndex: 0,
        currentIndex: 1,
      } as CdkDragDrop<unknown>);
      expect(readOnly.emitted).toEqual([]);
    });

    it('moves with Alt+ArrowUp/Down on a handle, not past the ends', () => {
      const { fixture, emitted } = setup(true);
      pressAlt(handles(fixture)[0], 'ArrowUp');
      pressAlt(handles(fixture)[2], 'ArrowDown');
      expect(emitted).toEqual([]);
      pressAlt(handles(fixture)[0], 'ArrowDown');
      expect(emitted).toEqual([[three[1], three[0], three[2]]]);
    });

    it('keeps focus on the moved handle after the new order is shown', async () => {
      const { fixture } = setup(true);
      document.body.appendChild(fixture.nativeElement);
      fixture.componentInstance.reordered.subscribe((value) => {
        fixture.componentRef.setInput('fields', value);
      });
      pressAlt(handles(fixture)[0], 'ArrowDown');
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(handles(fixture)[1]);
      expect(handles(fixture)[1].getAttribute('aria-label')).toContain(
        'Reorder A'
      );
      fixture.nativeElement.remove();
    });
  });
});

describe('Copyable-field save cache behavior', () => {
  let http: HttpTestingController;
  let storage: LocalStorageService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        HttpClientLocalStorageService,
        LocalStorageService,
        PersonalNotesService,
        PersonalBookmarksService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    storage = TestBed.inject(LocalStorageService);
    for (const key of Object.values(localStorageKeys))
      storage.save({ key, data: true, expirationHours: 1 });
  });
  afterEach(() => {
    http.verify();
    storage.cleanCachedKeys(Object.values(localStorageKeys));
  });
  for (const type of ['note', 'bookmark'] as const) {
    for (const operation of ['create', 'update', 'reorder'] as const) {
      it(`invalidates caches on ${type} ${operation}, not on failed requests`, () => {
        const service: any = TestBed.inject(
          type === 'note'
            ? PersonalNotesService
            : (PersonalBookmarksService as any)
        );
        const entry = {
          _id: 'id',
          userId: 'owner',
          copyableFields: [pair],
        } as Note & Bookmark;
        const send = () =>
          operation === 'create'
            ? service[type === 'note' ? 'createNote' : 'createBookmark'](
                'owner',
                entry
              )
            : operation === 'reorder'
              ? service.updateCopyableFieldsOrder('owner', 'id', [pair])
              : service[type === 'note' ? 'updateNote' : 'updateBookmark'](
                  entry
                );
        send().subscribe({ error: (error) => expect(error.status).toBe(400) });
        const failed = http.expectOne(
          (req) => req.method === (operation === 'create' ? 'POST' : 'PUT')
        );
        expect(JSON.parse(failed.request.body).copyableFields).toEqual([pair]);
        if (operation === 'reorder') {
          expect(failed.request.url).toMatch(
            new RegExp(`/owner/${type}s/id/copyable-fields/order$`)
          );
        }
        failed.flush({}, { status: 400, statusText: 'Bad Request' });
        expect(storage.load(localStorageKeys.userHistoryBookmarks)).toBe(true);
        send().subscribe();
        http
          .expectOne(
            (req) => req.method === (operation === 'create' ? 'POST' : 'PUT')
          )
          .flush(entry);
        expect(storage.load(localStorageKeys.userHistoryBookmarks)).toBeNull();
        expect(
          storage.load(
            type === 'note'
              ? localStorageKeys.personalTagsNotes
              : localStorageKeys.personalTagsBookmarks
          )
        ).toBeNull();
        expect(storage.load(localStorageKeys.userInfoOidc)).toBe(true);
        expect(
          storage.load(localStorageKeys.userLocalStorageConsent)
        ).toBe(true);
      });
    }
  }
});
