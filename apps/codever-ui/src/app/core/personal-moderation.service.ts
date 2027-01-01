import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ModerationTarget {
  type: 'bookmark' | 'note';
  id: string;
}

export interface ContentReport extends ModerationTarget {
  reason: 'spam' | 'misleading' | 'inappropriate' | 'off_topic' | 'other';
  details?: string;
}

export interface OwnerNotice {
  reason: 'off_topic' | 'spam' | 'misleading' | 'inappropriate' | 'other_violation';
  ownerMessage?: string;
  /** The owner chose "Got it"; only the edit form still shows the notice. */
  acknowledged?: true;
}

const uncached = { cache: 'no-store', transferCache: false } as const;

@Injectable({ providedIn: 'root' })
export class PersonalModerationService {
  private readonly http = inject(HttpClient);

  private userUrl(userId: string): string {
    return `${environment.API_URL}/personal/users/${encodeURIComponent(userId)}`;
  }

  report(userId: string, report: ContentReport): Observable<void> {
    return this.http.post<void>(
      `${this.userUrl(userId)}/content-reports`, report, uncached
    );
  }

  notice(userId: string, { type, id }: ModerationTarget): Observable<OwnerNotice | null> {
    return this.http.get<OwnerNotice | null>(
      `${this.userUrl(userId)}/moderation-notices/${type}/${encodeURIComponent(id)}`,
      uncached
    );
  }

  acknowledgeNotice(userId: string, { type, id }: ModerationTarget): Observable<void> {
    return this.http.post<void>(
      `${this.userUrl(userId)}/moderation-notices/${type}/${encodeURIComponent(id)}/acknowledgment`,
      null, uncached
    );
  }

  badges(userId: string, entries: ModerationTarget[]): Observable<{ entries: ModerationTarget[] }> {
    return this.http.post<{ entries: ModerationTarget[] }>(
      `${this.userUrl(userId)}/moderation-notices/badges`, { entries }, uncached
    );
  }
}
