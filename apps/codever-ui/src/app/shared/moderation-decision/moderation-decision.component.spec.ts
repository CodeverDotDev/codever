import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AdminService } from '../../core/admin/admin.service';
import {
  ModerationAction,
  ModerationReview,
  ModerationTarget,
} from '../../core/admin/moderation.model';
import { ModerationDecisionComponent } from './moderation-decision.component';

const target: ModerationTarget = { type: 'bookmark', id: 'b1' };
const review: ModerationReview = {
  ...target,
  caseId: 'c1',
  title: 'Updated bookmark',
  revision: 'r1',
  openedAt: '2026-11-01T12:00:00Z',
  reportCount: 2,
  countsByReason: { spam: 2 },
  changed: true,
  entry: {
    name: 'Updated bookmark',
    location: 'https://example.org/new',
    description: '<i>New description</i>',
    tags: ['angular'],
    copyableFields: [{ label: 'Command', value: 'npm test' }],
  },
  reports: [
    { reason: 'spam', details: '<i>First report</i>', createdAt: '2026-11-01T12:00:00Z', current: false },
    { reason: 'spam', details: 'Second report', createdAt: '2026-11-01T13:00:00Z', current: true },
  ],
};

function setup(
  data = target,
  response: Observable<ModerationReview> = of(review)
) {
  const dialog = { close: vi.fn(), disableClose: false };
  const get = vi.fn(() => response);
  const saved = new Subject<{ action: ModerationAction }>();
  const post = vi.fn(() => saved);
  TestBed.configureTestingModule({
    imports: [ModerationDecisionComponent],
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: dialog },
      { provide: AdminService, useValue: { getModerationReview: get, submitModerationDecision: post } },
    ],
  });
  const fixture = TestBed.createComponent(ModerationDecisionComponent);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const click = (selector: string) => {
    element.querySelector<HTMLElement>(selector).click();
    fixture.detectChanges();
  };
  const set = (id: string, value: string) => {
    const control = element.querySelector<HTMLSelectElement | HTMLTextAreaElement>(`#${id}`);
    control.value = value;
    control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input'));
    fixture.detectChanges();
  };
  const actions = () => Array.from(element.querySelectorAll<HTMLOptionElement>('#action option'))
    .map((option) => option.value);
  const submit = () => click('mat-dialog-actions button:last-child');
  const confirm = () => click('input[type=checkbox]');
  return { fixture, element, dialog, get, post, saved, click, set, actions, submit, confirm };
}

