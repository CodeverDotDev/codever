import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteInput } from '../../../codever-desktop/src/core/note';
import { copyThroughMainProcess } from './clipboard';
import {
  api,
  askPage,
  click,
  fail,
  field,
  findButton,
  ok,
  open,
  prepare,
  root,
  settle,
  show,
  text,
  type,
} from './testing';

const DATE = '2026-12-27T10:00:00.000Z';
const note: NoteInput = {
  id: 'id',
  title: 'Bank',
  tags: ['money'],
  content: 'Call **Anna**',
  contentType: 'markdown',
};
const details = (changes: Partial<NoteInput> = {}) => ({
  ...note,
  createdAt: DATE,
  updatedAt: DATE,
  ...changes,
});
const list = (changes = {}) => ({
  notes: [{ id: 'id', title: 'Bank', tags: ['money'], updatedAt: DATE }],
  tags: ['money'],
  unreadable: [],
  ...changes,
});
const draft = { id: 'id', title: 'Bank', savedAt: DATE, isNew: false };

const openBank = async (changes: Partial<NoteInput> = {}) => {
  api.listNotes.mockReturnValue(ok(list()));
  api.getNote.mockReturnValue(ok(details(changes)));
  await show(open());
  root().querySelector<HTMLElement>('[data-notes] button').click();
  await settle();
};
const content = () => root().querySelector('.vault-note');

beforeEach(prepare);
afterEach(() => vi.useRealTimers());

it('says in an empty vault what belongs in it', async () => {
  await show(open());
  expect(text()).toContain('for notes that nobody else should read');
  expect(text()).toContain('For passwords, use a password manager.');
  expect(root().querySelector('a').href).toBe('https://www.codever.dev/');

  type('Search all notes', 'something');
  await settle();
  expect(text()).toContain('No note matches.');
  expect(text()).not.toContain('nobody else should read');
});

describe('note', () => {
  it('shows Markdown, tags and a reference', async () => {
    await openBank({
      content: '---\ntitle: hidden\n---\n# Heading\n\n- [x] done\n\n`code`',
      reference: 'https://bank.example/',
    });
    expect(api.getNote).toHaveBeenCalledWith('id');
    expect(root().querySelector('h2').textContent).toBe('Bank');
    expect(text()).toContain('money');
    expect(content().querySelector('h1').textContent).toBe('Heading');
    expect(content().textContent).not.toContain('hidden');
    expect(
      root().querySelector('a[href="https://bank.example/"]')
    ).not.toBeNull();

    // Changing it here would not be saved.
    const checkbox = content().querySelector<HTMLInputElement>('input');
    checkbox.click();
    expect(checkbox.checked).toBe(true);
  });

  it('copies fields and code through the main process', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    copyThroughMainProcess({
      copyText: api.copyText as never,
    });
    try {
      await openBank({
        content: '```\nsecret code\n```',
        copyableFields: [{ label: 'IBAN', value: 'CH93 0076' }],
      });
      root().querySelector<HTMLElement>('[aria-label="Copy IBAN"]').click();
      await settle();
      expect(api.copyText).toHaveBeenLastCalledWith('CH93 0076');
      expect(text()).toContain('Copied');
      root().querySelector<HTMLElement>('.copy-code-btn').click();
      expect(api.copyText).toHaveBeenLastCalledWith('secret code');
    } finally {
      delete (navigator as { clipboard?: unknown }).clipboard;
      if (original) {
        Object.defineProperty(navigator, 'clipboard', original);
      }
    }
  });

  it('is deleted only after confirming', async () => {
    await openBank();
    await click('Delete…');
    await click('Keep note');
    expect(api.deleteNote).not.toHaveBeenCalled();
    await click('Delete…');
    await click('Delete note');
    expect(api.deleteNote).toHaveBeenCalledWith('id');
    expect(findButton('New note')).toBeDefined();
  });

  it('that is damaged is explained', async () => {
    await openBank();
    api.getNote.mockReturnValue(fail('damaged'));
    await click('← All notes');
    root().querySelector<HTMLElement>('[data-notes] button').click();
    await settle();
    expect(text()).toContain('This note cannot be read.');
    expect(findButton('Edit')).toBeUndefined();
  });
});

