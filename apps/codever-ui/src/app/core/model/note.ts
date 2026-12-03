import { CopyableField } from './copyable-field';

export interface Note {
  _id?: string;
  type: string; // should always be 'note'
  userId?: string;
  title: string;
  reference?: string;
  initiator?: string;
  origin?: {
    location?: string; // URL (web) or file path (IDE extension)
    file?: string;
    project?: string;
    workspace?: string;
  };
  content: string;
  copyableFields?: CopyableField[];
  // 'markdown' (default) or 'notebook' — determines how content is rendered
  contentType?: 'markdown' | 'notebook';
  // Raw .ipynb JSON for notebook notes; content holds extracted searchable text
  notebookContent?: string;
  // Name of the .md/.ipynb file the note was uploaded from; '' or null clears it
  sourceFileName?: string | null;
  color?: string;
  tags: string[];
  public?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
