import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AdminNotification,
  AdminNotificationInput,
  NotificationAudience,
} from '../../core/notifications/notification.model';
import { NotificationBoxComponent } from '../../shared/notification-box/notification-box.component';

export const MAX_TITLE_LENGTH = 120;
export const MAX_TEXT_LENGTH = 2000;

/** ISO time as the local value of a datetime-local input. */
const toLocalInput = (iso: string | null): string => {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

/** Writes a draft or corrects a published notification, with a preview. */
@Component({
  selector: 'app-notification-form',
  templateUrl: './notification-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, NotificationBoxComponent],
})
export class NotificationFormComponent implements OnInit {
  /** Missing for a new notification. */
  @Input() notification?: AdminNotification;
  @Input() saving = false;
  @Input() error = '';
  @Output() readonly saved = new EventEmitter<AdminNotificationInput>();
  @Output() readonly cancelled = new EventEmitter<void>();

  readonly maxTitle = MAX_TITLE_LENGTH;
  readonly maxText = MAX_TEXT_LENGTH;

  title = '';
  text = '';
  audience: NotificationAudience = 'existing';
  end = '';

  ngOnInit(): void {
    if (this.notification) {
      const { title, text, audience, endsAt } = this.notification;
      this.title = title;
      this.text = text;
      this.audience = audience;
      this.end = toLocalInput(endsAt);
    }
  }

  get published(): boolean {
    return this.notification?.status === 'published';
  }

  get heading(): string {
    if (!this.notification) {
      return 'New notification';
    }
    return this.published ? 'Correct published notification' : 'Edit draft';
  }

  get valid(): boolean {
    const title = this.title.trim().length;
    const text = this.text.trim().length;
    return title > 0 && title <= this.maxTitle && text > 0 && text <= this.maxText;
  }

  save(): void {
    if (!this.valid || this.saving) {
      return;
    }
    this.saved.emit({
      title: this.title.trim(),
      text: this.text.trim(),
      audience: this.audience,
      endsAt: this.end ? new Date(this.end).toISOString() : null,
    });
  }
}
