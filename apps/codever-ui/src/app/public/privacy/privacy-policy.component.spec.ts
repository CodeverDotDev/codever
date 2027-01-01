import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PrivacyPolicyComponent } from './privacy-policy.component';
import { PRIVACY_POLICY_VERSION } from '../../core/legal/terms-version';

describe('PrivacyPolicyComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PrivacyPolicyComponent],
      providers: [provideRouter([])],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(PrivacyPolicyComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the title with the version and effective date at the top', () => {
    const el = render();
    expect(el.querySelector('h1')?.textContent).toBe('Codever Privacy Policy');
    const version = el.querySelector('.legal-version')?.textContent ?? '';
    expect(version.replace(/\s+/g, ' ').trim()).toBe(
      'Version 2.1 — effective 1 January 2027'
    );
    expect(PRIVACY_POLICY_VERSION.version).toBe('2.1');
  });

  it('contains no placeholders or draft notices', () => {
    const text = render().textContent ?? '';
    expect(text).not.toContain('[[');
    expect(text).not.toContain(']]');
    expect(text).not.toMatch(/draft for legal review|\bDRAFT\b/);
  });

  it('names the operator and a contact email address', () => {
    const text = render().textContent ?? '';
    expect(text).toContain('Adrian Matei');
    expect(text).toContain('contact@codever.dev');
  });

  it('lists recipients, retention periods and rights', () => {
    const headings = Array.from(render().querySelectorAll('h2')).map(
      (h) => h.textContent?.trim()
    );
    expect(headings).toContain('4. Who receives your data');
    expect(headings).toContain('6. How long we keep it');
    expect(headings).toContain('7. Your rights');
  });

  it('explains what link checks send and store', () => {
    const text = render().textContent.replace(/\s+/g, ' ');
    expect(text).toContain('We open the links of public bookmarks');
    expect(text).toContain('not who saved the link');
    expect(text).toContain('we record the old and the new link');
  });

  it('explains who sees reports and owner messages and when they expire', () => {
    const text = render().textContent.replace(/\s+/g, ' ');
    expect(text).toContain('we record your account ID');
    expect(text).toContain('Only administrators can read report details');
    expect(text).toContain('an optional message from the moderator, not the reports');
    expect(text).toContain('90 days after the case closes, separate from the permanent action log');
  });
});
