import { describe, expect, it } from 'vitest';

import { noteDownloadFileName, safeFileName } from './download-text.helper';

describe('download file names', () => {
  it('replaces unsafe characters', () => {
    expect(safeFileName(' a/b\\c:d*e?"f<g>h|i ')).toBe('a-b-c-d-e-f-g-h-i');
    expect(safeFileName(undefined)).toBe('');
  });

  it.each([
    [{ sourceFileName: 'README.md', title: 'T' }, 'README.md'],
    [{ sourceFileName: 'guide.MARKDOWN', title: 'T' }, 'guide.MARKDOWN'],
    [{ sourceFileName: 'notes', title: 'T' }, 'notes.md'],
    [{ sourceFileName: '.md', title: 'My Doc' }, 'My Doc.md'],
    [{ sourceFileName: '', title: 'My Doc' }, 'My Doc.md'],
    [{ sourceFileName: null, title: '' }, 'note.md'],
    [{ sourceFileName: '../etc/passwd.md', title: 'T' }, '..-etc-passwd.md'],
  ])('names %o as %s', (note, expected) => {
    expect(noteDownloadFileName(note, ['.md', '.markdown'], 'note')).toBe(
      expected
    );
  });
});
