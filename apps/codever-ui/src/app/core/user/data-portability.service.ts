import { Injectable, inject } from '@angular/core';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import {
  ExportBookmarksDialogComponent,
  ExportBookmarksDialogData,
} from '../../shared/dialog/export-bookmarks-dialog/export-bookmarks-dialog.component';
import { ImportBookmarksDialogComponent } from '../../shared/dialog/import-bookmarks-dialog/import-bookmarks-dialog.component';
import {
  ExportNotesDialogComponent,
  ExportNotesDialogData,
} from '../../shared/dialog/export-notes-dialog/export-notes-dialog.component';
import { Bookmark } from '../model/bookmark';
import { UserDataStore } from './userdata.store';
import { MyBookmarksStore } from './my-bookmarks.store';

/**
 * Opens the export and import dialogs for the signed-in user's data, the
 * same way from the dashboard, the section pages and the Terms acceptance
 * dialog.
 */
@Injectable({ providedIn: 'root' })
export class DataPortabilityService {
  private readonly dialog = inject(MatDialog);
  private readonly userDataStore = inject(UserDataStore);
  private readonly myBookmarksStore = inject(MyBookmarksStore);

  openBookmarksExport(userId: string): void {
    this.dialog.open(
      ExportBookmarksDialogComponent,
      this.config<ExportBookmarksDialogData>({ userId })
    );
  }

  openNotesExport(userId: string): void {
    this.dialog.open(
      ExportNotesDialogComponent,
      this.config<ExportNotesDialogData>({ userId })
    );
  }

  /**
   * Opens the bookmark import. Bookmarks it created are added to the
   * history and the latest bookmarks, newest first.
   */
  openBookmarksImport(userId: string): void {
    const dialogRef = this.dialog.open(
      ImportBookmarksDialogComponent,
      this.config({ userId })
    );
    dialogRef
      .afterClosed()
      .subscribe((result?: { created?: Bookmark[] }) => {
        if (!result?.created?.length) {
          // closed without importing, or nothing new was created
          return;
        }
        const newestFirst = [...result.created].sort((a, b) =>
          a.createdAt > b.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : 0
        );
        this.userDataStore.updateUserDataHistoryBulk$(newestFirst.slice(0, 50));
        this.myBookmarksStore.addToLastCreatedBulk(newestFirst.slice(0, 30));
      });
  }

  private config<T>(data: T): MatDialogConfig<T> {
    const config = new MatDialogConfig<T>();
    config.autoFocus = true;
    config.data = data;
    return config;
  }
}
