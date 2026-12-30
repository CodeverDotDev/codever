import { beforeEach, describe, expect, it } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { CollectionDetailComponent } from './collection-detail.component';
import { PersonalCollectionsService } from '../../core/personal-collections.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { MainLinkShortcutService } from '../../core/shortcut/main-link-shortcut.service';
import { UserDataStore } from '../../core/user/userdata.store';
import { UserDataPinnedStore } from '../../core/user/userdata.pinned.store';

/**
 * Template smoke tests: rendering the component (header + one bookmark + one
 * note) must not throw. Catches runtime-only template errors such as a missing
 * pipe (NG0302), which `strictTemplates` and the AOT build do not detect.
 */
describe('CollectionDetailComponent (template smoke)', () => {
  let fixture: ComponentFixture<CollectionDetailComponent>;

  const bookmark = {
    _id: 'b1',
    name: 'Smoke bookmark',
    userId: 'u1',
    public: true,
    location: 'https://example.com',
    tags: ['tag'],
  };
  const note = {
    _id: 'n1',
    title: 'Smoke note',
    userId: 'u1',
    public: false,
    tags: ['tag'],
  };
  const foreignNote = {
    _id: 'n2',
    title: 'Foreign note',
    userId: 'u2',
    public: true,
    tags: [],
  };
  const collection = {
    _id: 'c1',
    name: 'Smoke collection',
    userId: 'u1',
    items: [],
    public: false,
    populatedItems: [
      { resourceId: 'b1', resourceType: 'bookmark', resource: bookmark },
      { resourceId: 'n1', resourceType: 'note', resource: note },
      { resourceId: 'n2', resourceType: 'note', resource: foreignNote },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CollectionDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { collectionId: 'c1' } } },
        },
        {
          provide: PersonalCollectionsService,
          useValue: { getCollectionById: () => of(collection) },
        },
        { provide: UserInfoStore, useValue: { getUserInfoOidc$: () => of({ sub: 'u1' }) } },
        {
          provide: MainLinkShortcutService,
          useValue: {
            openBookmarkInNewTab: () => undefined,
            register: () => undefined,
            unregister: () => undefined,
          },
        },
        {
          provide: UserDataStore,
          useValue: { getUserData$: () => of({ pinned: [] }) },
        },
        {
          provide: UserDataPinnedStore,
          useValue: {
            addCollectionToPinned: () => undefined,
            removeCollectionFromPinned: () => undefined,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CollectionDetailComponent);
    fixture.detectChanges();
  });

  it('renders the collection header (exercises the `userData$ | async` binding)', () => {
    expect(fixture.nativeElement.querySelector('h3')).not.toBeNull();
  });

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
      'Open Smoke note in new tab'
    );
  });

  it('keeps the note title a link for the current tab', () => {
    const title: HTMLAnchorElement =
      fixture.nativeElement.querySelector('.note-row a.fw-bold');

    expect(title.getAttribute('href')).toBe('/my-notes/n1/details');
    expect(title.target).toBe('');
  });
});
