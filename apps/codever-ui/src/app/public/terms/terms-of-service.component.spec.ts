import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TermsOfServiceComponent } from './terms-of-service.component';
import { TERMS_VERSION } from '../../core/legal/terms-version';

describe('TermsOfServiceComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TermsOfServiceComponent],
      providers: [provideRouter([])],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(TermsOfServiceComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the title with the version and effective date at the top', () => {
    const el = render();
    expect(el.querySelector('h1')?.textContent).toBe('Codever Terms of Service');
    const version = el.querySelector('.legal-version')?.textContent ?? '';
    expect(version.replace(/\s+/g, ' ').trim()).toBe(
      'Version 2.0 — effective 22 December 2026'
    );
    expect(TERMS_VERSION.version).toBe('2.0');
  });

  it('contains no placeholders or draft notices', () => {
    const text = render().textContent ?? '';
    expect(text).not.toContain('[[');
    expect(text).not.toContain(']]');
    expect(text).not.toMatch(/draft for legal review|\bDRAFT\b/);
  });

  it('links to the Privacy Policy inside the app', () => {
    const link = render().querySelector('a[href="/privacy-policy"]');
    expect(link).not.toBeNull();
  });
});
