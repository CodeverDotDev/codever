import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { AdminService } from '../../core/admin/admin.service';
import {
  ModerationAction,
  ModerationReview,
  ModerationTarget,
} from '../../core/admin/moderation.model';
import { ModerationDecisionComponent } from './moderation-decision.component';
import { SUGGESTIONS } from './moderation-suggestions';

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
      provideRouter([]),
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
  // The enabled buttons besides Cancel and Back
  const actions = () => ['delete', 'keep', 'unpublish', 'confirm'].filter(
    (id) => element.querySelector<HTMLButtonElement>(`#${id}`)?.disabled === false
  );
  return { fixture, element, dialog, get, post, saved, click, set, actions };
}

describe('ModerationDecisionComponent', () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const setClipboard = (value: unknown) =>
    Object.defineProperty(navigator, 'clipboard', { value, configurable: true });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'clipboard');
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    }
  });

  it.each([
    [target, '/bookmarks/b1'],
    [{ type: 'note', id: 'n1' } as const, '/notes/n1/details'],
  ])('copies the full link to %o and shows it for a moment', async (data, path) => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const { fixture, element, click } = setup(data, of({ ...review, ...data }));
    const status = () => element.querySelector('#copyStatus').textContent;
    click('#copyLink');
    expect(writeText).toHaveBeenCalledExactlyOnceWith(environment.HOST + path);
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(status()).toBe('Copied');
    await vi.advanceTimersByTimeAsync(1300);
    fixture.detectChanges();
    expect(status()).toBe('');
  });

  it('says when the link could not be copied', async () => {
    vi.useFakeTimers();
    setClipboard(undefined);
    const { fixture, element, click } = setup();
    click('#copyLink');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(element.querySelector('#copyStatus').textContent).toBe('Link could not be copied');
  });

  it('shows live content and anonymous reports as text without deciding on open or cancel', () => {
    const { get, post, element, click, dialog, actions } = setup();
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
    expect(element.querySelector('article i')).toBeNull();
    expect(element.querySelector('.plain i')).toBeNull();
    expect(actions()).toEqual([]);
    expect(element.querySelector('#delete').textContent).toContain('Delete');
    expect(element.querySelector('#unpublish').textContent).toContain('Make private');
    expect(element.querySelector('mat-dialog-actions').textContent).toContain('Delete is available for spam');
    click('mat-dialog-actions button:first-of-type');
    expect(dialog.close).toHaveBeenCalledWith();
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    [target, '/bookmarks/b1'],
    [{ type: 'note', id: 'n1' } as const, '/notes/n1/details'],
  ])('links to the public page of %o in a new tab', (data, path) => {
    const { element } = setup(data, of({ ...review, ...data }));
    const link = element.querySelector<HTMLAnchorElement>('#openOnCodever');
    expect(link.getAttribute('href')).toBe(path);
    expect(link.target).toBe('_blank');
  });

  it('loads the current public note and notebook from the queue, then keeps it public', () => {
    const note = { type: 'note', id: 'n1', caseId: 'c1' } as const;
    const response = new Subject<ModerationReview>();
    const { fixture, get, post, saved, element, set, click, actions, dialog } = setup(note, response);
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
    expect(actions()).toEqual([]);
    set('rationale', 'x'.repeat(501));
    expect(actions()).toEqual([]);
    click('#keep');
    expect(post).not.toHaveBeenCalled();
    set('rationale', '  Tutorial  ');
    expect(actions()).toEqual(['keep']);
    click('#keep');
    click('#keep');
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
      const { element, set, click, actions, post, saved, dialog } = setup(data);
      set('classification', 'spam');
      set('rationale', 'Internal evidence');
      expect(element.textContent).toContain('administrators only');
      expect(element.textContent).toContain('Message to the owner (optional, sent only with Make private)');
      expect(element.querySelector<HTMLTextAreaElement>('#ownerMessage').value).toBe('');
      set('ownerMessage', '  Remove the ad  ');
      click('button[aria-expanded]');
      const preview = element.querySelector('app-moderation-notice').textContent;
      expect(preview).toContain('Warning: Spam or advertising');
      expect(preview).toContain('Remove the ad');
      expect(preview).not.toContain('Internal evidence');
      expect(preview).not.toContain('First report');
      set('ownerMessage', 'x'.repeat(501));
      expect(actions()).toEqual(['delete']);
      set('ownerMessage', ` ${'x'.repeat(500)} `);
      click('#unpublish');
      expect(element.querySelector('#consequence').textContent).toContain('can republish it');
      expect(post).not.toHaveBeenCalled();
      click('#confirm');
      expect(post).toHaveBeenCalledWith(data, 'c1', {
        revision: 'r1', classification: 'spam', action: 'unpublish',
        rationale: 'Internal evidence', ownerMessage: 'x'.repeat(500),
      });
      saved.next({ action: 'unpublish' });
      expect(dialog.close).toHaveBeenCalledWith('unpublish');
    }
  );

  it('only offers Make private for off-topic and never substitutes internal text for a message', () => {
    const { set, actions, post, click, element } = setup(target, of({
      ...review, caseId: null, reports: [], reportCount: 0,
    }));
    expect(element.textContent).toContain('No reports.');
    set('classification', 'off_topic');
    set('rationale', 'Travel diary');
    expect(actions()).toEqual(['unpublish']);
    click('#delete');
    expect(element.querySelector('#consequence')).toBeNull();
    set('ownerMessage', '  ');
    click('#unpublish');
    click('#confirm');
    expect(post).toHaveBeenCalledWith(target, null, {
      revision: 'r1', classification: 'off_topic', action: 'unpublish', rationale: 'Travel diary',
    });
  });

  it('offers Delete for violations and deletes only after a separate confirmation', async () => {
    const { fixture, set, actions, post, element, click, saved, dialog } = setup();
    document.body.appendChild(fixture.nativeElement); // focus needs an attached element
    set('rationale', 'Violation');
    for (const classification of ['spam', 'misleading', 'other_violation', 'inappropriate']) {
      set('classification', classification);
      expect(actions()).toEqual(['delete', 'unpublish']);
    }
    click('#delete');
    await fixture.whenStable();
    expect(element.querySelector('#consequence').textContent).toContain('but not its share links');
    expect(element.querySelector('#consequence').textContent).not.toContain('message');
    expect(document.activeElement.id).toBe('back');
    expect(element.querySelector('fieldset').disabled).toBe(true);
    click('#back');
    await fixture.whenStable();
    expect(document.activeElement.id).toBe('delete');
    expect(element.querySelector('fieldset').disabled).toBe(false);
    set('ownerMessage', 'Private message');
    click('#delete');
    expect(element.querySelector('#consequence').textContent).toContain("message to the owner won't be sent");
    // The second click of a double-click on Delete
    element.querySelector('#confirm').dispatchEvent(new MouseEvent('click', { detail: 2 }));
    expect(post).not.toHaveBeenCalled();
    click('#confirm');
    expect(post).toHaveBeenCalledWith(target, 'c1', {
      revision: 'r1', classification: 'inappropriate', action: 'delete', rationale: 'Violation',
    });
    saved.next({ action: 'delete' });
    expect(dialog.close).toHaveBeenCalledWith('delete');
  });

  it('clears the owner message when the entry is classified as legitimate', async () => {
    const { fixture, set, element } = setup();
    set('classification', 'spam');
    set('ownerMessage', 'Remove the ad');
    set('classification', 'legitimate');
    expect(element.querySelector('#ownerMessage')).toBeNull();
    set('classification', 'spam');
    await fixture.whenStable();
    expect(element.querySelector<HTMLTextAreaElement>('#ownerMessage').value).toBe('');
  });

  it('suggests texts only on request and requires the details of the rationale', () => {
    const { fixture, element, set, click, actions, post } = setup();
    document.body.appendChild(fixture.nativeElement); // focus needs an attached element
    const field = (id: string) => element.querySelector<HTMLTextAreaElement>(`#${id}`);
    expect(element.querySelector('#suggestRationale')).toBeNull();
    set('classification', 'spam');
    expect(field('rationale').placeholder).toContain('Suggestion: Mainly advertises');
    expect(field('ownerMessage').placeholder).toContain('Suggestion: This entry mainly advertises');
    expect(field('rationale').value + field('ownerMessage').value).toBe('');

    click('#suggestRationale');
    const rationale = field('rationale');
    expect(document.activeElement).toBe(rationale);
    expect(rationale.value.slice(rationale.selectionStart, rationale.selectionEnd)).toBe('…');
    expect(element.querySelector('#suggestRationale')).toBeNull();
    expect(element.querySelector('#blankHint').textContent).toContain('Replace …');
    expect(actions()).toEqual([]);
    set('rationale', rationale.value.replace('…', 'a curtain shop'));
    expect(element.querySelector('#blankHint')).toBeNull();
    expect(actions()).toEqual(['delete', 'unpublish']);

    click('#suggestOwnerMessage');
    click('#unpublish');
    click('#confirm');
    expect(post).toHaveBeenCalledWith(target, 'c1', {
      revision: 'r1', classification: 'spam', action: 'unpublish',
      rationale: 'Mainly advertises a curtain shop and offers developers nothing useful.',
      ownerMessage: SUGGESTIONS.spam.ownerMessage,
    });
  });

  it('removes unedited suggestions with the classification, but keeps own text', async () => {
    const { fixture, element, set, click } = setup();
    const values = async () => {
      await fixture.whenStable();
      return ['rationale', 'ownerMessage'].map(
        (id) => element.querySelector<HTMLTextAreaElement>(`#${id}`).value
      );
    };
    set('classification', 'spam');
    click('#suggestRationale');
    click('#suggestOwnerMessage');
    set('classification', 'off_topic');
    expect(await values()).toEqual(['', '']);

    set('rationale', 'My reason');
    set('ownerMessage', 'My message');
    expect(element.querySelector('#suggestRationale, #suggestOwnerMessage')).toBeNull();
    set('classification', 'other_violation');
    expect(await values()).toEqual(['My reason', 'My message']);

    set('ownerMessage', '');
    expect(element.querySelector('#suggestOwnerMessage')).toBeNull(); // depends on the rule
  });

  it.each(Object.entries(SUGGESTIONS))(
    'has short suggestions for %s with something to fill in',
    (_classification, { rationale, ownerMessage }) => {
      expect(rationale.split('…')).toHaveLength(2);
      expect(rationale.length).toBeLessThan(200);
      expect(ownerMessage ?? '').not.toContain('…');
      expect((ownerMessage ?? '').length).toBeLessThan(200);
    }
  );

  it('requires a new review and a new choice on conflict', () => {
    const { fixture, set, element, post, saved, get, click, actions } = setup();
    set('classification', 'spam');
    set('ownerMessage', 'Stale message');
    set('rationale', 'Stale reason');
    click('#unpublish');
    click('#confirm');
    saved.error({ status: 409 });
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]').textContent).toContain('changed');
    expect(element.querySelector('#classification')).toBeNull();
    get.mockReturnValue(of({ ...review, revision: 'r2', entry: { name: 'New version' } }));
    click('[role=alert] button');
    expect(element.textContent).toContain('New version');
    expect(actions()).toEqual([]);
    expect(element.querySelector('#consequence')).toBeNull();
    expect(element.querySelector<HTMLTextAreaElement>('#rationale').value).toBe('');
    expect(post).toHaveBeenCalledTimes(1);
    set('classification', 'legitimate');
    set('rationale', 'Corrected');
    click('#keep');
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
    const { fixture, element, set, dialog, click, actions, saved } = setup();
    set('classification', 'spam');
    set('rationale', 'Advertising');
    click('#delete');
    click('#confirm');
    expect(dialog.disableClose).toBe(true);
    saved.error({ status });
    fixture.detectChanges();
    if (status === 404) {
      expect(dialog.close).toHaveBeenCalledWith('unavailable');
    } else {
      expect(dialog.close).not.toHaveBeenCalled();
      expect(dialog.disableClose).toBe(false);
      expect(element.querySelector('[role=alert]').textContent).toContain('could not be confirmed');
      expect(actions()).toEqual(['delete', 'unpublish']);
      expect(element.querySelector<HTMLTextAreaElement>('#rationale').value).toBe('Advertising');
    }
  });
});
