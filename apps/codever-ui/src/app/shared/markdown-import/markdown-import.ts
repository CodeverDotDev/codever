import { load } from 'js-yaml';

export interface FrontMatterSplit {
  /** Raw YAML between the delimiters; undefined when there is no block. */
  frontMatter?: string;
  /** The text after the block, or the whole text when there is none. */
  body: string;
}

export interface MarkdownFileInfo {
  /** Front matter `title`, otherwise the file name without its extension. */
  title?: string;
  /** Front matter tags, trimmed; empty when there are none. */
  tags: string[];
  /** Set when the file starts with a front matter block that can't be used. */
  frontMatterError?: string;
  /** True when a link or image points to a relative location. */
  hasRelativeRefs: boolean;
}

export const MARKDOWN_FILE_EXTENSIONS = ['.md', '.markdown'];

const OPENING_LINE = /^---[ \t]*\r?\n/;
const CLOSING_LINE = /^(?:---|\.\.\.)[ \t]*$/;

/**
 * Splits a leading YAML front matter block off the text. A block only counts
 * when `---` is the very first line and a `---` or `...` line closes it.
 */
export function splitFrontMatter(text: string): FrontMatterSplit {
  const opening = OPENING_LINE.exec(text ?? '');
  if (!opening) {
    return { body: text ?? '' };
  }
  const rest = text.slice(opening[0].length);
  const lines = rest.split('\n');
  let offset = 0;
  for (const line of lines) {
    const lineEnd = offset + line.length;
    if (CLOSING_LINE.test(line.replace(/\r$/, ''))) {
      return {
        frontMatter: rest.slice(0, offset).replace(/\r?\n$/, ''),
        body: rest.slice(Math.min(lineEnd + 1, rest.length)),
      };
    }
    offset = lineEnd + 1;
  }
  return { body: text };
}

type FrontMatterData = Record<string, unknown>;

/**
 * Parses front matter YAML. Only a mapping (or an empty block) is accepted,
 * so a leading `---` rule followed by plain text is not mistaken for it.
 */
function parseFrontMatter(frontMatter: string): FrontMatterData {
  const data = load(frontMatter);
  if (data === undefined || data === null) {
    return {};
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Front matter is not a list of key: value pairs');
  }
  return data as FrontMatterData;
}

/** Returns the content without a leading front matter block that parses. */
export function stripFrontMatter(content: string): string {
  const { frontMatter, body } = splitFrontMatter(content);
  if (frontMatter === undefined) {
    return content ?? '';
  }
  try {
    parseFrontMatter(frontMatter);
    return body;
  } catch {
    return content;
  }
}

export function hasMarkdownExtension(fileName: string): boolean {
  const lower = (fileName ?? '').toLowerCase();
  return MARKDOWN_FILE_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

export function fileNameWithoutExtension(fileName: string): string {
  const name = (fileName ?? '').replace(/^.*[\\/]/, '');
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function readTags(value: unknown): string[] {
  const items =
    typeof value === 'string'
      ? value.split(',')
      : Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string')
        : [];
  return items.map((tag) => tag.trim()).filter((tag) => tag.length > 0);
}

function readTitle(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number') {
    const title = String(value).trim();
    return title || undefined;
  }
  return undefined;
}

const FENCED_CODE = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm;
const INLINE_CODE = /`[^`\n]*`/g;
// Targets are either <in angle brackets> (may contain spaces) or bare.
const LINK_TARGET = /!?\[[^\]\n]*\]\(\s*(?:<([^>\n]*)>|([^)\s]+))/g;
const REFERENCE_DEFINITION = /^ {0,3}\[[^\]\n]+\]:\s*(?:<([^>\n]*)>|(\S+))/gm;
const HTML_SOURCE = /<(?:img|a|source)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)["']/gi;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function isRelativeTarget(target: string): boolean {
  const value = target.trim();
  return (
    value.length > 0 &&
    !SCHEME.test(value) &&
    !value.startsWith('#') &&
    !value.startsWith('/')
  );
}

/** True when a Markdown or HTML link/image target has no scheme or root. */
export function hasRelativeReferences(text: string): boolean {
  const withoutCode = (text ?? '')
    .replace(FENCED_CODE, '')
    .replace(INLINE_CODE, '');
  for (const pattern of [LINK_TARGET, REFERENCE_DEFINITION, HTML_SOURCE]) {
    for (const match of withoutCode.matchAll(pattern)) {
      if (isRelativeTarget(match[1] ?? match[2] ?? '')) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Reads what an uploaded Markdown file says about the note. It never changes
 * the text: the caller stores the full text, front matter included.
 */
export function parseMarkdownFile(
  fileName: string,
  text: string
): MarkdownFileInfo {
  const fallbackTitle = fileNameWithoutExtension(fileName) || undefined;
  const info: MarkdownFileInfo = {
    title: fallbackTitle,
    tags: [],
    hasRelativeRefs: hasRelativeReferences(text),
  };
  const { frontMatter } = splitFrontMatter(text);
  if (frontMatter === undefined) {
    return info;
  }
  try {
    const data = parseFrontMatter(frontMatter);
    info.title = readTitle(data['title']) ?? fallbackTitle;
    info.tags = readTags(data['tags']);
  } catch (error) {
    info.frontMatterError =
      error instanceof Error ? error.message : String(error);
  }
  return info;
}
