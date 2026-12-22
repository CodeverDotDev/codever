import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { PersonalNotesService } from '../../../core/personal-notes.service';

export interface ExportNotesDialogData {
  userId: string;
}

type ExportState = 'loading' | 'ready' | 'error';

/**
 * Exports all the user's notes as a JSON file. Opens at once and loads the
 * notes itself; Download and View in browser are available once loaded.
 */
@Component({
  selector: 'app-export-notes-dialog',
  templateUrl: './export-notes-dialog.component.html',
  styleUrls: ['./export-notes-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogTitle, MatDialogContent, MatDialogActions],
})
export class ExportNotesDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<ExportNotesDialogComponent>);
  private readonly data = inject<ExportNotesDialogData>(MAT_DIALOG_DATA);
  private readonly personalNotesService = inject(PersonalNotesService);

  readonly state = signal<ExportState>('loading');
  readonly filename = `codever_notes_${new Date().toISOString()}.json`;
  private blobUrl: string | null = null;

  constructor() {
    const subscription = this.personalNotesService
      .getAllMyNotes(this.data.userId)
      .subscribe({
        next: (notes) => {
          const blob = new Blob([JSON.stringify(notes, null, 2)], {
            type: 'application/json',
          });
          this.blobUrl = window.URL.createObjectURL(blob);
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
    inject(DestroyRef).onDestroy(() => {
      subscription.unsubscribe();
      if (this.blobUrl) {
        window.URL.revokeObjectURL(this.blobUrl);
      }
    });
  }

  download(): void {
    if (!this.blobUrl) {
      return;
    }
    const link = document.createElement('a');
    link.href = this.blobUrl;
    link.download = this.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  viewInBrowser(): void {
    if (this.blobUrl) {
      window.open(this.blobUrl);
    }
  }

  close(): void {
    this.dialogRef.close();
  }
}