describe('ModerationDecisionComponent', () => {
  it('shows live content and anonymous reports as text without deciding on open or cancel', () => {
    const { get, post, element, click, dialog } = setup();
    expect(get).toHaveBeenCalledWith(target);
    expect(element.textContent).toContain('https://example.org/new');
    expect(element.textContent).toContain('<i>New description</i>');
    expect(element.textContent).toContain('#angular');
    expect(element.textContent).toContain('Command: npm test');
    expect(element.textContent).toContain('Changed since first report');
    const reports = element.querySelectorAll('article');
    expect(reports[0].textContent).toContain('Earlier version');
    expect(reports[0].textContent).toContain('<i>First report</i>');
    expect(reports[1].textContent).not.toContain('Earlier version');
    expect(element.querySelector('i')).toBeNull();
    expect(element.querySelector('#action')).toBeNull();
    click('mat-dialog-actions button:first-child');
    expect(dialog.close).toHaveBeenCalledWith();
    expect(post).not.toHaveBeenCalled();
  });

  it('loads the current public note and notebook from the queue, then keeps it public', () => {
    const note = { type: 'note', id: 'n1', caseId: 'c1' } as const;
    const response = new Subject<ModerationReview>();
    const { fixture, get, post, saved, element, set, submit, actions, dialog } = setup(note, response);
    expect(get).toHaveBeenCalledWith(note);
    expect(element.textContent).toContain('Loading review');
    response.next({
      ...review, ...note,
      entry: { title: 'Edited note', content: '# Example', notebookContent: '{"cells":[]}', reference: 'Docs' },
    });
    fixture.detectChanges();
    expect(element.textContent).toContain('Edited note');
    expect(element.textContent).toContain('# Example');
    expect(element.textContent).toContain('{"cells":[]}');
    expect(element.textContent).toContain('Reference: Docs');
    set('rationale', '  ');
    set('classification', 'legitimate');
    expect(actions()).toEqual(['keep']);
    submit();
    set('rationale', 'x'.repeat(501));
    submit();
    expect(post).not.toHaveBeenCalled();
    set('rationale', '  Tutorial  ');
    submit();
    submit();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(note, 'c1', {
      revision: 'r1', classification: 'legitimate', action: 'keep', rationale: 'Tutorial',
    });
    expect(dialog.disableClose).toBe(true);
    saved.next({ action: 'keep' });
    expect(dialog.close).toHaveBeenCalledWith('keep');
  });

  it.each([target, { ...target, caseId: 'c1' }])(
    'previews only the owner notice and enforces trimmed limits for %o',
    (data) => {
      const { element, set, click, confirm, submit, post, saved, dialog } = setup(data);
      set('classification', 'spam');
      set('rationale', 'Internal evidence');
      expect(element.textContent).toContain('administrators only');
      expect(element.textContent).toContain('Message to the owner (optional)');
      expect(element.querySelector<HTMLTextAreaElement>('#ownerMessage').value).toBe('');
      set('ownerMessage', '  Remove the ad  ');
      click('button[aria-expanded]');
      const preview = element.querySelector('app-moderation-notice').textContent;
      expect(preview).toContain('Warning: Spam or advertising');
      expect(preview).toContain('Remove the ad');
      expect(preview).not.toContain('Internal evidence');
      expect(preview).not.toContain('First report');
      submit();
      expect(post).not.toHaveBeenCalled();
      set('ownerMessage', 'x'.repeat(501));
      confirm();
      submit();
      expect(post).not.toHaveBeenCalled();
      set('ownerMessage', ` ${'x'.repeat(500)} `);
      confirm();
      submit();
      expect(post).toHaveBeenCalledWith(data, 'c1', {
        revision: 'r1', classification: 'spam', action: 'unpublish',
        rationale: 'Internal evidence', ownerMessage: 'x'.repeat(500),
      });
      saved.next({ action: 'unpublish' });
      expect(dialog.close).toHaveBeenCalledWith('unpublish');
    }
  );

  it('only offers Make private for off-topic and never substitutes internal text for a message', () => {
    const { set, actions, post, submit, confirm, element } = setup(target, of({
      ...review, caseId: null, reports: [], reportCount: 0,
    }));
    expect(element.textContent).toContain('No reports.');
    set('classification', 'off_topic');
    expect(actions()).toEqual(['unpublish']);
    set('rationale', 'Travel diary');
    set('ownerMessage', '  ');
    confirm();
    submit();
    expect(post).toHaveBeenCalledWith(target, null, {
      revision: 'r1', classification: 'off_topic', action: 'unpublish', rationale: 'Travel diary',
    });
  });

  it('defaults violations to Make private and clears the message and confirmation on action changes', async () => {
    const { fixture, set, actions, post, element, confirm, submit, saved, dialog } = setup();
    set('rationale', 'Violation');
    for (const classification of ['spam', 'misleading', 'other_violation', 'inappropriate']) {
      set('classification', classification);
      expect(actions()).toEqual(['unpublish', 'delete']);
      expect(fixture.componentInstance.action).toBe('unpublish');
    }
    set('ownerMessage', 'Private message');
    confirm();
    set('action', 'delete');
    expect(element.querySelector('#ownerMessage')).toBeNull();
    submit();
    expect(post).not.toHaveBeenCalled();
    set('action', 'unpublish');
    await fixture.whenStable();
    expect(element.querySelector<HTMLTextAreaElement>('#ownerMessage').value).toBe('');
    set('action', 'delete');
    confirm();
    submit();
    expect(post).toHaveBeenCalledWith(target, 'c1', {
      revision: 'r1', classification: 'inappropriate', action: 'delete', rationale: 'Violation',
    });
    saved.next({ action: 'delete' });
    expect(dialog.close).toHaveBeenCalledWith('delete');
  });

  it('requires a new review and a new choice on conflict', () => {
    const { fixture, set, element, confirm, submit, post, saved, get, click } = setup();
    set('classification', 'spam');
    set('ownerMessage', 'Stale message');
    set('rationale', 'Stale reason');
    confirm();
    submit();
    saved.error({ status: 409 });
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]').textContent).toContain('changed');
    expect(element.querySelector('#classification')).toBeNull();
    get.mockReturnValue(of({ ...review, revision: 'r2', entry: { name: 'New version' } }));
    click('[role=alert] button');
    expect(element.textContent).toContain('New version');
    expect(element.querySelector('#action')).toBeNull();
    expect(element.querySelector<HTMLTextAreaElement>('#rationale').value).toBe('');
    submit();
    expect(post).toHaveBeenCalledTimes(1);
    set('classification', 'legitimate');
    set('rationale', 'Corrected');
    submit();
    expect(post).toHaveBeenLastCalledWith(target, 'c1', {
      revision: 'r2', classification: 'legitimate', rationale: 'Corrected', action: 'keep',
    });
  });

  it('distinguishes an unavailable review from a load error', () => {
    const { element, get, dialog, click } = setup(target, throwError(() => ({ status: 503 })));
    expect(element.querySelector('[role=alert]').textContent).toContain('could not be loaded');
    expect(dialog.close).not.toHaveBeenCalled();
    get.mockReturnValue(throwError(() => ({ status: 404 })));
    click('[role=alert] button');
    expect(dialog.close).toHaveBeenCalledWith('unavailable');
  });

  it.each([404, 503])('never reports success on a failed decision (%s)', (status) => {
    const { fixture, element, set, dialog, submit, saved } = setup();
    set('classification', 'legitimate');
    set('rationale', 'Tutorial');
    submit();
    saved.error({ status });
    fixture.detectChanges();
    if (status === 404) {
      expect(dialog.close).toHaveBeenCalledWith('unavailable');
    } else {
      expect(dialog.close).not.toHaveBeenCalled();
      expect(dialog.disableClose).toBe(false);
      expect(element.querySelector('[role=alert]').textContent).toContain('could not be confirmed');
    }
  });
});
