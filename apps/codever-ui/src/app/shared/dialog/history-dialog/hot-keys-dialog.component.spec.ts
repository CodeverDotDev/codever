import { describe, expect, it, vi } from 'vitest';
import { waitForAsync, ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { HotKeysDialogComponent } from './hot-keys-dialog.component';
import { AddToHistoryService } from '../../../core/user/add-to-history.service';
import { MainLinkShortcutService } from '../../../core/shortcut/main-link-shortcut.service';

describe('HistoryDialogComponent', () => {
  let component: HotKeysDialogComponent;
  let fixture: ComponentFixture<HotKeysDialogComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [HotKeysDialogComponent],
      providers: [
        provideRouter([]),
        { provide: MAT_DIALOG_DATA, useValue: { resources$: of([]), title: '' } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: AddToHistoryService, useValue: {} },
        {
          provide: MainLinkShortcutService,
          useValue: { register: vi.fn(), unregister: vi.fn() },
        },
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(HotKeysDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('HotKeysDialogComponent new-tab links', () => {
  const note = {
    _id: 'n1',
    type: 'note',
    title: 'My note',
    public: false,
    updatedAt: '2026-12-01',
  };
  const collection = { _id: 'c1', type: 'collection', name: 'My collection' };
  const bookmark = {
    _id: 'b1',
    type: 'bookmark',
    name: 'My bookmark',
    location: 'https://example.com',
  };
  let close: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<HotKeysDialogComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.resetTestingModule();
    close = vi.fn();
    TestBed.configureTestingModule({
      imports: [HotKeysDialogComponent],
      providers: [
        provideRouter([]),
        {
          provide: MAT_DIALOG_DATA,
          useValue: { resources$: of([note, collection, bookmark]), title: '' },
        },
        { provide: MatDialogRef, useValue: { close } },
        {
          provide: AddToHistoryService,
          useValue: {
            promoteInHistoryIfLoggedIn: vi.fn(),
            onMiddleClickInDescription: vi.fn(),
          },
        },
        {
          provide: MainLinkShortcutService,
          useValue: { register: vi.fn(), unregister: vi.fn() },
        },
      ],
    });
    fixture = TestBed.createComponent(HotKeysDialogComponent);
    fixture.detectChanges();
    element = fixture.nativeElement;
    // keep RouterLink from navigating the test document
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  const title = (href: string) =>
    element.querySelector(`a[href="${href}"]:not(.open-new-tab)`) as HTMLAnchorElement;
  const click = (target: HTMLElement, init: MouseEventInit = {}) => {
    const event = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };

  it('closes the dialog on a plain click on a note or collection title', () => {
    click(title('/my-notes/n1/details'));
    click(title('/my-collections/c1'));

    expect(close).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledWith(true);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Shift', { shiftKey: true }],
  ])('keeps the dialog open on %s+click', (_, init) => {
    click(title('/my-notes/n1/details'), init);
    click(title('/my-collections/c1'), init);

    expect(close).not.toHaveBeenCalled();
  });

  it('mentions Ctrl/Cmd+click in the title tooltip', () => {
    expect(title('/my-notes/n1/details').title).toContain('Ctrl/Cmd+click');
  });

  it('adds an "Open in new tab" link matching the details link of notes and collections', () => {
    const links = Array.from(
      element.querySelectorAll('a.open-new-tab')
    ) as HTMLAnchorElement[];

    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/my-notes/n1/details',
      '/my-collections/c1',
    ]);
    expect(links.every((a) => a.target === '_blank')).toBe(true);
    expect(links[0].getAttribute('aria-label')).toBe('Open My note in new tab');
  });

  it('keeps the dialog open and the panel closed when the icon is clicked', () => {
    const icon = element.querySelector('a.open-new-tab') as HTMLAnchorElement;
    // the browser would open a new tab; not in the test document
    icon.addEventListener('click', (event) => event.preventDefault());

    click(icon);
    fixture.detectChanges();

    expect(close).not.toHaveBeenCalled();
    expect(element.querySelector('.mat-expanded')).toBeNull();
  });

  it('adds no "Open in new tab" link to bookmark rows', () => {
    const bookmarkTitle = element.querySelector(
      'a[href="https://example.com"]'
    ) as HTMLAnchorElement;

    expect(bookmarkTitle.target).toBe('_blank');
    expect(
      bookmarkTitle.closest('h5').querySelector('.open-new-tab')
    ).toBeNull();
  });
});
