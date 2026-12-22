import { Injectable, Injector, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import Keycloak from 'keycloak-js';
import { Observable, firstValueFrom } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  TermsAcceptanceDialogComponent,
  TermsAcceptanceDialogData,
} from '../../shared/dialog/terms-acceptance-dialog/terms-acceptance-dialog.component';
import { SignOutService } from '../auth/sign-out.service';
import { DataPortabilityService } from '../user/data-portability.service';

/** Response of GET/POST /personal/users/:userId/terms-acceptance. */
export interface TermsAcceptanceStatus {
  currentVersion: string;
  effectiveDate: string;
  accepted: boolean;
  acceptedVersion: string | null;
  acceptedAt: string | null;
  /** true if the user used Codever before (asked for updated Terms) */
  existingUser: boolean;
}

/**
 * Reads and records the user's acceptance of the current Terms of Service
 * and opens the acceptance dialog. Nothing is cached in localStorage: the
 * API is the only source of the acceptance status.
 */
@Injectable({ providedIn: 'root' })
export class TermsAcceptanceService {
  private readonly httpClient = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly keycloak = inject(Keycloak);
  private readonly signOutService = inject(SignOutService);
  // resolved on use: the HTTP interceptor depends on this service, and
  // DataPortabilityService depends on stores that use HttpClient
  private readonly injector = inject(Injector);

  /** True once the user is known to have accepted the current version. */
  readonly accepted = signal(false);

  private dialogRef: MatDialogRef<TermsAcceptanceDialogComponent> | null =
    null;

  private get baseUrl(): string {
    return `${environment.API_URL}/personal/users/${this.keycloak.subject}/terms-acceptance`;
  }

  getStatus(): Observable<TermsAcceptanceStatus> {
    return this.httpClient
      .get<TermsAcceptanceStatus>(this.baseUrl)
      .pipe(tap((status) => this.accepted.set(status.accepted)));
  }

  accept(version: string): Observable<TermsAcceptanceStatus> {
    return this.httpClient
      .post<TermsAcceptanceStatus>(this.baseUrl, { version })
      .pipe(tap((status) => this.accepted.set(status.accepted)));
  }

  /** Checks the status after sign-in and asks for acceptance if needed. */
  async checkAfterSignIn(): Promise<void> {
    const status = await firstValueFrom(this.getStatus());
    if (!status.accepted) {
      this.prompt(status);
    }
  }

  /**
   * Opens the acceptance dialog, at most one at a time. Without a status
   * (e.g. after a 403 TERMS_NOT_ACCEPTED) the current status is read first.
   */
  async prompt(status?: TermsAcceptanceStatus): Promise<void> {
    if (this.dialogRef) {
      return;
    }
    // reserve the slot before the request so a burst of 403s opens one dialog
    this.dialogRef = {} as MatDialogRef<TermsAcceptanceDialogComponent>;
    try {
      const current = status ?? (await firstValueFrom(this.getStatus()));
      if (current.accepted) {
        this.dialogRef = null;
        return;
      }
      this.accepted.set(false);
      const data: TermsAcceptanceDialogData = {
        currentVersion: current.currentVersion,
        effectiveDate: current.effectiveDate,
        acceptedVersion: current.acceptedVersion,
        existingUser: current.existingUser,
        accept: (version) => this.accept(version),
        decline: () => this.decline(),
        exportBookmarks: () =>
          this.dataPortability().openBookmarksExport(this.keycloak.subject),
        exportNotes: () =>
          this.dataPortability().openNotesExport(this.keycloak.subject),
      };
      this.dialogRef = this.dialog.open(TermsAcceptanceDialogComponent, {
        data,
        disableClose: true,
        closeOnNavigation: false,
        width: '760px',
        maxWidth: '95vw',
        autoFocus: 'first-tabbable',
      });
      this.dialogRef.afterClosed().subscribe(() => (this.dialogRef = null));
    } catch (error) {
      this.dialogRef = null;
      throw error;
    }
  }

  private dataPortability(): DataPortabilityService {
    return this.injector.get(DataPortabilityService);
  }

  /** The dialog already told the user how to request account deletion. */
  private decline(): void {
    void this.signOutService.signOut();
  }
}
