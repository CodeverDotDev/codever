import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AdminService } from '../../core/admin/admin.service';
import { ModerationPage, ModerationResult } from '../../core/admin/moderation.model';
import { ModerationDecisionComponent } from '../../shared/moderation-decision/moderation-decision.component';
import { AdminReviewQueueComponent } from './admin-review-queue.component';

const firstPage: ModerationPage = {
  page: 1,
  limit: 25,
  total: 26,
  items: [{
    type: 'note',
    id: 'n1',
    caseId: 'c1',
    title: '<em>Current note</em>',
    openedAt: '2026-10-09T11:00:00Z',
    reportCount: 3,
    countsByReason: { spam: 2, off_topic: 1 },
    changed: true,
  }],
};

function setup(response: Observable<ModerationPage> = of(firstPage)) {
  const getModerationCases = vi.fn(() => response);
  const result = new Subject<ModerationResult | undefined>();
  const open = vi.fn(() => ({ afterClosed: () => result }));
  TestBed.configureTestingModule({
    imports: [AdminReviewQueueComponent],
    providers: [
      { provide: AdminService, useValue: { getModerationCases } },
      { provide: MatDialog, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(AdminReviewQueueComponent);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const click = (selector: string) => {
    element.querySelector<HTMLButtonElement>(selector).click();
    fixture.detectChanges();
  };
  return { element, fixture, click, getModerationCases, result, open };
}

describe('AdminReviewQueueComponent', () => {
  it('distinguishes loading, failure, retry and an empty queue', () => {
    const response = new Subject<ModerationPage>();
    const { fixture, element, click, getModerationCases } = setup(response);
    expect(element.textContent).toContain('Loading review queue');
    response.error(new Error('Unavailable'));
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]').textContent).toContain('could not be loaded');
    expect(element.textContent).not.toContain('No cases');
    getModerationCases.mockReturnValue(of({ ...firstPage, items: [], total: 0 }));
    click('button');
    expect(element.textContent).toContain('No cases waiting');
  });

  it('shows one changed row, reason counts and pages by total', () => {
    const { element, click, getModerationCases } = setup();
    const row = element.querySelector('tbody tr');
    expect(row.textContent).toContain('<em>Current note</em>');
    expect(row.querySelector('em')).toBeNull();
    expect(row.textContent).toContain('Changed since first report');
    expect(row.textContent).toContain('Spam or advertising: 2');
    expect(row.textContent).toContain('Off-topic: 1');
    expect(element.querySelector('nav button:first-child:disabled')).not.toBeNull();
    getModerationCases.mockReturnValueOnce(of({ ...firstPage, page: 2 }));
    click('nav button:last-child');
    expect(getModerationCases).toHaveBeenLastCalledWith(2, 25);
    expect(element.querySelector('nav button:last-child:disabled')).not.toBeNull();
    click('nav button:first-child');
    expect(getModerationCases).toHaveBeenLastCalledWith(1, 25);
  });

  it('opens the shared dialog with the case and leaves it in place on cancel', () => {
    const { click, getModerationCases, result, open } = setup();
    click('tbody button');
    expect(open).toHaveBeenCalledWith(ModerationDecisionComponent, expect.objectContaining({
      data: { caseId: 'c1', type: 'note', id: 'n1' },
    }));
    result.next(undefined);
    expect(getModerationCases).toHaveBeenCalledTimes(1);
  });

  it.each(['keep', 'unpublish', 'delete', 'unavailable'] as const)(
    'refreshes after %s and returns to the previous page when the last case leaves',
    (outcome) => {
      const { click, fixture, getModerationCases, result, element } = setup();
      getModerationCases.mockReturnValueOnce(of({ ...firstPage, page: 2 }));
      click('nav button:last-child');
      click('tbody button');
      getModerationCases.mockReturnValueOnce(of({
        ...firstPage, page: 2, total: 25, items: [],
      }));
      result.next(outcome);
      fixture.detectChanges();
      expect(getModerationCases).toHaveBeenNthCalledWith(3, 2, 25);
      expect(getModerationCases).toHaveBeenNthCalledWith(4, 1, 25);
      expect(element.textContent.includes('no longer available')).toBe(outcome === 'unavailable');
    }
  );
});
