import {
  NO_ERRORS_SCHEMA,
  provideZoneChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { ScrollStrategyOptions } from '@angular/cdk/overlay';
import { SwUpdate } from '@angular/service-worker';
import { NEVER, of } from 'rxjs';
import Keycloak from 'keycloak-js';
import { describe, expect, it, vi } from 'vitest';

import { AppComponent } from './app.component';
import { TermsAcceptanceService } from './core/legal/terms-acceptance.service';
import { UserInfoStore } from './core/user/user-info.store';
import { UserDataStore } from './core/user/userdata.store';
import { UserDataHistoryStore } from './core/user/userdata.history.store';
import { UserDataPinnedStore } from './core/user/userdata.pinned.store';
import { LoginDialogHelperService } from './core/login-dialog-helper.service';

/** Renders the app for a signed-in user, by default before the welcome message is acknowledged. */
const render = (accepted: WritableSignal<boolean>, welcomeAck = false, authenticated = true) => {
  if (!document.querySelector('#favicon')) {
    const link = document.createElement('link');
    link.id = 'favicon';
    document.head.appendChild(link);
  }
  const checkAfterSignIn = vi.fn().mockResolvedValue(undefined);
  const loadInitialUserDataFromDb = vi.fn();

  TestBed.configureTestingModule({
    imports: [AppComponent],
    providers: [
      provideZoneChangeDetection(),
      provideRouter([]),
      {
        provide: Keycloak,
        useValue: { authenticated, hasRealmRole: () => false },
      },
      {
        provide: UserInfoStore,
        useValue: {
          getUserInfoOidc$: () =>
            of({ sub: 'owner', given_name: 'Ada', email: 'ada@example.com' }),
        },
      },
      {
        provide: UserDataStore,
        useValue: {
          loadInitialUserDataFromDb,
          getUserData$: () => of({ welcomeAck }),
        },
      },
      { provide: UserDataHistoryStore, useValue: { getHistory$: () => NEVER } },
      {
        provide: UserDataPinnedStore,
        useValue: { getPinnedResources$: () => NEVER },
      },
      { provide: TermsAcceptanceService, useValue: { accepted, checkAfterSignIn } },
      { provide: MatDialog, useValue: { open: () => undefined } },
      { provide: LoginDialogHelperService, useValue: {} },
      { provide: ScrollStrategyOptions, useValue: { noop: () => ({}) } },
      {
        provide: SwUpdate,
        useValue: {
          isEnabled: false,
          versionUpdates: NEVER,
          checkForUpdate: () => Promise.resolve(false),
          activateUpdate: () => Promise.resolve(true),
        },
      },
    ],
  });
  TestBed.overrideComponent(AppComponent, {
    set: { imports: [RouterLink, AsyncPipe], schemas: [NO_ERRORS_SCHEMA] },
  });

  const fixture = TestBed.createComponent(AppComponent);
  fixture.detectChanges();
  return { fixture, checkAfterSignIn, loadInitialUserDataFromDb };
};

const welcomeShown = (element: HTMLElement) =>
  element.textContent.includes('Welcome to Codever 🙏');

describe('AppComponent and the Terms of Service', () => {
  it('checks the acceptance status after loading the user data', () => {
    const { checkAfterSignIn, loadInitialUserDataFromDb } = render(signal(false));

    expect(loadInitialUserDataFromDb).toHaveBeenCalled();
    expect(checkAfterSignIn).toHaveBeenCalledTimes(1);
  });

  it('shows the welcome message only after the Terms are accepted', () => {
    const accepted = signal(false);
    const { fixture } = render(accepted);
    const element = fixture.nativeElement as HTMLElement;

    expect(welcomeShown(element)).toBe(false);

    accepted.set(true);
    fixture.detectChanges();

    expect(welcomeShown(element)).toBe(true);
  });

  it('shows notifications only after the Terms and the welcome message', () => {
    const shown = (element: HTMLElement) =>
      element.querySelector('app-user-notifications') !== null;
    const accepted = signal(false);
    const { fixture } = render(accepted, true);
    expect(shown(fixture.nativeElement)).toBe(false);
    accepted.set(true);
    fixture.detectChanges();
    expect(shown(fixture.nativeElement)).toBe(true);

    TestBed.resetTestingModule();
    expect(shown(render(signal(true)).fixture.nativeElement)).toBe(false);
  });

  it('shows notifications for visitors only to people who are not signed in', () => {
    const shown = (authenticated: boolean) => {
      const { fixture } = render(signal(true), true, authenticated);
      const element = fixture.nativeElement as HTMLElement;
      return ['app-visitor-notifications', 'app-user-notifications'].map(
        (selector) => element.querySelector(selector) !== null
      );
    };
    expect(shown(true)).toEqual([false, true]);
    TestBed.resetTestingModule();
    expect(shown(false)).toEqual([true, false]);
  });
});
