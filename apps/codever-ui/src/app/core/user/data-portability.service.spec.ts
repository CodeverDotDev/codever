import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { DataPortabilityService } from './data-portability.service';
import { UserDataStore } from './userdata.store';
import { MyBookmarksStore } from './my-bookmarks.store';
import { ExportBookmarksDialogComponent } from '../../shared/dialog/export-bookmarks-dialog/export-bookmarks-dialog.component';
import { ExportNotesDialogComponent } from '../../shared/dialog/export-notes-dialog/export-notes-dialog.component';
import { ImportBookmarksDialogComponent } from '../../shared/dialog/import-bookmarks-dialog/import-bookmarks-dialog.component';
import { Bookmark } from '../model/bookmark';

describe('DataPortabilityService', () => {
  let service: DataPortabilityService;
  let open: ReturnType<typeof vi.fn>;
  let afterClosedResult: unknown;
  let historyBulk: ReturnType<typeof vi.fn>;
  let lastCreatedBulk: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    afterClosedResult = undefined;
    open = vi.fn(() => ({ afterClosed: () => of(afterClosedResult) }));
    historyBulk = vi.fn();
    lastCreatedBulk = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open } },
        {
          provide: UserDataStore,
          useValue: { updateUserDataHistoryBulk$: historyBulk },
        },
        {
          provide: MyBookmarksStore,
          useValue: { addToLastCreatedBulk: lastCreatedBulk },
        },
      ],
    });
    service = TestBed.inject(DataPortabilityService);
  });

  it.each([
    ['openBookmarksExport', ExportBookmarksDialogComponent],
    ['openNotesExport', ExportNotesDialogComponent],
    ['openBookmarksImport', ImportBookmarksDialogComponent],
  ] as const)('%s opens its dialog with the user ID', (method, component) => {
    service[method]('user-1');

    expect(open).toHaveBeenCalledWith(
      component,
      expect.objectContaining({ autoFocus: true, data: { userId: 'user-1' } })
    );
  });

  it('adds imported bookmarks to the history and latest bookmarks, newest first', () => {
    const older = { _id: 'a', createdAt: new Date('2026-01-01') } as Bookmark;
    const newer = { _id: 'b', createdAt: new Date('2026-06-01') } as Bookmark;
    afterClosedResult = { created: [older, newer] };

    service.openBookmarksImport('user-1');

    expect(historyBulk).toHaveBeenCalledWith([newer, older]);
    expect(lastCreatedBulk).toHaveBeenCalledWith([newer, older]);
  });

  it.each([
    ['closed without importing', undefined],
    ['nothing created', { created: [] }],
  ])('changes nothing when %s', (_, result) => {
    afterClosedResult = result;

    service.openBookmarksImport('user-1');

    expect(historyBulk).not.toHaveBeenCalled();
    expect(lastCreatedBulk).not.toHaveBeenCalled();
  });
});