it('shows a notebook note, but offers no editing', async () => {
  api.listNotes.mockReturnValue(ok(list()));
  api.getNote.mockReturnValue(ok({ ...details(), contentType: 'notebook' }));
  await show(open());
  root().querySelector<HTMLElement>('[data-notes] button').click();
  await settle();
  expect(content().textContent).toContain('Anna');
  expect(findButton('Edit')).toBeUndefined();
  expect(findButton('Delete…')).toBeDefined();
});

describe('remote content', () => {
  const REMOTE = 'https://tracker.example/pixel.png';
  const links = () =>
    [...content().querySelectorAll('a')].map((link) =>
      link.getAttribute('href')
    );

  it.each([
    ['Markdown', `![alt](${REMOTE})`],
    ['HTML', `<img src="${REMOTE}" srcset="${REMOTE} 2x">`],
    ['a video', `<video poster="x"><source src="${REMOTE}"></video>`],
    ['an address without protocol', '![](//tracker.example/pixel.png)'],
  ])('in %s appears as a link', async (_name, markdown) => {
    await openBank({ content: markdown });
    expect(links()).toEqual([REMOTE]);
    expect(content().querySelector('img, video, source')).toBeNull();
    expect(content().textContent).toContain(REMOTE);
    expect(content().querySelector('a').target).toBe('_blank');
  });

  it.each([
    `<picture><source srcset="${REMOTE}"><img src="data:image/png;base64,AAAA"></picture>`,
    `<svg><image href="${REMOTE}"></image></svg>`,
    `<svg><image xlink:href="${REMOTE}"></image></svg>`,
    `<input type="image" src="${REMOTE}">`,
    `<table background="${REMOTE}"><tr><td background="${REMOTE}">a</td></tr></table>`,
    `<p style="background: url(${REMOTE})">a</p>`,
    `<p style="background: u\\72l(${REMOTE})">a</p>`,
    `<p style="background: image-set('${REMOTE}' 1x)">a</p>`,
  ])('is left out of %s', async (html) => {
    await openBank({ content: `Before\n\n${html}` });
    expect(content().textContent).toContain('Before');
    expect(content().innerHTML).not.toContain('tracker.example');
  });

  it('inside a link does not break that link', async () => {
    await openBank({ content: `[![Logo](${REMOTE})](https://bank.example/)` });
    expect(links()).toEqual(['https://bank.example/', REMOTE]);
    expect(content().querySelector('a').textContent).toBe('Logo');
  });

  it('is told apart from embedded and local images', async () => {
    await openBank({
      content: '![a](data:image/png;base64,AAAA) ![Chart](img/chart.png)',
    });
    expect(content().querySelectorAll('img')).toHaveLength(1);
    expect(links()).toEqual([]);
    expect(content().textContent).toContain('Chart (img/chart.png)');
  });

  it('has no <style>, which would change the whole app', async () => {
    await openBank({
      content: 'a\n\n<style>button { display: none }</style>\n\n<p>b</p>\n\n$x^2$',
    });
    expect(content().querySelector('style')).toBeNull();
    expect(content().textContent).not.toContain('display');
    expect(content().textContent).toContain('b');
    // Formulas keep their "style" attributes.
    expect(content().querySelector('.katex [style]')).not.toBeNull();
  });

  it('and scripts are removed', async () => {
    await openBank({
      content:
        '<script>window.x = 1</script><img src="data:x" onerror="x()"><a href="javascript:x()">y</a>',
    });
    expect(content().innerHTML).not.toMatch(/script|onerror/);
  });
});

