import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MarkdownService } from '../../core/markdown/markdown.service';
import { AdminNotification } from '../../core/notifications/notification.model';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { AdminNotificationsComponent } from './admin-notifications.component';

const notification = (overrides: Partial<AdminNotification> = {}): AdminNotification => ({
  id: 'n1',
  title: 'New policy',
  text: 'See **2.1**',
  audience: 'existing',
  status: 'draft',
  endsAt: null,
  publishedAt: null,
  withdrawnAt: null,
  createdAt: '2027-01-01T10:00:00Z',
  updatedAt: '2027-01-01T10:00:00Z',
  ...overrides,
});

const setup = async (items: AdminNotification[], confirmed = true, total = items.length) => {
  const ok = (): Observable<unknown> => of({});
  const service = {
    list: vi.fn(() => of({ items, page: 1, limit: 25, total })),
    create: vi.fn(ok),
    update: vi.fn(ok),
    delete: vi.fn(ok),
    publish: vi.fn(ok),
    withdraw: vi.fn(ok),
  };
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(confirmed) })) };
  TestBed.configureTestingModule({
    imports: [AdminNotificationsComponent],
    providers: [
      provideRouter([]),
      MarkdownService,
      { provide: NotificationsService, useValue: service },
      { provide: MatDialog, useValue: dialog },
    ],
  });
  const fixture = TestBed.createComponent(AdminNotificationsComponent);
  const element = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const click = async (selector: string) => {
    element.querySelector<HTMLButtonElement>(selector).click();
    await settle();
  };
  const set = async (selector: string, value: string) => {
    const control = element.querySelector<HTMLInputElement>(selector);
    control.value = value;
    control.dispatchEvent(new Event('input'));
    await settle();
  };
  const save = () => element.querySelector<HTMLButtonElement>('.save-notification');
  return { element, service, dialog, click, set, save };
};

