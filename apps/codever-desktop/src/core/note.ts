// Types only, so that the vault screens can use them as well.

/** What will be readable online after syncing. */
export interface NoteMeta {
  title: string;
  tags: string[];
  /** Dates as ISO 8601 text, such as 2026-12-27T10:00:00.000Z. */
  createdAt: string;
  updatedAt: string;
}

/** What stays encrypted everywhere. */
export interface NoteBody {
  content: string;
  /**
   * 'notebook' is reserved for Jupyter notebooks, see docs/vault-format.md. The
   * app shows such notes, but cannot create or change them.
   */
  contentType: 'markdown' | 'notebook';
  copyableFields?: { label: string; value: string }[];
  reference?: string;
  sourceFileName?: string;
}

/** What the page sends to save a note. Without an ID, it is a new one. */
export interface NoteInput extends NoteBody {
  id?: string;
  title: string;
  tags: string[];
  contentType: 'markdown';
}

/** What a backup contains, once it was opened. */
export interface BackupSummary {
  createdAt: string;
  /** How many notes it has, without deleted ones. */
  notes: number;
  /** How many notes could not be read when it was made, and are missing. */
  skipped: number;
}
