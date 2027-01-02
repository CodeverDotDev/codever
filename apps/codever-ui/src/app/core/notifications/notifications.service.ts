import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '../../../environments/environment';
import {
  AdminNotification,
  AdminNotificationInput,
  AdminNotificationPage,
  UserNotification,
} from './notification.model';

/**
 * Notifications from administrators to users and visitors. Responses are deliberately not
 * cached in localStorage: a withdrawn notification must not come back.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly httpClient = inject(HttpClient);
  private readonly adminUrl = `${environment.API_URL}/admin/notifications`;

  /** The notifications the user has not dismissed, oldest first. */
  getForUser(userId: string): Observable<UserNotification[]> {
    return this.httpClient
      .get<{ items: UserNotification[] }>(
        `${environment.API_URL}/personal/users/${userId}/notifications`
      )
      .pipe(map(({ items }) => items));
  }

  /** The notifications for people who are not signed in, oldest first. */
  getForVisitors(): Observable<UserNotification[]> {
    return this.httpClient
      .get<{ items: UserNotification[] }>(`${environment.API_URL}/public/notifications`)
      .pipe(map(({ items }) => items));
  }

  list(page: number, limit: number): Observable<AdminNotificationPage> {
    return this.httpClient.get<AdminNotificationPage>(this.adminUrl, {
      params: { page, limit },
    });
  }

  create(input: AdminNotificationInput): Observable<AdminNotification> {
    return this.httpClient.post<AdminNotification>(this.adminUrl, input);
  }

  update(id: string, input: AdminNotificationInput): Observable<AdminNotification> {
    return this.httpClient.put<AdminNotification>(`${this.adminUrl}/${id}`, input);
  }

  delete(id: string): Observable<void> {
    return this.httpClient.delete<void>(`${this.adminUrl}/${id}`);
  }

  publish(id: string): Observable<AdminNotification> {
    return this.httpClient.post<AdminNotification>(`${this.adminUrl}/${id}/publish`, {});
  }

  withdraw(id: string): Observable<AdminNotification> {
    return this.httpClient.post<AdminNotification>(`${this.adminUrl}/${id}/withdraw`, {});
  }
}
