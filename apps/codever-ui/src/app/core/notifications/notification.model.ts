/** What users see of a notification. */
export interface UserNotification {
  id: string;
  title: string;
  /** Markdown */
  text: string;
}

export type NotificationAudience = 'existing' | 'all' | 'visitors';
export type NotificationStatus = 'draft' | 'published' | 'ended' | 'withdrawn';

export interface AdminNotificationInput {
  title: string;
  text: string;
  audience: NotificationAudience;
  endsAt: string | null;
}

export interface AdminNotification extends AdminNotificationInput {
  id: string;
  status: NotificationStatus;
  publishedAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminNotificationPage {
  items: AdminNotification[];
  page: number;
  limit: number;
  total: number;
}
