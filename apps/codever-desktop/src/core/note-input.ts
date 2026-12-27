import { VaultError } from './errors';
import { isObject, isUuid } from './json';
import type { NoteInput } from './note';

const isText = (value: unknown): value is string => typeof value === 'string';
const isOptionalText = (value: unknown): value is string | undefined =>
  value === undefined || isText(value);

const isCopyableField = (
  value: unknown
): value is { label: string; value: string } =>
  isObject(value) && isText(value.label) && isText(value.value);

/**
 * Checks the shape of a note from the page. TypeScript's types are gone when
 * the app runs, so a value from another process can be anything ("unknown").
 *
 * The result is built field by field. Anything else in the value is dropped
 * and never reaches a file. The length limits come with the editor.
 */
export function parseNoteInput(value: unknown): NoteInput {
  if (
    !isObject(value) ||
    (value.id !== undefined && !isUuid(value.id)) ||
    !isText(value.title) ||
    value.title.trim() === '' ||
    !Array.isArray(value.tags) ||
    !value.tags.every(isText) ||
    !isText(value.content) ||
    (value.contentType !== 'markdown' && value.contentType !== 'notebook') ||
    !isOptionalText(value.notebookContent) ||
    !isOptionalText(value.reference) ||
    !isOptionalText(value.sourceFileName) ||
    (value.copyableFields !== undefined &&
      !(
        Array.isArray(value.copyableFields) &&
        value.copyableFields.every(isCopyableField)
      ))
  ) {
    throw new VaultError('invalid-input');
  }
  return {
    id: value.id,
    title: value.title,
    tags: [...value.tags],
    content: value.content,
    contentType: value.contentType,
    notebookContent: value.notebookContent,
    copyableFields: value.copyableFields?.map((field) => ({
      label: field.label,
      value: field.value,
    })),
    reference: value.reference,
    sourceFileName: value.sourceFileName,
  };
}
