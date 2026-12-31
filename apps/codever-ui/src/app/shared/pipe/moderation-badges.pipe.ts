import { inject, Pipe, PipeTransform } from '@angular/core';
import { catchError, distinctUntilChanged, forkJoin, map, Observable, of, startWith, switchMap } from 'rxjs';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { UserDataResource } from '../../core/model/user-data-resource.type';
import { ModerationTarget, PersonalModerationService } from '../../core/personal-moderation.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { ResourceFilterPipe } from './resource-filter.pipe';

interface BadgeState {
  ids?: Set<string>;
  unavailable?: boolean;
}

@Pipe({ name: 'moderationBadges' })
export class ModerationBadgesPipe implements PipeTransform {
  private readonly api = inject(PersonalModerationService);
  private readonly auth = inject(AuthenticationService);
  private readonly userInfo = inject(UserInfoStore);
  private readonly filter = new ResourceFilterPipe();

  // A pure pipe keeps one subscription per page/filter. AsyncPipe cancels it
  // when that page changes, and switchMap cancels on account changes.
  transform(entries: UserDataResource[], filterText = ''): Observable<BadgeState> {
    if (!this.auth.isLoggedIn()) {
      return of({});
    }
    const visible = this.filter.transform(entries, filterText);
    return this.userInfo.getUserId$().pipe(
      distinctUntilChanged(),
      switchMap((userId) => {
        const targets: ModerationTarget[] = [];
        for (const entry of visible) {
          const { type, _id: id } = entry;
          if (userId && entry.userId === userId && id &&
              'public' in entry && entry.public === false &&
              (type === 'bookmark' || type === 'note')) {
            targets.push({ type, id });
          }
        }
        if (!targets.length) {
          return of({});
        }
        const batches: Observable<{ entries: ModerationTarget[] }>[] = [];
        for (let i = 0; i < targets.length; i += 100) {
          batches.push(this.api.badges(userId, targets.slice(i, i + 100)));
        }
        return forkJoin(batches).pipe(
          map((results) => ({
            ids: new Set(results.flatMap(({ entries }) =>
              entries.map(({ type, id }) => `${type}:${id}`))),
          })),
          catchError(() => of({ unavailable: true })),
          startWith({})
        );
      }),
      catchError(() => of({ unavailable: true }))
    );
  }
}
