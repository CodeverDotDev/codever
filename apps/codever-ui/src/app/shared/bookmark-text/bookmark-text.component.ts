import {
  AfterViewChecked,
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  ViewChild,
  ChangeDetectionStrategy,
  EventEmitter,
  Output,
} from '@angular/core';
import { Bookmark } from '../../core/model/bookmark';
import { CopyableField } from '../../core/model/copyable-field';
import { AddToHistoryService } from '../../core/user/add-to-history.service';
import { OpenInNewTabDirective } from '../directive/open-in-new-tab.directive';
import { NgClass } from '@angular/common';
import { HighLightHtmlPipe } from '../pipe/highlight.no-html-tags.pipe';
import { EntryCopyableInfoComponent } from '../copyable-fields/entry-copyable-info.component';

@Component({
  selector: 'app-bookmark-text',
  templateUrl: './bookmark-text.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    OpenInNewTabDirective,
    NgClass,
    HighLightHtmlPipe,
    EntryCopyableInfoComponent,
  ],
})
export class BookmarkTextComponent implements AfterViewInit, AfterViewChecked {
  @Input()
  bookmark: Bookmark;

  @Input()
  userIsLoggedIn = false;

  // When true (owner on the bookmark's details page), the copyable fields can
  // be reordered; the new order is reported through `copyableFieldsReordered`.
  @Input()
  reorderableFields = false;

  @Output()
  copyableFieldsReordered = new EventEmitter<CopyableField[]>();

  @Input()
  queryText: string;

  show = false; // add one more property

  @Input()
  public showMoreText = false;

  @ViewChild('bookmarkTextContent', { static: false })
  elementView: ElementRef;
  public viewHeight: number;

  constructor(
    private addToHistoryService: AddToHistoryService,
    private changeDetectorRef: ChangeDetectorRef
  ) {}

  ngAfterViewInit(): void {
    this.viewHeight = this.elementView.nativeElement.scrollHeight;
  }

  ngAfterViewChecked(): void {
    const show = this.viewHeight > 120;
    if (show !== this.show) {
      // check if it change, tell CD update view
      this.show = show;
      this.changeDetectorRef.detectChanges();
    }
  }

  addToHistoryWhenClickOnLink(event: Event) {
    this.addToHistoryService.onClickInDescription(
      this.userIsLoggedIn,
      event,
      this.bookmark
    );
  }

  addToHistoryWhenMiddleClickOnLink(event: MouseEvent) {
    this.addToHistoryService.onMiddleClickInDescription(
      this.userIsLoggedIn,
      event,
      this.bookmark
    );
  }
}
