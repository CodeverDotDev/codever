import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs/operators';

import { DismissedNotificationsService } from '../../core/notifications/dismissed-notifications.service';
import { UserNotification } from '../../core/notifications/notification.model';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { NotificationBoxComponent } from '../notification-box/notification-box.component';

/** People there already register or read something important. */
const PAGES_WITHOUT_BOX = ['/register', '/terms-and-conditions', '/privacy-policy'];

/**
 * Shows the notifications for visitors one at a time, oldest first, at the
 * bottom of the window. They are loaded once, when the component is created.
 */
@Component({
  selector: 'app-visitor-notifications',
  templateUrl: './visitor-notifications.component.html',
  styleUrls: ['./visitor-notifications.component.scss'],
  imports: [NotificationBoxComponent],
})
export class VisitorNotificationsComponent implements OnInit {
  private readonly notificationsService = inject(NotificationsService);
  private readonly dismissed = inject(DismissedNotificationsService);
  private readonly destroyRef = inject(DestroyRef);

  /** Undefined until the first page is known, so that the box can't flash up. */
  private readonly path = toSignal(
    inject(Router).events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(({ urlAfterRedirects }) => urlAfterRedirects.split(/[?#]/)[0])
    )
  );
  private readonly notifications = signal<UserNotification[]>([]);
  protected readonly current = computed(() => {
    const path = this.path();
    return path && !PAGES_WITHOUT_BOX.includes(path) ? this.notifications()[0] : undefined;
  });

  ngOnInit(): void {
    this.notificationsService
      .getForVisitors()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (published) => {
          const dismissed = this.dismissed.keepOnly(published.map(({ id }) => id));
          this.notifications.set(published.filter(({ id }) => !dismissed.includes(id)));
        },
        // Not worth disturbing the visitor; the next page load tries again.
        error: (error) => console.error('Could not load the notifications', error),
      });
  }

  protected dismiss({ id }: UserNotification): void {
    this.dismissed.add(id);
    this.notifications.update((all) => all.filter((other) => other.id !== id));
  }
}
