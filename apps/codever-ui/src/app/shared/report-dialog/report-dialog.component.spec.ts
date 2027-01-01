import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import iziToast from 'izitoast';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { UserInfoStore } from '../../core/user/user-info.store';
import { ReportDialogComponent } from './report-dialog.component';

describe('ReportDialogComponent', () => {
  let fixture: ComponentFixture<ReportDialogComponent>;
  let http: HttpTestingController;
  let dialog: { close: ReturnType<typeof vi.fn> };
  const url = `${environment.API_URL}/personal/users/reader/content-reports`;

  beforeEach(() => {
    dialog = { close: vi.fn() };
    vi.spyOn(iziToast, 'success').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: UserInfoStore, useValue: { getUserId$: () => of('reader') } },
        { provide: MAT_DIALOG_DATA, useValue: { type: 'note', id: 'abc' } },
        { provide: MatDialogRef, useValue: dialog },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReportDialogComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('explains review and confidentiality, offers distinct reasons and cancels without sending', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('An administrator will review');
    expect(el.textContent).toContain('Do not include personal information');
    expect(Array.from(el.querySelectorAll<HTMLOptionElement>('option:not(:disabled)'), option => option.value))
      .toEqual(['spam', 'misleading', 'inappropriate', 'off_topic', 'other']);
    expect(el.querySelector<HTMLButtonElement>('[type=submit]').disabled).toBe(true);
    el.querySelector<HTMLButtonElement>('[type=button]').click();
    expect(dialog.close).toHaveBeenCalledWith();
  });

  it('posts only valid fields under the caller ID and acknowledges only acceptance', () => {
    const form = fixture.componentInstance;
    form.submit();
    form.reason = 'off_topic';
    form.details = 'x'.repeat(501);
    form.submit();
    http.expectNone(url);
    form.details = ` ${'x'.repeat(500)} `;
    form.submit();
    form.submit();
    const req = http.expectOne({ method: 'POST', url });
    expect(req.request.body).toEqual({
      type: 'note', id: 'abc', reason: 'off_topic', details: 'x'.repeat(500),
    });
    expect(req.request.cache).toBe('no-store');
    expect(dialog.close).not.toHaveBeenCalled();
    expect(iziToast.success).not.toHaveBeenCalled();
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(dialog.close).toHaveBeenCalledWith(true);
    expect(iziToast.success).toHaveBeenCalledOnce();
  });

  it('keeps failed input editable and respects the retry delay', () => {
    vi.useFakeTimers();
    const form = fixture.componentInstance;
    form.reason = 'spam';
    form.details = 'Advert links';
    form.submit();
    http.expectOne(url).flush(null, {
      status: 429, statusText: 'Slow down', headers: { 'Retry-After': '2' },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Try again in 2 seconds');
    vi.advanceTimersByTime(1000);
    form.submit();
    http.expectNone(url);
    vi.advanceTimersByTime(1000);
    form.submit();
    const retry = http.expectOne(url);
    expect(retry.request.body).toMatchObject({ reason: 'spam', details: 'Advert links' });
    retry.flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('could not be sent');
    expect(form.details).toBe('Advert links');
    expect(dialog.close).not.toHaveBeenCalled();
    expect(iziToast.success).not.toHaveBeenCalled();
    form.details = ' ';
    form.submit();
    expect(http.expectOne(url).request.body).not.toHaveProperty('details');
  });
});
