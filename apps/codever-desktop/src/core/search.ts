/*
 * Search in the open vault. The files are encrypted, so nothing in them can be
 * searched. After opening the vault, the readable text of all notes is kept in
 * memory instead. An index on disk would be faster to load, but it would
 * contain the words of the notes. Locking the vault drops this object.
 */
import type { NoteBody, NoteMeta } from './note';

export interface NoteFilter {
  /** Words that must all appear somewhere in the note, in any order. */
  text?: string;
  tag?: string;
}

/**
 * Makes "Über", "über" and "uber" the same. NFKD splits a letter from its
 * accent, and \p{M} matches the accents.
 */
const simplify = (text: string): string =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

const newestFirst = (a: NoteMeta, b: NoteMeta): number =>
  b.updatedAt.localeCompare(a.updatedAt);

export class SearchIndex {
  private readonly notes = new Map<string, { meta: NoteMeta; text: string }>();

  /** Adds a note, or replaces it after a change. */
  set(id: string, meta: NoteMeta, body: NoteBody): void {
    const fields = body.copyableFields ?? [];
    const texts = [
      meta.title,
      ...meta.tags,
      // For a notebook, this is the text of its cells.
      body.content,
      body.reference ?? '',
      ...fields.flatMap(({ label, value }) => [label, value]),
    ];
    // Search words contain no line break, so none can match across two fields.
    this.notes.set(id, { meta, text: simplify(texts.join('\n')) });
  }

  delete(id: string): void {
    this.notes.delete(id);
  }

  find({ text = '', tag }: NoteFilter = {}): ({ id: string } & NoteMeta)[] {
    const words = simplify(text).split(/\s+/).filter(Boolean);
    return [...this.notes]
      .filter(
        ([, note]) =>
          (tag === undefined || note.meta.tags.includes(tag)) &&
          words.every((word) => note.text.includes(word))
      )
      .map(([id, { meta }]) => ({ id, ...meta }))
      .sort(newestFirst);
  }

  /** All tags in use, for the filter. */
  tags(): string[] {
    const tags = [...this.notes.values()].flatMap(({ meta }) => meta.tags);
    return [...new Set(tags)].sort((a, b) => a.localeCompare(b));
  }
}
