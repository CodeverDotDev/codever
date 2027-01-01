import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../../environments/environment';
import type { OwnerNotice } from '../../core/personal-moderation.service';
import { OwnerModerationNoticeComponent } from './owner-moderation-notice.component';

describe('OwnerModerationNoticeComponent', () => {
  const url = (id: string) => `${environment.API_URL}/personal/users/owner/moderation-notices/note/${id}`;
  const notice: OwnerNotice = { reason: 'spam', ownerMessage: 'Please fix' };
  let http: HttpTestingController;
  let fixture: ComponentFixture<OwnerModerationNoticeComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function render(dismissible: boolean, response: OwnerNotice): void {
    fixture = TestBed.createComponent(OwnerModerationNoticeComponent);
    fixture.componentRef.setInput('type', 'note');
    fixture.componentRef.setInput('userId', 'owner');
    fixture.componentRef.setInput('entryId', 'n1');
    fixture.componentRef.setInput('dismissible', dismissible);
    fixture.detectChanges();
    http.expectOne(url('n1')).flush(response);
    fixture.detectChanges();
  }
  const shown = () => fixture.nativeElement.querySelector('app-moderation-notice');
  const button = (): HTMLButtonElement | null => fixture.nativeElement.querySelector('button');

  it('hides the notice only after Got it was saved', () => {
    render(true, notice);
    button().click();
    fixture.detectChanges();
    expect(button().disabled).toBe(true);
    const request = http.expectOne(`${url('n1')}/acknowledgment`);
    expect(request.request.method).toBe('POST');
    request.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(shown()).toBeNull();
  });

  it('keeps the notice and allows another try when saving fails', () => {
    render(true, notice);
    button().click();
    http.expectOne(`${url('n1')}/acknowledgment`).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(shown().textContent).toContain('Please fix');
    expect(fixture.nativeElement.querySelector('[role=alert]')).not.toBeNull();
    expect(button().disabled).toBe(false);
  });

  it('stays hidden on details once acknowledged', () => {
    render(true, { ...notice, acknowledged: true });
    expect(shown()).toBeNull();
  });

  it('stays in the edit form, without a button', () => {
    render(false, { ...notice, acknowledged: true });
    expect(shown().textContent).toContain('Please fix');
    expect(button()).toBeNull();
  });

  it('does not hide the notice of the next entry with a late answer', () => {
    render(true, notice);
    button().click();
    const late = http.expectOne(`${url('n1')}/acknowledgment`);
    fixture.componentRef.setInput('entryId', 'n2');
    fixture.detectChanges();
    http.expectOne(url('n2')).flush({ reason: 'misleading' });
    late.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(shown().textContent).toContain('Misleading content');
  });
});
