import { Component, computed, input, linkedSignal, output } from '@angular/core';
import {
  disabled,
  form,
  FormField,
  FormRoot,
  SchemaPath,
  validate,
} from '@angular/forms/signals';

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

interface NotificationFormModel {
  title: string;
  text: string;
  audience: NotificationAudience;
  /** Local time of the datetime-local input, or empty. */
  end: string;
}

const toModel = (notification?: AdminNotification): NotificationFormModel => ({
  title: notification?.title ?? '',
  text: notification?.text ?? '',
  audience: notification?.audience ?? 'existing',
  end: toLocalInput(notification?.endsAt ?? null),
});

/**
 * Like the API, counts after trimming. maxLength() would also set the native
 * attribute, which cuts off pasted text without telling the user.
 */
const trimmedLength = (path: SchemaPath<string>, max: number): void =>
  validate(path, ({ value }) => {
    const { length } = value().trim();
    return length > 0 && length <= max
      ? null
      : { kind: 'trimmedLength', message: `Enter 1 to ${max} characters` };
  });

/** Writes a draft or corrects a published notification, with a preview. */
@Component({
  selector: 'app-notification-form',
  templateUrl: './notification-form.component.html',
  imports: [FormField, FormRoot, NotificationBoxComponent],
})
export class NotificationFormComponent {
  /** Missing for a new notification. */
  readonly notification = input<AdminNotification>();
  readonly saving = input(false);
  readonly error = input('');
  readonly saved = output<AdminNotificationInput>();
  readonly cancelled = output<void>();

  protected readonly maxTitle = MAX_TITLE_LENGTH;
  protected readonly maxText = MAX_TEXT_LENGTH;

  protected readonly published = computed(
    () => this.notification()?.status === 'published'
  );
  protected readonly heading = computed(() => {
    if (!this.notification()) {
      return 'New notification';
    }
    return this.published() ? 'Correct published notification' : 'Edit draft';
  });

  private readonly model = linkedSignal(() => toModel(this.notification()));
  protected readonly form = form(
    this.model,
    (path) => {
      trimmedLength(path.title, MAX_TITLE_LENGTH);
      trimmedLength(path.text, MAX_TEXT_LENGTH);
      disabled(path.audience, { when: () => this.published() });
    },
    { submission: { action: async () => this.save() } }
  );

  protected readonly titleLength = computed(() => this.model().title.trim().length);
  protected readonly textLength = computed(() => this.model().text.trim().length);

  /** Runs only if the form is valid. The parent saves and reports errors. */
  private save(): void {
    if (this.saving()) {
      return;
    }
    const { title, text, audience, end } = this.model();
    this.saved.emit({
      title: title.trim(),
      text: text.trim(),
      audience,
      endsAt: end ? new Date(end).toISOString() : null,
    });
  }
}
