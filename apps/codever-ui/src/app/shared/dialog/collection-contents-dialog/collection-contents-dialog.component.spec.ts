import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { PersonalCollectionsService } from '../../../core/personal-collections.service';
import { Bookmark } from '../../../core/model/bookmark';
import { Note } from '../../../core/model/note';
import { MainLinkShortcutService } from '../../../core/shortcut/main-link-shortcut.service';
import {
  CollectionContentsDialogComponent,
  CollectionContentsDialogData,
} from './collection-contents-dialog.component';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type ShortcutMock = MainLinkShortcutService & {
  activateResource: ReturnType<typeof vi.fn>;
  openBookmarkInNewTab: ReturnType<typeof vi.fn>;
  register: ReturnType<typeof vi.fn>;
  unregister: ReturnType<typeof vi.fn>;
};

/**
 * Focused tests for the collection contents dialog's `Enter` handler. Like the
 * other filters it resolves the single visible result across both lists and
 * delegates to `MainLinkShortcutService.activateResource`.
 */
describe('CollectionContentsDialogComponent Enter handler', () => {
  let component: CollectionContentsDialogComponent;
  let shortcut: ShortcutMock;
  let dialogRef: { close: ReturnType<typeof vi.fn> };

  const bookmark = (id: string): Bookmark =>
    ({
      _id: id,
      name: `Bookmark ${id}`,
      location: `https://example.com/${id}`,
      type: 'bookmark',
      tags: [],
    } as Bookmark);
  const note = (id: string): Note =>
    ({ _id: id, title: `Note ${id}`, type: 'note', tags: [] } as Note);

  const data: CollectionContentsDialogData = {
    userId: 'u1',
    collectionId: 'c1',
    collectionName: 'My collection',
  };

  beforeEach(() => {
    shortcut = Object.assign(
      new MainLinkShortcutService({} as never, {} as never),
      {
        activateResource:
          vi.fn<MainLinkShortcutService['activateResource']>(),
        openBookmarkInNewTab:
          vi.fn<MainLinkShortcutService['openBookmarkInNewTab']>(),
        register: vi.fn<MainLinkShortcutService['register']>(),
        unregister: vi.fn<MainLinkShortcutService['unregister']>(),
      }
    );
    dialogRef = { close: vi.fn() };
    component = new CollectionContentsDialogComponent(
      {} as never,
      data,
      dialogRef as never,
      shortcut
    );
  });

  const setVisible = (bookmarks: Bookmark[], notes: Note[]) => {
    component.filteredBookmarks = bookmarks;
    component.filteredNotes = notes;
  };

  it('activates the only visible bookmark', () => {
    setVisible([bookmark('b')], []);

    component.onFilterEnter();

    expect(shortcut.activateResource).toHaveBeenCalledTimes(1);
    const args = shortcut.activateResource.mock.lastCall!;
    expect((args[0] as Bookmark)._id).toBe('b');
    expect(args[1]).toBe(true);
    expect(args[2]).toEqual(['bookmark', 'note']);
    expect(dialogRef.close).toHaveBeenCalledTimes(0);
  });

  it('activates the only visible note and closes the dialog', () => {
    shortcut.activateResource.mockReturnValue('navigated');
    setVisible([], [note('n')]);

    component.onFilterEnter();

    const args = shortcut.activateResource.mock.lastCall!;
    expect((args[0] as Note)._id).toBe('n');
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
  });

  it('does nothing when a bookmark and a note are both visible', () => {
    setVisible([bookmark('b')], [note('n')]);

    component.onFilterEnter();

    expect(shortcut.activateResource).toHaveBeenCalledTimes(0);
  });

  it('does nothing when nothing is visible', () => {
    setVisible([], []);

    component.onFilterEnter();

    expect(shortcut.activateResource).toHaveBeenCalledTimes(0);
  });

  it('does nothing for multiple visible bookmarks', () => {
    setVisible([bookmark('a'), bookmark('b')], []);

    component.onFilterEnter();

    expect(shortcut.activateResource).toHaveBeenCalledTimes(0);
  });

  it('names the target type in the hint and stays silent when ambiguous', () => {
    setVisible([bookmark('b')], []);
    expect(component.filterActivationHint).toBe('bookmark');

    setVisible([], [note('n')]);
    expect(component.filterActivationHint).toBe('note');

    setVisible([bookmark('b')], [note('n')]);
    expect(component.filterActivationHint).toBeNull();
  });
});

describe('CollectionContentsDialogComponent note rows', () => {
  let fixture: ComponentFixture<CollectionContentsDialogComponent>;
  let dialogRef: { close: ReturnType<typeof vi.fn> };
  let navigate: ReturnType<typeof vi.spyOn>;

  const populatedItems = [
    {
      resourceType: 'bookmark',
      resource: { _id: 'b1', name: 'B', userId: 'u1', location: 'https://b.io' },
    },
    {
      resourceType: 'note',
      resource: { _id: 'n1', title: 'My note', userId: 'u1' },
    },
    {
      resourceType: 'note',
      resource: { _id: 'n2', title: 'Foreign note', userId: 'u2' },
    },
  ];

  beforeEach(async () => {
    dialogRef = { close: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [CollectionContentsDialogComponent],
      providers: [
        provideRouter([]),
        {
          provide: MAT_DIALOG_DATA,
          useValue: { userId: 'u1', collectionId: 'c1', collectionName: 'C' },
        },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MainLinkShortcutService, useValue: {} },
        {
          provide: PersonalCollectionsService,
          useValue: { getCollectionById: () => of({ populatedItems }) },
        },
      ],
    }).compileComponents();
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigateByUrl')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(CollectionContentsDialogComponent);
    fixture.detectChanges();
  });

  const click = (selector: string, init: MouseEventInit = {}) => {
    const link: HTMLElement = fixture.nativeElement.querySelector(selector);
    // Keep the test page in place; runs after the link's own handlers.
    fixture.nativeElement.addEventListener(
      'click',
      (event: Event) => event.preventDefault(),
      { once: true }
    );
    link.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, ...init })
    );
  };
  const TITLE = '.note-row a:not(.open-new-tab)';

  it('gives only note rows a control that opens the note in a new tab', () => {
    const controls: HTMLAnchorElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('a.open-new-tab')
    );

    expect(controls.map((a) => a.getAttribute('href'))).toEqual([
      '/my-notes/n1/details',
      '/notes/n2/details',
    ]);
    expect(controls.map((a) => a.target)).toEqual(['_blank', '_blank']);
    expect(controls[0].getAttribute('aria-label')).toBe(
      'Open My note in new tab'
    );
  });

  it('keeps the dialog open when the control is clicked', () => {
    click('a.open-new-tab');

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('navigates and closes the dialog on a plain title click', () => {
    click(TITLE);

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    'leaves a title click with %o to the browser',
    (modifier) => {
      click(TITLE, modifier);

      expect(navigate).not.toHaveBeenCalled();
      expect(dialogRef.close).not.toHaveBeenCalled();
    }
  );
});
