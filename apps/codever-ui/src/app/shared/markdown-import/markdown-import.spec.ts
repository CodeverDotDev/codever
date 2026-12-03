import { describe, expect, it } from 'vitest';

import {
  fileNameWithoutExtension,
  hasMarkdownExtension,
  hasRelativeReferences,
  parseMarkdownFile,
  splitFrontMatter,
  stripFrontMatter,
} from './markdown-import';

describe('splitFrontMatter', () => {
  it('splits a leading block from the body', () => {
    expect(splitFrontMatter('---\ntitle: A\n---\n# Body\n')).toEqual({
      frontMatter: 'title: A',
      body: '# Body\n',
    });
  });

  it('accepts a closing "..." line and CRLF line endings', () => {
    expect(splitFrontMatter('---\r\ntitle: A\r\n...\r\nBody')).toEqual({
      frontMatter: 'title: A',
      body: 'Body',
    });
  });

  it('accepts an empty block and a block at the end of the text', () => {
    expect(splitFrontMatter('---\n---\nBody')).toEqual({
      frontMatter: '',
      body: 'Body',
    });
    expect(splitFrontMatter('---\ntitle: A\n---')).toEqual({
      frontMatter: 'title: A',
      body: '',
    });
  });

  it('ignores a block that does not start on the first line', () => {
    const text = '\n---\ntitle: A\n---\nBody';
    expect(splitFrontMatter(text)).toEqual({ body: text });
  });

  it('ignores an opening line without a closing line', () => {
    const text = '---\ntitle: A\nBody';
    expect(splitFrontMatter(text)).toEqual({ body: text });
  });
});

describe('stripFrontMatter', () => {
  it('hides a valid front matter block', () => {
    expect(stripFrontMatter('---\ntitle: A\ntags: [x]\n---\n# Body')).toBe(
      '# Body'
    );
  });

  it('leaves content without front matter unchanged', () => {
    expect(stripFrontMatter('# Body\n---\nmore')).toBe('# Body\n---\nmore');
  });

  it('keeps a malformed block', () => {
    const content = '---\ntitle: [unclosed\n---\n# Body';
    expect(stripFrontMatter(content)).toBe(content);
  });

  it('keeps a leading rule followed by plain text', () => {
    const content = '---\nJust a paragraph between rules\n---\n# Body';
    expect(stripFrontMatter(content)).toBe(content);
  });
});

describe('parseMarkdownFile', () => {
  it('reads the title and a tag list without changing the text', () => {
    const text = '---\ntitle: My Doc\ntags: [A, b]\n---\n# Body';
    const before = text;

    expect(parseMarkdownFile('readme.md', text)).toEqual({
      title: 'My Doc',
      tags: ['A', 'b'],
      hasRelativeRefs: false,
    });
    expect(text).toBe(before);
  });

  it('reads comma-separated tags and ignores non-string items', () => {
    expect(
      parseMarkdownFile('a.md', '---\ntags: "a, b ,, c"\n---\n').tags
    ).toEqual(['a', 'b', 'c']);
    expect(
      parseMarkdownFile('a.md', '---\ntags:\n  - a\n  - 3\n  - {x: 1}\n---\n')
        .tags
    ).toEqual(['a']);
  });

  it('falls back to the file name when there is no title', () => {
    expect(parseMarkdownFile('notes.today.md', '# Body').title).toBe(
      'notes.today'
    );
    expect(
      parseMarkdownFile('README.markdown', '---\ntags: [a]\n---\nBody').title
    ).toBe('README');
  });

  it('reports malformed front matter and applies nothing from it', () => {
    const info = parseMarkdownFile(
      'doc.md',
      '---\ntitle: Ignored\ntags: [a\n---\nBody'
    );

    expect(info.frontMatterError).toBeTruthy();
    expect(info.tags).toEqual([]);
    expect(info.title).toBe('doc');
  });

  it('treats a non-mapping block as malformed', () => {
    const info = parseMarkdownFile('doc.md', '---\n- a\n- b\n---\nBody');

    expect(info.frontMatterError).toBeTruthy();
    expect(info.tags).toEqual([]);
  });
});

describe('hasRelativeReferences', () => {
  it('flags a relative image', () => {
    expect(hasRelativeReferences('![diagram](./img/diagram.png)')).toBe(true);
  });

  it.each([
    '[guide](docs/guide.md)',
    '[guide](<docs/my guide.md> "Guide")',
    '[guide][g]\n\n[g]: ../guide.md',
    '<img src="images/logo.png" alt="logo">',
  ])('flags %s', (text) => {
    expect(hasRelativeReferences(text)).toBe(true);
  });

  it.each([
    '![x](https://example.com/x.png) [y](http://example.com)',
    '[mail](mailto:a@example.com) ![d](data:image/png;base64,AAAA)',
    '[top](#intro) [root](/notes) [proto](//cdn.example.com/x.png)',
    '<img src="https://example.com/x.png">',
    '```md\n![x](./in-code.png)\n```\nand `[y](./inline.md)`',
    'No links at all',
  ])('does not flag %s', (text) => {
    expect(hasRelativeReferences(text)).toBe(false);
  });
});

describe('file names', () => {
  it.each([
    ['README.md', true],
    ['notes.MARKDOWN', true],
    ['notes.txt', false],
    ['md', false],
  ])('%s has a Markdown extension: %s', (name, expected) => {
    expect(hasMarkdownExtension(name)).toBe(expected);
  });

  it('removes the extension and any path', () => {
    expect(fileNameWithoutExtension('docs/README.md')).toBe('README');
    expect(fileNameWithoutExtension('.env')).toBe('.env');
  });
});
