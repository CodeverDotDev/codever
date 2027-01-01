import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';

import {
  AdminNotification,
  AdminNotificationInput,
  NotificationAudience,
  NotificationStatus,
} from '../../core/notifications/notification.model';
import { NotificationsService } from '../../core/notifications/notifications.service';
import {
  AdminConfirmDialogComponent,
  AdminConfirmDialogData,
} from '../admin-confirm-dialog/admin-confirm-dialog.component';
import { NotificationFormComponent } from './notification-form.component';

export const NOTIFICATIONS_PAGE_SIZE = 25;

/** What publishing a notification means, by audience. */
const PUBLISH_MESSAGES: Record<NotificationAudience, string> = {
  existing:
    "Show this notification to all existing users? Users who register later won't see it.",
  all: 'Show this notification to all users, including new ones who register later?',
  visitors:
    'Show this notification to all visitors who are not signed in, at the bottom of public pages?',
};

/** Notifications to users and visitors: write, publish, correct and withdraw them. */
@Component({
  selector: 'app-admin-notifications',
  templateUrl: './admin-notifications.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [DatePipe, NotificationFormComponent],
})
export class AdminNotificationsComponent implements OnInit {
  private readonly notificationsService = inject(NotificationsService);
  private readonly dialog = inject(MatDialog);

  readonly pageSize = NOTIFICATIONS_PAGE_SIZE;
  readonly audiences: Record<NotificationAudience, string> = {
    existing: 'Existing users',
    all: 'All users, including new ones',
    visitors: 'Visitors (not signed in)',
  };
  readonly badges: Record<NotificationStatus, string> = {
    draft: 'text-bg-secondary',
    published: 'text-bg-success',
    ended: 'text-bg-light',
    withdrawn: 'text-bg-warning',
  };

  items: AdminNotification[] = [];
  page = 1;
  total = 0;
  loading = false;
  busy = false;
  notice = '';

  formOpen = false;
  formError = '';
  edited?: AdminNotification;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.notificationsService.list(this.page, this.pageSize).subscribe({
      next: ({ items, total }) => {
        this.items = items;
        this.total = total;
        this.loading = false;
      },
      error: () => {
        this.items = [];
        this.loading = false;
        this.notice = 'The notifications could not be loaded.';
      },
    });
  }

  goToPage(page: number): void {
    this.page = page;
    this.load();
  }

  openForm(notification?: AdminNotification): void {
    this.edited = notification;
    this.formError = '';
    this.notice = '';
    this.formOpen = true;
  }

  closeForm(): void {
    this.formOpen = false;
    this.edited = undefined;
  }

  save(input: AdminNotificationInput): void {
    this.busy = true;
    this.formError = '';
    const request = this.edited
      ? this.notificationsService.update(this.edited.id, input)
      : this.notificationsService.create(input);
    request.subscribe({
      next: () => {
        this.busy = false;
        if (!this.edited) {
          this.page = 1;
        }
        this.closeForm();
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.busy = false;
        this.formError = this.errorText(error); // keep the form and its text
        this.reloadIfStale(error);
      },
    });
  }

  publish(notification: AdminNotification): void {
    this.confirmAndRun(
      {
        title: 'Publish notification',
        message:
          PUBLISH_MESSAGES[notification.audience] +
          " Its audience can't be changed afterwards.",
        confirmLabel: 'Publish',
        items: [notification.title],
      },
      () => this.notificationsService.publish(notification.id)
    );
  }

  withdraw(notification: AdminNotification): void {
    this.confirmAndRun(
      {
        title: 'Withdraw notification',
        message: "Stop showing this notification? It can't be published again.",
        confirmLabel: 'Withdraw',
        items: [notification.title],
      },
      () => this.notificationsService.withdraw(notification.id)
    );
  }

  delete(notification: AdminNotification): void {
    this.confirmAndRun(
      {
        title: 'Delete draft',
        message: "Delete this draft? It can't be restored.",
        confirmLabel: 'Delete',
        items: [notification.title],
      },
      () => this.notificationsService.delete(notification.id)
    );
  }

  private confirmAndRun(data: AdminConfirmDialogData, run: () => Observable<unknown>): void {
    this.notice = '';
    this.dialog
      .open(AdminConfirmDialogComponent, { data, autoFocus: false })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) {
          return;
        }
        this.busy = true;
        run().subscribe({
          next: () => {
            this.busy = false;
            this.load();
          },
          error: (error: HttpErrorResponse) => {
            this.busy = false;
            this.notice = this.errorText(error);
            this.reloadIfStale(error);
          },
        });
      });
  }

  /** The list shows an outdated status after these answers. */
  private reloadIfStale(error: HttpErrorResponse): void {
    if (error.status === 404 || error.status === 409) {
      this.load();
    }
  }

  private errorText(error: HttpErrorResponse): string {
    switch (error.status) {
      case 400:
        return (error.error?.validationErrors || ['The notification is not valid']).join('. ') + '.';
      case 404:
        return 'This notification no longer exists.';
      case 409:
        return `${error.error?.message || 'The notification has changed'}.`;
      default:
        return 'This could not be saved. Please try again later.';
    }
  }
}
