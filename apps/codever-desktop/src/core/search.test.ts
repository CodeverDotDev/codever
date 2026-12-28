import { beforeEach, expect, it } from 'vitest';
import type { NoteBody, NoteMeta } from './note';
import { readNotebookText } from './notebook';
import { SearchIndex } from './search';

const meta = (title: string, tags: string[], updatedAt = ''): NoteMeta => ({
  title,
  tags,
  createdAt: '',
  updatedAt,
});
const body: NoteBody = { content: '', contentType: 'markdown' };

let index: SearchIndex;
const find = (text?: string, tag?: string) =>
  index.find({ text, tag }).map(({ id }) => id);

beforeEach(() => {
  index = new SearchIndex();
  index.set('bank', meta('Savings Account', ['bank', 'money'], '2026-12-01'), {
    ...body,
    content: 'The branch is in Zürich.\nAsk for Anna.',
    reference: 'https://bank.example/login',
    copyableFields: [{ label: 'IBAN', value: 'CH93 0076' }],
  });
  const notebook = {
    cells: [
      { cell_type: 'markdown', source: '# Forecast' },
      { cell_type: 'code', source: ['import pandas\n', 'x = 1'] },
      { cell_type: 'raw', source: 'not searched' },
    ],
  };
  index.set('notebook', meta('Model', ['python', 'money'], '2026-12-02'), {
    contentType: 'notebook',
    content: readNotebookText(JSON.stringify(notebook))!,
    notebookContent: JSON.stringify(notebook),
  });
});

it.each([
  ['title', 'savings', 'bank'],
  ['tag', 'python', 'notebook'],
  ['content', 'anna', 'bank'],
  ['reference', 'bank.example', 'bank'],
  ['label of a field', 'iban', 'bank'],
  ['value of a field', '0076', 'bank'],
  ['text of a notebook', 'forecast', 'notebook'],
  ['code of a notebook', 'pandas', 'notebook'],
])('searches the %s', (_field, text, id) => {
  expect(find(text)).toEqual([id]);
});

it('ignores case and accents, and needs every word', () => {
  expect(find('ZURICH')).toEqual(['bank']);
  expect(find('zürich')).toEqual(['bank']);
  expect(find('  anna   savings ')).toEqual(['bank']);
  expect(find('anna pandas')).toEqual([]);
  // The structure of the notebook file is not its text.
  expect(find('cell_type')).toEqual([]);
});

it('filters by tag, alone and with a text', () => {
  expect(find()).toEqual(['notebook', 'bank']);
  expect(find('', 'money')).toEqual(['notebook', 'bank']);
  expect(find('anna', 'money')).toEqual(['bank']);
  expect(find('anna', 'python')).toEqual([]);
  // Only whole tags.
  expect(find('', 'mon')).toEqual([]);
  expect(index.tags()).toEqual(['bank', 'money', 'python']);
});

it('forgets removed notes', () => {
  index.delete('bank');
  expect(find('anna')).toEqual([]);
  expect(index.tags()).toEqual(['money', 'python']);
});
