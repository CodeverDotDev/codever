import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import DOMPurify from 'dompurify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkdownService } from '../../core/markdown/markdown.service';
import { NotificationBoxComponent } from './notification-box.component';

const render = (text: string, preview = false) => {
  const navigateByUrl = vi.fn();
  TestBed.configureTestingModule({
    imports: [NotificationBoxComponent],
    providers: [MarkdownService, { provide: Router, useValue: { navigateByUrl } }],
  });
  const fixture = TestBed.createComponent(NotificationBoxComponent);
  fixture.componentRef.setInput('title', '<i>News</i>');
  fixture.componentRef.setInput('text', text);
  fixture.componentRef.setInput('preview', preview);
  fixture.detectChanges();
  return { element: fixture.nativeElement as HTMLElement, navigateByUrl };
};

const click = (link: HTMLElement, init: MouseEventInit = {}) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  link.dispatchEvent(event);
  return event;
};

describe('NotificationBoxComponent', () => {
  // The desktop app changes all links with a hook. Its tests share the sanitizer
  // with this one, depending on the order, but the web app never has the hook.
  let desktopHook: ReturnType<typeof DOMPurify.removeHook>;
  beforeEach(() => {
    desktopHook = DOMPurify.removeHook('afterSanitizeAttributes');
  });
  afterEach(() => {
    if (desktopHook) {
      DOMPurify.addHook('afterSanitizeAttributes', desktopHook as never);
    }
  });

  it('formats Markdown, shows the title as text and removes scripts', () => {
    const { element } = render(
      '**Bold** <script>alert(1)</script><img src="x" onerror="alert(1)">' +
        ' [bad](javascript:alert(1))'
    );
    expect(element.querySelector('strong').textContent).toBe('Bold');
    expect(element.querySelector('h2').textContent).toBe('<i>News</i>');
    expect(element.querySelector('script, [onerror], a[href^="javascript"]')).toBeNull();
  });

  it('is named by its title without an ID, as a preview can be on the same page', () => {
    const { element } = render('Text');
    expect(element.querySelector('section').getAttribute('aria-label')).toBe('<i>News</i>');
    expect(element.querySelector('[id]')).toBeNull();
  });

  it('opens other sites in a new tab and Codever pages inside the app', () => {
    const { element, navigateByUrl } = render(
      '[policy](/privacy-policy?a=1#top) [blog](https://example.org/post)'
    );
    const [policy, blog] = Array.from(element.querySelectorAll('a'));
    expect(blog.target).toBe('_blank');
    expect(blog.rel).toBe('noopener');
    expect(policy.target).toBe('');

    expect(click(policy, { metaKey: true }).defaultPrevented).toBe(false);
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(click(policy).defaultPrevented).toBe(true);
    expect(navigateByUrl).toHaveBeenCalledWith('/privacy-policy?a=1#top');
  });

  it('opens all links of a preview in a new tab', () => {
    const { element, navigateByUrl } = render('[policy](/privacy-policy)', true);
    const link = element.querySelector('a');
    expect(link.target).toBe('_blank');
    link.addEventListener('click', (event) => event.preventDefault());
    click(link);
    expect(navigateByUrl).not.toHaveBeenCalled();
  });
});
