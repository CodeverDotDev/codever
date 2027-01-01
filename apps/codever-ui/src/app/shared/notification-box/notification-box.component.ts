import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { MarkdownService } from '../../core/markdown/markdown.service';

/** Adds target and rel to links that leave Codever, and to all in a preview. */
const withNewTabLinks = (html: string, all: boolean): string => {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  body.querySelectorAll('a[href]').forEach((element) => {
    const link = element as HTMLAnchorElement;
    if (all || link.origin !== window.location.origin) {
      link.target = '_blank';
      link.rel = 'noopener';
    }
  });
  return body.innerHTML;
};

/**
 * A notification as users see it, with its text rendered from Markdown.
 * Buttons go into the content.
 */
@Component({
  selector: 'app-notification-box',
  templateUrl: './notification-box.component.html',
  styleUrls: ['./notification-box.component.scss'],
})
export class NotificationBoxComponent {
  readonly title = input.required<string>();
  /** Markdown */
  readonly text = input.required<string>();
  /** In a preview, links must not leave the form. */
  readonly preview = input(false);

  private readonly markdown = inject(MarkdownService);
  private readonly router = inject(Router);

  protected readonly html = computed(() =>
    withNewTabLinks(this.markdown.toHtml(this.text()), this.preview())
  );

  /** Opens links to Codever pages without reloading the app. */
  protected openLink(event: MouseEvent): void {
    const link = (event.target as HTMLElement).closest('a');
    const plainClick =
      event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    if (!link?.href || link.target || !plainClick || link.origin !== window.location.origin) {
      return;
    }
    event.preventDefault();
    this.router.navigateByUrl(link.pathname + link.search + link.hash);
  }
}
