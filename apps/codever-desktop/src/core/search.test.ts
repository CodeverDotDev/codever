import { beforeEach, expect, it } from 'vitest';
import type { NoteBody, NoteMeta } from './note';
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
  index.set('script', meta('Model', ['python', 'money'], '2026-12-02'), {
    ...body,
    content: '# Forecast\n\n```python\nimport pandas\n```',
  });
});

it.each([
  ['title', 'savings', 'bank'],
  ['tag', 'python', 'script'],
  ['content', 'anna', 'bank'],
  ['reference', 'bank.example', 'bank'],
  ['label of a field', 'iban', 'bank'],
  ['value of a field', '0076', 'bank'],
  ['code in the content', 'pandas', 'script'],
])('searches the %s', (_field, text, id) => {
  expect(find(text)).toEqual([id]);
});

it('ignores case and accents, and needs every word', () => {
  expect(find('ZURICH')).toEqual(['bank']);
  expect(find('zürich')).toEqual(['bank']);
  expect(find('  anna   savings ')).toEqual(['bank']);
  expect(find('anna pandas')).toEqual([]);
});

it('filters by tag, alone and with a text', () => {
  expect(find()).toEqual(['script', 'bank']);
  expect(find('', 'money')).toEqual(['script', 'bank']);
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
