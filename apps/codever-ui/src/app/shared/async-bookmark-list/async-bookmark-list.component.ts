import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  Input,
  signal,
} from '@angular/core';
import { Observable } from 'rxjs';
import { Bookmark } from '../../core/model/bookmark';
import { ActivatedRoute } from '@angular/router';
import { UserData } from '../../core/model/user-data';
import { MatDialog } from '@angular/material/dialog';
import { UserDataWatchedTagsStore } from '../../core/user/userdata.watched-tags.store';
import { TagFollowingBaseComponent } from '../tag-following-base-component/tag-following-base.component';
import { FormsModule } from '@angular/forms';
import { BookmarkListElementComponent } from '../bookmark-list-element/bookmark-list-element.component';
import { PageNavigationBarComponent } from '../page-navigation-bar/page-navigation-bar.component';
import { AsyncPipe } from '@angular/common';
import { ResourceFilterPipe } from '../pipe/resource-filter.pipe';
import { ModerationBadgesPipe } from '../pipe/moderation-badges.pipe';

@Component({
  selector: 'app-async-bookmark-list',
  templateUrl: './async-bookmark-list.component.html',
  styleUrls: ['./async-bookmark-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    BookmarkListElementComponent,
    PageNavigationBarComponent,
    AsyncPipe,
    ModerationBadgesPipe,
  ],
})
export class AsyncBookmarkListComponent extends TagFollowingBaseComponent {
  declare verifyForWatchedTag: Observable<string>; // used to avoid looking in watchedTags for other tags in the html template

  @Input()
  bookmarks$: Observable<Bookmark[]>;

  @Input()
  personalList = false;

  @Input()
  queryText: string; // used for highlighting search terms in the bookmarks list

  @Input()
  userData$: Observable<UserData>;

  @Input()
  callerPagination: string;

  @Input()
  showPagination = true;

  @Input()
  isSearchResultsPage = false;

  readonly route: ActivatedRoute;

  @Input()
  currentPage = 1;

  Arr = Array; // Array type captured in a variable

  @Input()
  showFilterBox = true;
  filterText = '';
  private readonly hiddenBookmarkIds = signal(new Set<string>());
  private readonly resourceFilter = new ResourceFilterPipe();

  constructor(
    private injector: Injector,
    public userDataWatchedTagsStore: UserDataWatchedTagsStore,
    public loginDialog: MatDialog
  ) {
    super(loginDialog, userDataWatchedTagsStore);
    this.route = <ActivatedRoute>this.injector.get(ActivatedRoute);
  }

  hideBookmark(id: string): void {
    if (id) {
      this.hiddenBookmarkIds.update((ids) => new Set(ids).add(id));
    }
  }

  visibleBookmarks(bookmarks: Bookmark[]): Bookmark[] {
    const hidden = this.hiddenBookmarkIds();
    return this.resourceFilter
      .transform(bookmarks || [], this.filterText)
      .filter((bookmark) => !hidden.has(bookmark._id));
  }
}
