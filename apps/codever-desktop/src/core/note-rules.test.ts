import { expect, it } from 'vitest';
import type { NoteInput } from './note';
import { findNoteProblems, normalizeNote } from './note-rules';

const note: NoteInput = {
  title: 'Title',
  tags: [],
  content: 'Content',
  contentType: 'markdown',
};
const field = { label: 'User', value: 'me' };
const tags = (count: number) =>
  Array.from({ length: count }, (_, index) => `tag${index}`);
const notebook = (json: string): Partial<NoteInput> => ({
  contentType: 'notebook',
  content: '',
  notebookContent: json,
});
/** A valid notebook of exactly this length. */
const notebookOfLength = (length: number) => '{"cells":[]}'.padEnd(length, ' ');

it.each<[string, Partial<NoteInput>]>([
  ['100,000 characters', { content: 'x'.repeat(100_000) }],
  ['13 tags', { tags: tags(13) }],
  ['repeated tags', { tags: [...tags(13), ' TAG0 '] }],
  ['10 fields', { copyableFields: Array(10).fill(field) }],
  [
    'the longest field',
    { copyableFields: [{ label: 'x'.repeat(100), value: 'x'.repeat(1000) }] },
  ],
  ['a notebook without text', notebook('{"cells":[]}')],
  ['the longest notebook', notebook(notebookOfLength(5_000_000))],
])('accepts %s', (_name, change) => {
  expect(findNoteProblems({ ...note, ...change })).toEqual([]);
});

it.each<[string, Partial<NoteInput>, number?]>([
  ['title-missing', { title: ' ' }],
  ['content-missing', { content: ' \n' }],
  ['content-too-long', { content: 'x'.repeat(100_001) }],
  ['too-many-tags', { tags: tags(14) }],
  ['too-many-fields', { copyableFields: Array(11).fill(field) }],
  ['field-invalid', { copyableFields: [field, { ...field, label: '' }] }, 2],
  ['field-invalid', { copyableFields: [{ ...field, value: ' ' }] }, 1],
  ['field-invalid', { copyableFields: [{ ...field, value: 'a\nb' }] }, 1],
  [
    'field-invalid',
    { copyableFields: [{ ...field, label: 'x'.repeat(101) }] },
    1,
  ],
  [
    'field-invalid',
    { copyableFields: [{ ...field, value: 'x'.repeat(1001) }] },
    1,
  ],
  ['notebook-invalid', notebook('no JSON')],
  ['notebook-invalid', notebook('null')],
  ['notebook-invalid', notebook('{"cells":{}}')],
  ['notebook-too-long', notebook(notebookOfLength(5_000_001))],
  ['file-name-too-long', { sourceFileName: 'x'.repeat(256) }],
])('finds %s', (code, change, position) => {
  expect(findNoteProblems({ ...note, ...change })).toEqual([
    { code, position },
  ]);
});

it('names all problems at once', () => {
  const codes = findNoteProblems({ ...note, title: '', content: '' }).map(
    ({ code }) => code
  );
  expect(codes).toEqual(['title-missing', 'content-missing']);
});

it('trims, and saves tags once and in lowercase', () => {
  expect(
    normalizeNote({
      ...note,
      title: ' Title ',
      tags: [' Bank', 'bank', ''],
      content: ' kept as it is ',
      copyableFields: [{ label: ' User ', value: ' me ' }],
      reference: ' ',
    })
  ).toEqual({
    ...note,
    tags: ['bank'],
    content: ' kept as it is ',
    copyableFields: [field],
  });
});
