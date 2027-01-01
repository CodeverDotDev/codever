import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MarkdownService } from '../../core/markdown/markdown.service';
import { UserNotification } from '../../core/notifications/notification.model';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { UserDataStore } from '../../core/user/userdata.store';
import { UserNotificationsComponent } from './user-notifications.component';

const older = { id: 'n1', title: 'Older', text: 'First' };
const newer = { id: 'n2', title: 'Newer', text: 'Second' };

const render = (response: Observable<UserNotification[]>) => {
  const getForUser = vi.fn(() => response);
  const dismissals: Subject<unknown>[] = [];
  const acknowledgeNotification$ = vi.fn((_id: string) => {
    dismissals.push(new Subject());
    return dismissals[dismissals.length - 1];
  });
  TestBed.configureTestingModule({
    imports: [UserNotificationsComponent],
    providers: [
      provideRouter([]),
      MarkdownService,
      { provide: NotificationsService, useValue: { getForUser } },
      { provide: UserDataStore, useValue: { acknowledgeNotification$ } },
    ],
  });
  const fixture = TestBed.createComponent(UserNotificationsComponent);
  fixture.componentRef.setInput('userId', 'user-1');
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const gotIt = () => {
    element.querySelector('button').click();
    fixture.detectChanges();
  };
  return { fixture, element, getForUser, acknowledgeNotification$, dismissals, gotIt };
};

describe('UserNotificationsComponent', () => {
  it('shows one notification at a time and the next one after Got it is saved', () => {
    const { fixture, element, getForUser, acknowledgeNotification$, dismissals, gotIt } =
      render(of([older, newer]));
    expect(getForUser).toHaveBeenCalledWith('user-1');
    expect(element.textContent).toContain('Older');
    expect(element.textContent).not.toContain('Newer');

    gotIt();
    expect(acknowledgeNotification$).toHaveBeenCalledWith('n1');
    expect(element.textContent).toContain('Older');
    expect(element.querySelector('button').disabled).toBe(true);

    dismissals[0].next({});
    fixture.detectChanges();
    expect(element.textContent).not.toContain('Older');
    expect(element.textContent).toContain('Newer');
    expect(element.querySelector('button').disabled).toBe(false);

    gotIt();
    dismissals[1].next({});
    fixture.detectChanges();
    expect(element.querySelector('section')).toBeNull();
  });

  it('keeps the notification with an error when saving fails, and can try again', () => {
    const { fixture, element, dismissals, gotIt } = render(of([older]));
    gotIt();
    dismissals[0].error({ status: 503 });
    fixture.detectChanges();
    expect(element.textContent).toContain('Older');
    expect(element.querySelector('[role=alert]').textContent).toContain('could not be saved');

    gotIt();
    expect(element.querySelector('[role=alert]')).toBeNull();
    dismissals[1].next({});
    fixture.detectChanges();
    expect(element.querySelector('section')).toBeNull();
  });

  it('shows nothing when loading fails', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { element } = render(throwError(() => ({ status: 503 })));
    expect(element.textContent.trim()).toBe('');
    log.mockRestore();
  });
});
