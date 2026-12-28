import { expect, it } from 'vitest';
import { FileNames, toFileName } from './file-names';

it.each([
  ['Bank', 'Bank'],
  ['Zürich 🔑 東京', 'Zürich 🔑 東京'],
  ['a/b\\c:d*e?f"g<h>i|j', 'a-b-c-d-e-f-g-h-i-j'],
  ['../../etc/passwd', '-..-etc-passwd'],
  ['..', 'Untitled note'],
  ['.hidden', 'hidden'],
  ['  two\n lines\t ', 'two lines'],
  ['ends with dots. . .', 'ends with dots'],
  ['\u0000\u202egpj.exe', 'gpj.exe'],
  ['', 'Untitled note'],
  ['CON', '_CON'],
  ['con.txt', '_con.txt'],
  ['Contacts', 'Contacts'],
])('turns %j into %j', (title, name) => {
  expect(toFileName(title)).toBe(name);
});

it('shortens long titles without cutting a character', () => {
  const name = toFileName('🔑'.repeat(1000));
  expect(name).toBe('🔑'.repeat(50));
  expect(toFileName('x'.repeat(1000))).toHaveLength(200);
});

it('gives equal titles different names', () => {
  const names = new FileNames();
  const create = (title: string) => names.create(title, '.md');
  expect(create('Bank')).toBe('Bank.md');
  expect(create('bank')).toBe('bank (2).md');
  expect(create('Bank (2)')).toBe('Bank (2) (2).md');
  expect(create('Bank')).toBe('Bank (3).md');
  // The same letter, once as one character and once with a separate accent.
  expect(create('é')).toBe('é.md');
  expect(create('e\u0301')).toBe('é (2).md');
  expect(names.create('Bank', '.ipynb')).toBe('Bank.ipynb');
});
