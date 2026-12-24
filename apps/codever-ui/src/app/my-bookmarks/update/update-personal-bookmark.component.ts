import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Bookmark } from '../../core/model/bookmark';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { EMPTY, Observable } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { SaveBookmarkFormComponent } from '../save-bookmark-form/save-bookmark-form.component';
import {
  EntryLoadError,
  EntryLoadErrorComponent,
  toEntryLoadError,
} from '../../shared/entry-load-error/entry-load-error.component';

@Component({
  selector: 'app-update-bookmark',
  templateUrl: './update-personal-bookmark.component.html',
  styleUrls: ['./update-personal-bookmark.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [SaveBookmarkFormComponent, EntryLoadErrorComponent, RouterLink],
})
export class UpdatePersonalBookmarkComponent implements OnInit {
  bookmark$: Observable<Bookmark>;
  loadError: EntryLoadError | null = null;
  bookmarkId: string;
  userId: string;

  constructor(
    private route: ActivatedRoute,
    private personalBookmarksService: PersonalBookmarksService,
    private userInfoStore: UserInfoStore
  ) {}

  ngOnInit(): void {
    // Always load the latest version from the API before editing. Relying on a
    // bookmark passed via router state (e.g. from the pinned / quick-access
    // panel, history or search) could load a stale copy and, on save,
    // overwrite newer changes made elsewhere (a lost update).
    this.bookmark$ = this.userInfoStore.getUserInfoOidc$().pipe(
      switchMap((userInfo) => {
        this.userId = userInfo.sub;
        this.bookmarkId = this.route.snapshot.paramMap.get('id');
        return this.personalBookmarksService
          .getPersonalBookmarkById(this.userId, this.bookmarkId)
          .pipe(
            catchError((error: unknown) => {
              this.loadError = toEntryLoadError(error);
              return EMPTY;
            })
          );
      })
    );
  }
}
