import {
  fileNameWithoutExtension,
  hasMarkdownExtension,
  parseMarkdownFile,
} from '../app/shared/markdown-import/markdown-import';
import { NOTE_LIMITS } from '../../../codever-desktop/src/core/limits';
import type { NoteInput } from '../../../codever-desktop/src/core/note';
import { readNotebookText } from '../../../codever-desktop/src/core/notebook';

/** For the file dialog. */
export const IMPORT_FILE_TYPES = '.md,.markdown,.ipynb';

/** Why a file cannot be imported, in words for the user. */
export class ImportError extends Error {}

export interface ImportedNote {
  note: NoteInput;
  /** What the user should know, although the file can be used. */
  notices: string[];
}

/**
 * Turns a file into a note for the editor. Nothing is saved yet.
 *
 * The page gets only the name and content of a file that the user picked in
 * the system's dialog. It never learns where the file is.
 */
export async function importFile(file: File): Promise<ImportedNote> {
  const isNotebook = file.name.toLowerCase().endsWith('.ipynb');
  if (!isNotebook && !hasMarkdownExtension(file.name)) {
    throw new ImportError(
      'Only Markdown files (.md, .markdown) and notebooks (.ipynb) can be imported.'
    );
  }
  const limit = isNotebook ? NOTE_LIMITS.notebookContent : NOTE_LIMITS.content;
  const text = await readText(file, limit);
  return isNotebook
    ? importNotebook(file.name, text)
    : importMarkdown(file.name, text);
}

async function readText(file: File, limit: number): Promise<string> {
  const tooLarge = new ImportError(
    `This file is too large. It can have at most ${limit.toLocaleString('en-US')} characters.`
  );
  // A character has at most 3 bytes per unit that JavaScript counts. This
  // avoids reading a huge file only to refuse it.
  if (file.size > limit * 3 + 3) {
    throw tooLarge;
  }
  let text: string;
  try {
    // "fatal" refuses other files that were only renamed, such as images.
    text = new TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer()
    );
  } catch {
    throw new ImportError('This file cannot be read as text.');
  }
  if (text.length > limit) {
    throw tooLarge;
  }
  return text;
}

function importMarkdown(fileName: string, text: string): ImportedNote {
  if (text.trim() === '') {
    throw new ImportError('This file is empty.');
  }
  const info = parseMarkdownFile(fileName, text);
  const notices: string[] = [];
  if (info.frontMatterError) {
    notices.push(
      'The front matter at the top of the file could not be read, so its title and tags were not used.'
    );
  }
  if (info.hasRelativeRefs) {
    notices.push(
      'The file refers to other files next to it, such as images. They are not imported.'
    );
  }
  return {
    note: {
      title: info.title ?? '',
      tags: info.tags,
      content: text,
      contentType: 'markdown',
      sourceFileName: fileName,
    },
    notices,
  };
}

function importNotebook(fileName: string, text: string): ImportedNote {
  const content = readNotebookText(text);
  if (content === undefined) {
    throw new ImportError('This file is not a valid notebook.');
  }
  return {
    note: {
      title: fileNameWithoutExtension(fileName),
      tags: [],
      content,
      contentType: 'notebook',
      notebookContent: text,
      sourceFileName: fileName,
    },
    notices: [],
  };
}
