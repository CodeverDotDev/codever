import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { UserNotification } from '../../core/notifications/notification.model';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { UserDataStore } from '../../core/user/userdata.store';
import { NotificationBoxComponent } from '../notification-box/notification-box.component';

/**
 * Shows the user's notifications one at a time, oldest first. They are loaded
 * once, when the component is created.
 */
@Component({
  selector: 'app-user-notifications',
  templateUrl: './user-notifications.component.html',
  imports: [NotificationBoxComponent],
})
export class UserNotificationsComponent implements OnInit {
  readonly userId = input.required<string>();

  private readonly notificationsService = inject(NotificationsService);
  private readonly userDataStore = inject(UserDataStore);
  private readonly destroyRef = inject(DestroyRef);

  private readonly notifications = signal<UserNotification[]>([]);
  protected readonly current = computed(() => this.notifications()[0]);
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);

  ngOnInit(): void {
    this.notificationsService
      .getForUser(this.userId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (notifications) => this.notifications.set(notifications),
        // Not worth disturbing the user; the next page load tries again.
        error: (error) => console.error('Could not load the notifications', error),
      });
  }

  protected dismiss({ id }: UserNotification): void {
    this.saving.set(true);
    this.failed.set(false);
    this.userDataStore
      .acknowledgeNotification$(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notifications.update((all) => all.filter((other) => other.id !== id));
        },
        error: () => {
          this.saving.set(false);
          this.failed.set(true);
        },
      });
  }
}