describe('editor', () => {
  const fill = (changes: Partial<Record<string, string>> = {}) => {
    const values = { Title: 'Bank', Content: 'Text', ...changes };
    Object.entries(values).forEach(([label, value]) => type(label, value));
  };

  beforeEach(async () => {
    await show(open());
    await click('New note');
  });

  it('saves a new note and shows it', async () => {
    expect(text()).toContain(
      'If you sync the note in the future, they will be readable online.'
    );
    fill({ Tags: 'Money, bank,', Reference: 'me' });
    await click('Add a field');
    type('Label of field 1', 'IBAN');
    type('Value of field 1', 'CH93');
    api.getNote.mockReturnValue(ok(details()));
    await click('Save');
    expect(api.saveNote).toHaveBeenCalledWith(
      expect.objectContaining({
        id: undefined,
        title: 'Bank',
        tags: ['Money', ' bank'],
        content: 'Text',
        contentType: 'markdown',
        copyableFields: [{ label: 'IBAN', value: 'CH93' }],
        reference: 'me',
      })
    );
    expect(api.getNote).toHaveBeenCalledWith('id');
    expect(findButton('Edit')).toBeDefined();
  });

  it.each([
    ['Enter a title.', { Title: ' ' }],
    ['Enter some content.', { Content: '' }],
    ['at most 100,000 characters', { Content: 'x'.repeat(100_001) }],
    [
      'Use at most 13 tags.',
      { Tags: Array.from({ length: 14 }, (_, index) => index).join() },
    ],
  ])('says "%s" and keeps the input', async (message, changes) => {
    fill({ Reference: 'kept', ...changes });
    await click('Save');
    expect(text()).toContain(message);
    expect(api.saveNote).not.toHaveBeenCalled();
    expect(field('Reference').value).toBe('kept');
  });

  it.each([
    ['', 'x'],
    ['x', ''],
    ['x'.repeat(101), 'x'],
    ['x', 'x'.repeat(1001)],
  ])('names an invalid field %#', async (label, value) => {
    fill();
    await click('Add a field');
    type('Label of field 1', label);
    type('Value of field 1', value);
    await click('Save');
    expect(text()).toContain('Copyable field 1 needs a label');
    expect(api.saveNote).not.toHaveBeenCalled();
  });

  it('allows 10 copyable fields', async () => {
    for (let count = 0; count < 10; count++) {
      await click('Add a field');
    }
    expect(findButton('Add a field')).toBeUndefined();
    root().querySelector<HTMLElement>('[aria-label="Remove field 3"]').click();
    await settle();
    expect(findButton('Add a field')).toBeDefined();
  });

  it('keeps the input if saving fails', async () => {
    fill();
    api.saveNote.mockReturnValue(fail('unexpected'));
    await click('Save');
    expect(text()).toContain('Something went wrong');
    expect(field('Title').value).toBe('Bank');
  });

  it('takes no input while it saves', async () => {
    fill();
    await click('Add a field');
    type('Label of field 1', 'PIN');
    type('Value of field 1', ' 1234 ');
    let answer: (value: unknown) => void;
    api.saveNote.mockReturnValue(new Promise((done) => (answer = done)));
    await click('Save');
    // Exactly as entered: the spaces may belong to a password.
    expect(api.saveNote).toHaveBeenCalledWith(
      expect.objectContaining({
        copyableFields: [{ label: 'PIN', value: ' 1234 ' }],
      })
    );
    const inputs = [
      ...root().querySelectorAll<HTMLInputElement>('form input, textarea'),
    ];
    expect(inputs.length).toBeGreaterThan(4);
    expect(inputs.every((input) => input.disabled)).toBe(true);
    expect(findButton('Add a field').disabled).toBe(true);
    answer(await fail('unexpected'));
    await settle();
    expect(inputs.some((input) => input.disabled)).toBe(false);
    expect(field('Content').value).toBe('Text');
  });

  it('is left without a question if nothing was changed', async () => {
    await click('Cancel');
    expect(findButton('New note')).toBeDefined();
    expect(api.discardDraft).not.toHaveBeenCalled();
  });
});

