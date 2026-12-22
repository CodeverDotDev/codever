import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import Keycloak from 'keycloak-js';
import { Subject } from 'rxjs';
import {
  TermsAcceptanceService,
  TermsAcceptanceStatus,
} from './terms-acceptance.service';
import { SignOutService } from '../auth/sign-out.service';
import { DataPortabilityService } from '../user/data-portability.service';
import { TermsAcceptanceDialogComponent } from '../../shared/dialog/terms-acceptance-dialog/terms-acceptance-dialog.component';
import { environment } from '../../../environments/environment';

const url = `${environment.API_URL}/personal/users/owner/terms-acceptance`;

const status = (
  overrides: Partial<TermsAcceptanceStatus> = {}
): TermsAcceptanceStatus => ({
  currentVersion: '2.0',
  effectiveDate: '2026-12-22',
  accepted: false,
  acceptedVersion: null,
  acceptedAt: null,
  existingUser: false,
  ...overrides,
});

describe('TermsAcceptanceService', () => {
  let service: TermsAcceptanceService;
  let http: HttpTestingController;
  let afterClosed: Subject<unknown>;
  let dialog: { open: ReturnType<typeof vi.fn> };
  let signOut: ReturnType<typeof vi.fn>;
  let setItemSpy: ReturnType<typeof vi.spyOn>;
  let portability: {
    openBookmarksExport: ReturnType<typeof vi.fn>;
    openNotesExport: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    portability = { openBookmarksExport: vi.fn(), openNotesExport: vi.fn() };
    afterClosed = new Subject();
    dialog = {
      open: vi.fn(() => ({ afterClosed: () => afterClosed })),
    };
    signOut = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: dialog },
        { provide: Keycloak, useValue: { subject: 'owner' } },
        { provide: SignOutService, useValue: { signOut } },
        { provide: DataPortabilityService, useValue: portability },
      ],
    });
    service = TestBed.inject(TermsAcceptanceService);
    http = TestBed.inject(HttpTestingController);
    setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
  });

  afterEach(() => {
    http.verify();
    setItemSpy.mockRestore();
  });

  it('reads the status from the API without caching it in localStorage', () => {
    let result: TermsAcceptanceStatus | undefined;
    service.getStatus().subscribe((s) => (result = s));

    const request = http.expectOne(url);
    expect(request.request.method).toBe('GET');
    request.flush(status({ accepted: true, acceptedVersion: '2.0' }));

    expect(result?.accepted).toBe(true);
    expect(service.accepted()).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();
  });

  it('posts the version when accepting', () => {
    service.accept('2.0').subscribe();

    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ version: '2.0' });
    request.flush(status({ accepted: true, acceptedVersion: '2.0' }));

    expect(service.accepted()).toBe(true);
  });

  it('opens the welcome dialog for a new user after sign-in', async () => {
    const check = service.checkAfterSignIn();
    http.expectOne(url).flush(status());
    await check;

    expect(dialog.open).toHaveBeenCalledTimes(1);
    const [component, config] = dialog.open.mock.calls[0];
    expect(component).toBe(TermsAcceptanceDialogComponent);
    expect(config).toMatchObject({
      disableClose: true,
      closeOnNavigation: false,
      data: { currentVersion: '2.0', acceptedVersion: null, existingUser: false },
    });
  });

  it('opens the dialog with the old version after a version change', async () => {
    const check = service.checkAfterSignIn();
    http
      .expectOne(url)
      .flush(
        status({ currentVersion: '2.1', acceptedVersion: '2.0', existingUser: true })
      );
    await check;

    expect(dialog.open.mock.calls[0][1].data).toMatchObject({
      currentVersion: '2.1',
      acceptedVersion: '2.0',
      existingUser: true,
    });
  });

  it('opens no dialog for a user who accepted the current version', async () => {
    const check = service.checkAfterSignIn();
    http
      .expectOne(url)
      .flush(status({ accepted: true, acceptedVersion: '2.0' }));
    await check;

    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('opens at most one dialog at a time', async () => {
    await service.prompt(status());
    await service.prompt(status());
    expect(dialog.open).toHaveBeenCalledTimes(1);

    afterClosed.next('accepted');
    await service.prompt(status());
    expect(dialog.open).toHaveBeenCalledTimes(2);
  });

  it('reads the status before prompting without one, once for a burst', async () => {
    const first = service.prompt();
    const second = service.prompt();
    http.expectOne(url).flush(status());
    await Promise.all([first, second]);

    expect(dialog.open).toHaveBeenCalledTimes(1);
  });

  it('signs out when the dialog reports a decline', async () => {
    await service.prompt(status());

    dialog.open.mock.calls[0][1].data.decline();

    expect(signOut).toHaveBeenCalled();
  });

  it('lets the dialog open the exports for the signed-in user', async () => {
    const check = service.checkAfterSignIn();
    http.expectOne(url).flush(status());
    await check;
    const data = dialog.open.mock.calls[0][1].data;

    data.exportBookmarks();
    data.exportNotes();

    expect(portability.openBookmarksExport).toHaveBeenCalledWith('owner');
    expect(portability.openNotesExport).toHaveBeenCalledWith('owner');
  });
});
