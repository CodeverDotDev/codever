import {
  Component,
  Input,
  OnChanges,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Observable } from 'rxjs';
import { Note } from '../../../core/model/note';
import { PersonalNotesService } from '../../../core/personal-notes.service';
import { DataPortabilityService } from '../../../core/user/data-portability.service';
import { PaginationNotificationService } from '../../../core/pagination-notification.service';
import { environment } from '../../../../environments/environment';
import { AsyncNoteListComponent } from '../../../shared/async-note-list/async-note-list.component';
import { RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-my-notes',
  templateUrl: './my-notes.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [AsyncNoteListComponent, RouterLink, AsyncPipe],
})
export class MyNotesComponent implements OnChanges {
  myNotes$: Observable<Note[]>;

  @Input()
  userId: string;

  callerPaginationMyNotes = 'my-notes';
  currentPage = 1;
  private initialized = false;

  constructor(
    private personalNotesService: PersonalNotesService,
    private dataPortabilityService: DataPortabilityService,
    private paginationNotificationService: PaginationNotificationService
  ) {}

  ngOnChanges() {
    if (this.userId && !this.initialized) {
      this.initialized = true;
      this.myNotes$ = this.personalNotesService.getLatestNotes(
        this.userId,
        1,
        environment.PAGINATION_PAGE_SIZE
      );

      this.paginationNotificationService.pageNavigationClicked$.subscribe(
        (paginationAction) => {
          if (paginationAction.caller === this.callerPaginationMyNotes) {
            this.currentPage = paginationAction.page;
            this.myNotes$ = this.personalNotesService.getLatestNotes(
              this.userId,
              paginationAction.page,
              environment.PAGINATION_PAGE_SIZE
            );
          }
        }
      );
    }
  }

  exportMyNotes() {
    this.dataPortabilityService.openNotesExport(this.userId);
  }
}