describe('drafts', () => {
  const start = async () => {
    await show(open());
    await click('New note');
    vi.useFakeTimers();
  };

  it('are saved when typing pauses, and at least every 5 seconds', async () => {
    await start();
    type('Title', 'a');
    await vi.advanceTimersByTimeAsync(1999);
    expect(api.saveDraft).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.saveDraft).toHaveBeenCalledTimes(1);

    for (let second = 0; second < 5; second++) {
      type('Title', `b${second}`);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    // The ID from the first time, so that there is only one draft.
    expect(api.saveDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'id', title: 'b4' })
    );
  });

  it('are saved when the main process asks', async () => {
    await start();
    await askPage();
    expect(api.saveDraft).not.toHaveBeenCalled();
    type('Title', 'typed just now');
    await askPage();
    expect(api.saveDraft).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'typed just now' })
    );
  });

  it('are discarded with the changes', async () => {
    await start();
    type('Title', 'a');
    await vi.advanceTimersByTimeAsync(2000);
    vi.useRealTimers();
    await click('Cancel');
    await click('Keep editing');
    expect(api.discardDraft).not.toHaveBeenCalled();
    await click('Cancel');
    await click('Discard changes');
    expect(api.discardDraft).toHaveBeenCalledWith('id');
    expect(findButton('New note')).toBeDefined();
  });

  it('that cannot be saved are reported', async () => {
    await start();
    api.saveDraft.mockReturnValue(fail('unexpected'));
    type('Title', 'a');
    await vi.advanceTimersByTimeAsync(2000);
    vi.useRealTimers();
    await settle();
    expect(text()).toContain('cannot be kept as a draft');
  });

  it('that could not be saved are tried again', async () => {
    await start();
    api.saveDraft.mockReturnValue(fail('unexpected'));
    type('Title', 'a');
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    // Without another key press, when the main process asks...
    expect(await askPage()).toBe(false);
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    // ...and after a while.
    api.saveDraft.mockReturnValue(ok('id'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.saveDraft).toHaveBeenCalledTimes(3);
    expect(await askPage()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.saveDraft).toHaveBeenCalledTimes(3);
  });

  it('are not written anymore while the note itself is saved', async () => {
    await start();
    type('Title', 'a');
    type('Content', 'b');
    let answer: (value: unknown) => void;
    api.saveDraft.mockReturnValue(new Promise((done) => (answer = done)));
    await vi.advanceTimersByTimeAsync(2000);
    // Takes longer than the pause before the next attempt for the draft.
    api.saveNote.mockReturnValue(new Promise(() => undefined));
    await click('Save');
    expect(api.saveNote).not.toHaveBeenCalled();
    answer(await fail('unexpected'));
    await settle();
    expect(api.saveNote).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
  });

  it('are offered in the list', async () => {
    api.listDrafts.mockReturnValue(ok({ drafts: [draft], unreadable: 1 }));
    api.getDraft.mockReturnValue(ok({ ...note, content: 'Changed' }));
    await show(open());
    expect(text()).toContain('Unsaved changes: Bank');
    expect(text()).toContain('1 draft cannot be read.');
    await click('Continue editing');
    expect(field('Content').value).toBe('Changed');
    await click('Save');
    expect(api.saveNote).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'id', content: 'Changed' })
    );
  });

  it('can be discarded in the list', async () => {
    api.listDrafts.mockReturnValueOnce(ok({ drafts: [draft], unreadable: 0 }));
    await show(open());
    await click('Discard');
    expect(api.discardDraft).toHaveBeenCalledWith('id');
    expect(root().querySelector('[data-draft]')).toBeNull();
  });

  it('must be continued or discarded before editing a note', async () => {
    api.listDrafts.mockReturnValue(ok({ drafts: [draft], unreadable: 0 }));
    await openBank();
    expect(findButton('Edit')).toBeUndefined();
    await click('Discard changes');
    expect(api.discardDraft).toHaveBeenCalledWith('id');
    await click('Edit');
    expect(field('Content').value).toBe('Call **Anna**');
  });
});

