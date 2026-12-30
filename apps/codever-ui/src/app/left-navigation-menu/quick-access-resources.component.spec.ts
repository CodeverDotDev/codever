import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { QuickAccessResourcesComponent } from './quick-access-resources.component';
import { AddToHistoryService } from '../core/user/add-to-history.service';
import { UserDataPinnedStore } from '../core/user/userdata.pinned.store';
import { MainLinkShortcutService } from '../core/shortcut/main-link-shortcut.service';
import { UserInfoStore } from '../core/user/user-info.store';
import { UserDataResource } from '../core/model/user-data-resource.type';

const resources = [
  { _id: 'n1', type: 'note', title: 'Private note', public: false },
  { _id: 'n2', type: 'note', title: 'Public note', public: true },
  { _id: 'b1', type: 'bookmark', name: 'Private bookmark', public: false, location: 'https://example.com/a' },
  { _id: 'b2', type: 'bookmark', name: 'Public bookmark', public: true, location: 'https://example.com/b' },
  { _id: 'c1', type: 'collection', name: 'My collection' },
] as unknown as UserDataResource[];

describe('QuickAccessResourcesComponent links', () => {
  let fixture: ComponentFixture<QuickAccessResourcesComponent>;
  let element: HTMLElement;
  let navigate: ReturnType<typeof vi.fn>;
  let promote: ReturnType<typeof vi.fn>;
  let openDialog: ReturnType<typeof vi.fn>;
  let windowOpen: ReturnType<typeof vi.spyOn>;

  const render = (source: 'pinned' | 'last_visited') => {
    TestBed.resetTestingModule();
    promote = vi.fn();
    openDialog = vi.fn();
    TestBed.configureTestingModule({
      imports: [QuickAccessResourcesComponent],
      providers: [
        provideRouter([]),
        { provide: AddToHistoryService, useValue: { promoteInHistoryIfLoggedIn: promote } },
        { provide: UserDataPinnedStore, useValue: {} },
        { provide: MainLinkShortcutService, useValue: {} },
        { provide: UserInfoStore, useValue: { getUserId$: () => of('user-1') } },
        { provide: MatDialog, useValue: { open: openDialog } },
      ],
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as never;
    fixture = TestBed.createComponent(QuickAccessResourcesComponent);
    fixture.componentInstance.quickAccessResources = resources;
    fixture.componentInstance.source = source;
    fixture.detectChanges();
    element = fixture.nativeElement;
  };

  beforeEach(() => {
    windowOpen = vi.spyOn(window, 'open').mockReturnValue(null);
    windowOpen.mockClear();
    render('pinned');
  });

  const entry = (href: string) =>
    element.querySelector(`a.badge[href="${href}"]`) as HTMLAnchorElement;
  const dispatch = (
    target: Element,
    type: 'click' | 'auxclick',
    init: MouseEventInit = {}
  ) => {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: type === 'auxclick' ? 1 : 0,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };

  it.each(['pinned', 'last_visited'] as const)(
    'links each %s entry to its Codever page',
    (source) => {
      render(source);
      const hrefs = Array.from(element.querySelectorAll('a.badge')).map((a) =>
        a.getAttribute('href')
      );

      expect(hrefs).toEqual([
        '/my-notes/n1/details',
        '/notes/n2/details',
        '/my-bookmarks/b1/details',
        '/bookmarks/b2/details',
        '/my-collections/c1',
      ]);
      expect(element.querySelector('a.badge[target]')).toBeNull();
    }
  );

  it('navigates in the app on a plain click and prevents the default', () => {
    const event = dispatch(entry('/my-notes/n1/details'), 'click');

    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/my-notes/n1/details'], {
      state: { note: resources[0] },
    });
  });

  it('promotes a bookmark in history on a plain click', () => {
    dispatch(entry('/my-bookmarks/b1/details'), 'click');

    expect(navigate).toHaveBeenCalledWith(['/my-bookmarks/b1/details'], {
      state: { bookmark: resources[2] },
    });
    expect(promote).toHaveBeenCalledWith(true, resources[2]);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Shift', { shiftKey: true }],
  ])('leaves %s+click to the browser', (_, init) => {
    const event = dispatch(entry('/my-notes/n1/details'), 'click', init);

    expect(event.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('promotes a bookmark opened in a new tab with Ctrl/Cmd+click', () => {
    dispatch(entry('/my-bookmarks/b1/details'), 'click', { metaKey: true });

    expect(navigate).not.toHaveBeenCalled();
    expect(promote).toHaveBeenCalledWith(true, resources[2]);
  });

  it('leaves middle-click on a bookmark to the browser and promotes it', () => {
    const event = dispatch(entry('/bookmarks/b2/details'), 'auxclick');

    expect(event.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    expect(windowOpen).not.toHaveBeenCalled();
    expect(promote).toHaveBeenCalledWith(true, resources[3]);
  });

  it('mentions Ctrl/Cmd+click in the tooltip', () => {
    expect(fixture.componentInstance.getTooltip(resources[0])).toBe(
      'Private note (Ctrl/Cmd+click to open in a new tab)'
    );
  });

  it.each(['click', 'auxclick'] as const)(
    'opens the URL from "Jump to main link" on %s without following the entry link',
    (type) => {
      const icon = entry('/my-bookmarks/b1/details').querySelector(
        '.jump-to-main-link-icon'
      );

      const event = dispatch(icon, type);

      expect(event.defaultPrevented).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
      expect(windowOpen).toHaveBeenCalledWith('https://example.com/a', '_blank');
    }
  );

  it.each(['pinned', 'last_visited'] as const)(
    'shows the new-tab icon only on notes in the %s list',
    (source) => {
      render(source);
      const hrefs = Array.from(
        element.querySelectorAll('.open-new-tab-icon')
      ).map((icon) => icon.closest('a').getAttribute('href'));

      expect(hrefs).toEqual(['/my-notes/n1/details', '/notes/n2/details']);
    }
  );

  it.each(['/my-notes/n1/details', '/notes/n2/details'])(
    'opens %s once in a new tab from the icon, without navigating',
    (href) => {
      const icon = entry(href).querySelector('.open-new-tab-icon');

      const event = dispatch(icon, 'click');

      expect(event.defaultPrevented).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
      expect(windowOpen).toHaveBeenCalledTimes(1);
      expect(windowOpen).toHaveBeenCalledWith(href, '_blank', 'noopener');
    }
  );

  it('leaves middle-click on the new-tab icon to the entry link', () => {
    const icon = entry('/my-notes/n1/details').querySelector(
      '.open-new-tab-icon'
    );

    const event = dispatch(icon, 'auxclick');

    expect(event.defaultPrevented).toBe(false);
    expect(windowOpen).not.toHaveBeenCalled();
  });

  it.each(['click', 'auxclick'] as const)(
    '"Show collection contents" does not follow the entry link on %s',
    (type) => {
      const icon = entry('/my-collections/c1').querySelector(
        '.collection-contents-icon'
      );

      const event = dispatch(icon, type);

      expect(event.defaultPrevented).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
      expect(openDialog).toHaveBeenCalledTimes(type === 'click' ? 1 : 0);
    }
  );
});
