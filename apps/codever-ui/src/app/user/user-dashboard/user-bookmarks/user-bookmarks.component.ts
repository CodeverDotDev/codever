import {
  Component,
  Input,
  OnChanges,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Observable } from 'rxjs';
import { Bookmark } from '../../../core/model/bookmark';
import { UserData } from '../../../core/model/user-data';
import { PersonalBookmarksService } from '../../../core/personal-bookmarks.service';
import { UserDataHistoryStore } from '../../../core/user/userdata.history.store';
import { DataPortabilityService } from '../../../core/user/data-portability.service';
import { PaginationNotificationService } from '../../../core/pagination-notification.service';
import { environment } from '../../../../environments/environment';
import { NgClass, AsyncPipe } from '@angular/common';
import { AsyncBookmarkListComponent } from '../../../shared/async-bookmark-list/async-bookmark-list.component';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-my-bookmarks',
  templateUrl: './user-bookmarks.component.html',
  styleUrls: ['./user-bookmarks.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NgClass, AsyncBookmarkListComponent, RouterLink, AsyncPipe],
})
export class UserBookmarksComponent implements OnChanges {
  userBookmarks$: Observable<Bookmark[]>;
  orderBy = 'LAST_CREATED';
  callerPaginationMyBookmarks = 'my-bookmarks';
  currentPage = 1;
  private initialized = false;

  @Input()
  userData$: Observable<UserData>;

  @Input()
  userId: string;

  constructor(
    private personalBookmarksService: PersonalBookmarksService,
    private userDataHistoryStore: UserDataHistoryStore,
    private dataPortabilityService: DataPortabilityService,
    private paginationNotificationService: PaginationNotificationService
  ) {}

  ngOnChanges() {
    if (this.userId && !this.initialized) {
      this.initialized = true;
      this.loadBookmarks(1);

      this.paginationNotificationService.pageNavigationClicked$.subscribe(
        (paginationAction) => {
          if (paginationAction.caller === this.callerPaginationMyBookmarks) {
            this.loadBookmarks(paginationAction.page);
          }
        }
      );
    }
  }

  private loadBookmarks(page: number) {
    this.currentPage = page;
    this.userBookmarks$ =
      this.personalBookmarksService.getPersonalBookmarkOrderedBy(
        this.userId,
        this.orderBy,
        page,
        environment.PAGINATION_PAGE_SIZE
      );
  }

  getLastCreatedBookmarks() {
    this.orderBy = 'LAST_CREATED';
    this.loadBookmarks(1);
  }

  getMostLikedBookmarks() {
    this.orderBy = 'MOST_LIKES';
    this.loadBookmarks(1);
  }

  getMostUsedBookmarks() {
    this.orderBy = 'MOST_USED';
    this.loadBookmarks(1);
  }

  exportMyBookmarks() {
    this.dataPortabilityService.openBookmarksExport(this.userId);
  }

  public importBookmarks() {
    this.dataPortabilityService.openBookmarksImport(this.userId);
  }
}
