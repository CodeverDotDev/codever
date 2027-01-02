import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkdownService } from '../../core/markdown/markdown.service';
import { localStorageKeys } from '../../core/model/localstorage.cache-keys';
import { UserNotification } from '../../core/notifications/notification.model';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { VisitorNotificationsComponent } from './visitor-notifications.component';

const older = { id: 'n1', title: 'Older', text: 'First' };
const newer = { id: 'n2', title: 'Newer', text: 'Second' };

@Component({ template: '' })
class PageComponent {}

const render = (response: Observable<UserNotification[]>) => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [VisitorNotificationsComponent],
    providers: [
      provideRouter([{ path: '**', component: PageComponent }]),
      MarkdownService,
      { provide: NotificationsService, useValue: { getForVisitors: () => response } },
    ],
  });
  const fixture = TestBed.createComponent(VisitorNotificationsComponent);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const open = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
  };
  const gotIt = () => {
    element.querySelector('button').click();
    fixture.detectChanges();
  };
  return { element, open, gotIt, title: () => element.querySelector('h2')?.textContent };
};

describe('VisitorNotificationsComponent', () => {
  const clear = () => localStorage.removeItem(localStorageKeys.dismissedNotifications);
  beforeEach(clear);
  afterEach(clear);

  it('shows the oldest notification, then the next, and remembers Got it', async () => {
    const first = render(of([older, newer]));
    await first.open('/notes/n1/details');
    expect(first.title()).toBe('Older');
    expect(first.element.querySelector('[data-nosnippet] section')).not.toBeNull();
    first.gotIt();
    expect(first.title()).toBe('Newer');

    const second = render(of([older, newer]));
    await second.open('/');
    expect(second.title()).toBe('Newer');
    second.gotIt();
    expect(second.title()).toBeUndefined();
  });

  it('waits for the first page and leaves out registration and legal pages', async () => {
    const { open, title } = render(of([older]));
    expect(title()).toBeUndefined();
    for (const url of ['/register', '/terms-and-conditions#x', '/privacy-policy?a=1']) {
      await open(url);
      expect(title()).toBeUndefined();
    }
    for (const url of ['/', '/notes/shared/token', '/bookmarks/shared/token', '/howto']) {
      await open(url);
      expect(title()).toBe('Older');
    }
  });

  it('shows nothing when loading fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { element, open } = render(throwError(() => ({ status: 503 })));
    await open('/');
    expect(element.textContent.trim()).toBe('');
    log.mockRestore();
  });
});
