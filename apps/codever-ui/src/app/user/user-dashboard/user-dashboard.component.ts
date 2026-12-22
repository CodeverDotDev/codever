import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { catchError, of } from 'rxjs';
import { UserInfoStore } from '../../core/user/user-info.store';
import { DataPortabilityService } from '../../core/user/data-portability.service';
import { TermsAcceptanceService } from '../../core/legal/terms-acceptance.service';
import {
  DeleteAccountRequestDialogComponent,
  DeleteAccountRequestDialogData,
} from '../../shared/dialog/delete-account-request-dialog/delete-account-request-dialog.component';

@Component({
  selector: 'app-dashboard',
  templateUrl: './user-dashboard.component.html',
  styleUrls: ['./user-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink, DatePipe],
})
export class UserDashboardComponent {
  private readonly dataPortability = inject(DataPortabilityService);
  private readonly dialog = inject(MatDialog);

  /** OIDC user info: `sub` is the user ID, plus the username. */
  readonly userInfo = toSignal(inject(UserInfoStore).getUserInfoOidc$());

  /** Terms acceptance status, or null while loading or when it failed. */
  readonly termsStatus = toSignal(
    inject(TermsAcceptanceService)
      .getStatus()
      .pipe(catchError(() => of(null))),
    { initialValue: null }
  );

  exportBookmarks(): void {
    this.dataPortability.openBookmarksExport(this.userInfo().sub);
  }

  exportNotes(): void {
    this.dataPortability.openNotesExport(this.userInfo().sub);
  }

  importBookmarks(): void {
    this.dataPortability.openBookmarksImport(this.userInfo().sub);
  }

  requestAccountDeletion(): void {
    const { sub, preferred_username } = this.userInfo();
    this.dialog.open<
      DeleteAccountRequestDialogComponent,
      DeleteAccountRequestDialogData
    >(DeleteAccountRequestDialogComponent, {
      data: { userId: sub, username: preferred_username },
      autoFocus: 'first-tabbable',
      width: '600px',
      maxWidth: '95vw',
    });
  }
}