describe('list', () => {
  it('searches by text and tag together, and keeps the search', async () => {
    api.listNotes.mockReturnValue(ok(list()));
    api.getNote.mockReturnValue(ok(details()));
    await show(open());
    type('Search all notes', 'anna');
    await settle();
    const tag = field('Tag');
    tag.value = 'money';
    tag.dispatchEvent(new Event('change'));
    await settle();
    const filter = { text: 'anna', tag: 'money' };
    expect(api.listNotes).toHaveBeenLastCalledWith(filter);

    root().querySelector<HTMLElement>('[data-notes] button').click();
    await settle();
    await click('← All notes');
    expect(api.listNotes).toHaveBeenLastCalledWith(filter);
    expect(field('Search all notes').value).toBe('anna');
  });

  it('ignores the answer to an older search', async () => {
    await show(open());
    let answerFirst: (value: unknown) => void;
    api.listNotes.mockReturnValueOnce(
      new Promise((done) => (answerFirst = done))
    );
    type('Search all notes', 'a');
    api.listNotes.mockReturnValue(ok(list()));
    type('Search all notes', 'an');
    await settle();
    answerFirst(await ok(list({ notes: [] })));
    await settle();
    expect(root().querySelector('[data-notes]').textContent).toContain('Bank');
  });

  it('drops a tag that no longer exists', async () => {
    api.listNotes.mockReturnValue(ok(list()));
    api.getNote.mockReturnValue(ok(details()));
    await show(open());
    field('Tag').value = 'money';
    field('Tag').dispatchEvent(new Event('change'));
    await settle();
    root().querySelector<HTMLElement>('[data-notes] button').click();
    await settle();
    api.listNotes.mockReturnValue(ok(list({ notes: [], tags: [] })));
    await click('← All notes');
    expect(api.listNotes).toHaveBeenLastCalledWith({
      text: undefined,
      tag: undefined,
    });
  });

  it('reports notes that cannot be read, next to the others', async () => {
    api.listNotes.mockReturnValue(
      ok(list({ unreadable: [{ id: 'broken', code: 'damaged' }] }))
    );
    await show(open());
    expect(text()).toContain('1 note cannot be read.');
    expect(text()).toContain('broken.json');
    expect(root().querySelector('[data-notes]').textContent).toContain('Bank');
  });
});

describe('import', () => {
  const choose = async (name: string, data: BlobPart) => {
    const input = root().querySelector<HTMLInputElement>('[type=file]');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File([data], name)],
    });
    // The browser empties the list as well, but not this replaced one.
    Object.defineProperty(input, 'value', {
      configurable: true,
      writable: true,
      value: '',
    });
    input.dispatchEvent(new Event('change'));
    // Reading a file takes longer than Angular waits.
    await new Promise((done) => setTimeout(done, 20));
    await settle();
  };

  beforeEach(() => show(open()));

  it('opens a Markdown file in the editor', async () => {
    const file = '---\ntitle: From file\ntags: [a, b]\n---\nText ![](x.png)';
    await choose('note.md', file);
    expect(text()).toContain('note.md is unchanged and still readable');
    expect(text()).toContain('They are not imported.');
    expect(field('Title').value).toBe('From file');
    expect(field('Tags').value).toBe('a, b');
    expect(field('Content').value).toBe(file);
    expect(api.saveNote).not.toHaveBeenCalled();

    api.getNote.mockReturnValue(ok(details()));
    await click('Save');
    expect(api.saveNote).toHaveBeenCalledWith(
      expect.objectContaining({ content: file, sourceFileName: 'note.md' })
    );
    expect(text()).toContain('note.md is unchanged and still readable');
    await click('← All notes');
    expect(text()).not.toContain('still readable');
  });

  it('counts as an unsaved change', async () => {
    await choose('note.md', 'Text');
    await askPage();
    expect(api.saveDraft).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'Text' })
    );
    await click('Cancel');
    expect(findButton('Discard changes')).toBeDefined();
  });

  it.each<[string, BlobPart, string]>([
    ['image.png', 'x', 'Only Markdown files'],
    ['note.md', 'x'.repeat(100_001), 'at most 100,000 characters'],
    ['note.md', 'x'.repeat(400_000), 'at most 100,000 characters'],
    ['note.md', ' \n', 'This file is empty.'],
    ['note.md', new Uint8Array([0x89, 0x50, 0xff]), 'cannot be read as text'],
    ['model.ipynb', '{"cells":[]}', 'Notebooks (.ipynb) cannot be imported.'],
  ])('refuses %s (%#)', async (name, data, message) => {
    await choose(name, data);
    expect(text()).toContain(message);
    expect(findButton('New note')).toBeDefined();
    expect(api.saveNote).not.toHaveBeenCalled();
    expect(api.saveDraft).not.toHaveBeenCalled();
  });
});
