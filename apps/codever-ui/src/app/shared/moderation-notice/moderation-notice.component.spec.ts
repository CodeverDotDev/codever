import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import type { OwnerNotice } from '../../core/personal-moderation.service';
import { ModerationNoticeComponent } from './moderation-notice.component';

function render(notice: OwnerNotice): HTMLElement {
  const fixture = TestBed.createComponent(ModerationNoticeComponent);
  fixture.componentRef.setInput('notice', notice);
  fixture.detectChanges();
  return fixture.nativeElement.querySelector('aside');
}

describe('ModerationNoticeComponent', () => {
  it.each([
    ['off_topic', 'Information: Off-topic', 'rgb(233, 243, 255)', 'not a Terms violation'],
    ['spam', 'Warning: Spam or advertising', 'rgb(255, 242, 223)', 'may lead to account suspension'],
    ['misleading', 'Warning: Misleading content', 'rgb(255, 242, 223)', 'title, description, tags and any linked content'],
    ['inappropriate', 'Serious warning: Inappropriate content', 'rgb(255, 234, 235)', 'suspension or termination'],
    ['other_violation', 'Warning: Other policy violation', 'rgb(255, 242, 223)', 'resolve the issue before republishing'],
  ] as const)('explains %s with the appropriate severity and Terms link', (reason, heading, color, advice) => {
    const notice = render({ reason });
    expect(notice.querySelector('strong').textContent).toBe(heading);
    expect(getComputedStyle(notice).backgroundColor).toBe(color);
    expect(notice.textContent).toContain(advice);
    expect(notice.querySelector('a').getAttribute('href')).toBe('/terms-and-conditions');
    expect(notice.textContent).not.toContain('Message from the moderator');
  });

  it('explains sharing and republication before the plain-text moderator message', () => {
    const ownerMessage = '<i>Example</i> **plain**';
    const notice = render({ reason: 'off_topic', ownerMessage });
    expect(notice.textContent).toContain('software development');
    expect(notice.textContent).toContain('share link');
    expect(notice.textContent).toContain('republish');
    expect(notice.lastElementChild.textContent).toBe(ownerMessage);
    expect(notice.querySelector('i')).toBeNull();
  });
});
