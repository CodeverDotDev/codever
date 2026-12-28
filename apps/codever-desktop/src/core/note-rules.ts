/*
 * What a note must look like to be saved. Both sides use these rules: the
 * editor to explain what is wrong, and the main process to refuse such a note
 * whatever the page sends. Like limits.ts, this must not import the encryption
 * library, because it becomes part of the page.
 */
import { NOTE_LIMITS } from './limits';
import type { NoteInput } from './note';
import { readNotebookText } from './notebook';

export interface NoteProblem {
  code:
    | 'title-missing'
    | 'content-missing'
    | 'content-too-long'
    | 'notebook-invalid'
    | 'notebook-too-long'
    | 'too-many-tags'
    | 'too-many-fields'
    | 'field-invalid'
    | 'file-name-too-long';
  /** Which copyable field it is, counted from 1. */
  position?: number;
}

const LINE_BREAK = /[\r\n\u2028\u2029]/;

const isFieldText = (text: string, limit: number): boolean =>
  text.trim() !== '' && text.trim().length <= limit && !LINE_BREAK.test(text);

/** Trims, and saves tags once and in lowercase, as Codever does online. */
export function normalizeNote(note: NoteInput): NoteInput {
  const tags = note.tags.map((tag) => tag.trim().toLowerCase());
  return {
    ...note,
    title: note.title.trim(),
    tags: [...new Set(tags)].filter((tag) => tag !== ''),
    copyableFields: note.copyableFields?.map(({ label, value }) => ({
      label: label.trim(),
      value: value.trim(),
    })),
    reference: note.reference?.trim() || undefined,
  };
}

/** Returns everything that is wrong, or an empty list for a valid note. */
export function findNoteProblems(input: NoteInput): NoteProblem[] {
  // Line breaks around a field's text would disappear by trimming, so the
  // fields are checked as they were entered.
  const fields = input.copyableFields ?? [];
  const note = normalizeNote(input);
  const problems: NoteProblem[] = [];
  const check = (
    isProblem: boolean,
    code: NoteProblem['code'],
    position?: number
  ): void => {
    if (isProblem) {
      problems.push({ code, position });
    }
  };

  check(note.title === '', 'title-missing');
  if (note.contentType === 'notebook') {
    const notebook = note.notebookContent ?? '';
    const tooLong = notebook.length > NOTE_LIMITS.notebookContent;
    check(tooLong, 'notebook-too-long');
    check(
      !tooLong && readNotebookText(notebook) === undefined,
      'notebook-invalid'
    );
  } else {
    check(note.content.trim() === '', 'content-missing');
    check(note.content.length > NOTE_LIMITS.content, 'content-too-long');
  }
  check(note.tags.length > NOTE_LIMITS.tags, 'too-many-tags');
  check(fields.length > NOTE_LIMITS.copyableFields, 'too-many-fields');
  fields.forEach(({ label, value }, index) =>
    check(
      !isFieldText(label, NOTE_LIMITS.fieldLabel) ||
        !isFieldText(value, NOTE_LIMITS.fieldValue),
      'field-invalid',
      index + 1
    )
  );
  check(
    (note.sourceFileName?.length ?? 0) > NOTE_LIMITS.sourceFileName,
    'file-name-too-long'
  );
  return problems;
}