describe('AdminNotificationsComponent', () => {
  it('offers only the actions each status allows', async () => {
    const { element } = await setup([
      notification(),
      notification({ id: 'n2', status: 'published', audience: 'all' }),
      notification({ id: 'n3', status: 'ended' }),
      notification({ id: 'n4', status: 'withdrawn' }),
    ]);
    const rows = Array.from(element.querySelectorAll('.notification-row')).map((row) => ({
      text: row.textContent,
      buttons: Array.from(row.querySelectorAll('button')).map((button) =>
        button.textContent.trim()
      ),
    }));
    expect(rows.map(({ buttons }) => buttons)).toEqual([
      ['Edit', 'Publish', 'Delete'],
      ['Correct', 'Withdraw'],
      [],
      [],
    ]);
    expect(rows[0].text).toContain('Existing users');
    expect(rows[1].text).toContain('All users, including new ones');
    expect(rows[3].text).toContain('withdrawn');
  });

  it('writes a draft for existing users with a preview and checks the limits', async () => {
    const { element, service, click, set, save } = await setup([]);
    await click('.new-notification');
    expect(save().disabled).toBe(true);
    await set('#notificationTitleInput', ' News ');
    await set('#notificationText', 'Read **this**');
    const preview = element.querySelector('app-notification-box');
    expect(preview.textContent).toContain('News');
    expect(preview.querySelector('strong').textContent).toBe('this');

    await set('#notificationTitleInput', 'x'.repeat(121));
    expect(save().disabled).toBe(true);
    await set('#notificationTitleInput', ' News ');
    await set('#notificationText', 'x'.repeat(2001));
    expect(save().disabled).toBe(true);
    await set('#notificationText', 'Text');
    await set('#notificationEnd', '2027-02-01T18:30');
    await click('.save-notification');

    expect(service.create).toHaveBeenCalledWith({
      title: 'News',
      text: 'Text',
      audience: 'existing',
      endsAt: new Date('2027-02-01T18:30').toISOString(),
    });
    expect(element.querySelector('app-notification-form')).toBeNull();
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('writes a notification for visitors and says where it appears', async () => {
    const { element, service, click, set } = await setup([
      notification({ id: 'n2', audience: 'visitors' }),
    ]);
    expect(element.querySelector('.notification-row').textContent).toContain('Visitors (not signed in)');
    await click('.new-notification');
    await set('#notificationTitleInput', 'Hi');
    await set('#notificationText', 'Text');
    await set('#notificationAudience', 'visitors');
    expect(element.querySelector('app-notification-form').textContent).toContain('bottom of public pages');
    await click('.save-notification');
    expect(service.create).toHaveBeenCalledWith({
      title: 'Hi',
      text: 'Text',
      audience: 'visitors',
      endsAt: null,
    });
  });

  it('keeps text over the limit, so that nothing is cut off silently', async () => {
    const { element, click, set } = await setup([]);
    await click('.new-notification');
    await set('#notificationText', 'x'.repeat(2001));
    const text = element.querySelector<HTMLTextAreaElement>('#notificationText');
    expect(text.value).toHaveLength(2001);
    expect(text.hasAttribute('maxlength')).toBe(false);
    expect(element.querySelector('.text-danger').textContent).toContain('2001/2000');
  });

  it('corrects a published notification without changing its audience', async () => {
    const endsAt = new Date('2027-02-01T18:30').toISOString();
    const { element, service, click, set } = await setup([
      notification({ status: 'published', audience: 'all', endsAt }),
    ]);
    await click('.edit-notification');
    expect(element.querySelector('.correction-hint').textContent).toContain("won't see it again");
    expect(element.querySelector<HTMLSelectElement>('#notificationAudience').disabled).toBe(true);
    expect(element.querySelector<HTMLInputElement>('#notificationEnd').value).toBe('2027-02-01T18:30');
    await set('#notificationText', 'Corrected');
    await click('.save-notification');
    expect(service.update).toHaveBeenCalledWith('n1', {
      title: 'New policy',
      text: 'Corrected',
      audience: 'all',
      endsAt,
    });
  });

  it('keeps the form and its text when saving fails', async () => {
    const { element, service, click, set } = await setup([notification()]);
    service.update.mockReturnValue(
      throwError(() => ({ status: 409, error: { message: 'The notification is published' } }))
    );
    await click('.edit-notification');
    await set('#notificationText', 'My long text');
    await click('.save-notification');
    expect(element.querySelector('[role=alert]').textContent).toContain('is published');
    expect(element.querySelector<HTMLTextAreaElement>('#notificationText').value).toBe('My long text');
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['existing', 'existing users'],
    ['all', 'all users, including new ones'],
    ['visitors', 'visitors who are not signed in'],
  ] as const)('names the audience %s before publishing', async (audience, text) => {
    const { service, dialog, click } = await setup([notification({ audience })]);
    await click('.publish-notification');
    const [, { data }] = dialog.open.mock.calls[0] as unknown as [
      unknown,
      { data: { message: string; items: string[] } },
    ];
    expect(data.message).toContain(text);
    expect(data.items).toEqual(['New policy']);
    expect(service.publish).toHaveBeenCalledWith('n1');
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('changes nothing when a confirmation is cancelled', async () => {
    const { service, click } = await setup(
      [notification(), notification({ id: 'n2', status: 'published' })],
      false
    );
    await click('.publish-notification');
    await click('.delete-notification');
    await click('.withdraw-notification');
    expect(service.publish).not.toHaveBeenCalled();
    expect(service.delete).not.toHaveBeenCalled();
    expect(service.withdraw).not.toHaveBeenCalled();
  });

  it('deletes and withdraws after confirmation, and reloads on a conflict', async () => {
    const { element, service, click } = await setup([
      notification(),
      notification({ id: 'n2', status: 'published' }),
    ]);
    await click('.delete-notification');
    expect(service.delete).toHaveBeenCalledWith('n1');
    service.withdraw.mockReturnValue(
      throwError(() => ({ status: 409, error: { message: 'The notification is ended' } }))
    );
    await click('.withdraw-notification');
    expect(service.withdraw).toHaveBeenCalledWith('n2');
    expect(element.querySelector('[role=alert]').textContent).toContain('is ended');
    expect(service.list).toHaveBeenCalledTimes(3);
  });

  it('pages through more notifications than fit', async () => {
    const { element, service, click } = await setup([notification()], true, 26);
    expect(element.textContent).toContain('Page 1');
    await click('nav button:last-child');
    expect(service.list).toHaveBeenLastCalledWith(2, 25);
  });
});
