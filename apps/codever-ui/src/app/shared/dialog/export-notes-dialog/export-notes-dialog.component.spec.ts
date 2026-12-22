import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { ExportNotesDialogComponent } from './export-notes-dialog.component';
import { PersonalNotesService } from '../../../core/personal-notes.service';
import { Note } from '../../../core/model/note';

describe('ExportNotesDialogComponent', () => {
  let notes$: Subject<Note[]>;
  let getAllMyNotes: ReturnType<typeof vi.fn>;
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;

  const render = () => {
    const fixture = TestBed.createComponent(ExportNotesDialogComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const button = (cls: string) =>
      element.querySelector(`.${cls}`) as HTMLButtonElement;
    return { fixture, element, button };
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    notes$ = new Subject<Note[]>();
    getAllMyNotes = vi.fn(() => notes$);
    createObjectURL = vi.fn(() => 'blob:notes');
    revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    });
    TestBed.configureTestingModule({
      imports: [ExportNotesDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { userId: 'user-1' } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: PersonalNotesService, useValue: { getAllMyNotes } },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('opens at once, loads the user\'s notes and disables the actions meanwhile', () => {
    const { element, button } = render();

    expect(getAllMyNotes).toHaveBeenCalledWith('user-1');
    expect(element.querySelector('.export-preparing')).not.toBeNull();
    expect(button('export-download').disabled).toBe(true);
    expect(button('export-view').disabled).toBe(true);
    expect(element.textContent).toContain('.ipynb');
  });

  it('enables Download once loaded and saves the JSON with the codever_notes_ name', async () => {
    const { fixture, element, button } = render();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    notes$.next([{ _id: 'n1', title: 'Note' } as Note]);
    fixture.detectChanges();

    expect(element.querySelector('.export-preparing')).toBeNull();
    expect(button('export-download').disabled).toBe(false);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(JSON.parse(await blob.text())).toEqual([{ _id: 'n1', title: 'Note' }]);

    button('export-download').click();
    const saved = click.mock.contexts[0] as HTMLAnchorElement;

    expect(saved.href).toBe('blob:notes');
    expect(saved.download).toMatch(/^codever_notes_\d{4}-\d{2}-\d{2}T.*\.json$/);
    click.mockRestore();
  });

  it('shows an error and keeps the actions disabled when loading fails', () => {
    const { fixture, element, button } = render();

    notes$.error(new Error('offline'));
    fixture.detectChanges();

    expect(element.querySelector('.export-error').textContent).toContain(
      'problem preparing the export'
    );
    expect(button('export-download').disabled).toBe(true);
    expect(button('export-view').disabled).toBe(true);
  });

  it('revokes the file URL when the dialog is destroyed', () => {
    const { fixture } = render();
    notes$.next([]);

    fixture.destroy();

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:notes');
  });
});
