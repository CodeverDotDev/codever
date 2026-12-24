import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { LinkCheckInfoComponent } from './link-check-info.component';

describe('LinkCheckInfoComponent', () => {
  it('names the user agent and how to ask not to be checked', () => {
    TestBed.configureTestingModule({
      imports: [LinkCheckInfoComponent],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(LinkCheckInfoComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.textContent).toContain('CodeverLinkCheck/1.0');
    expect(
      element.querySelector('a[href="mailto:contact@codever.dev"]')
    ).not.toBeNull();
  });
});
