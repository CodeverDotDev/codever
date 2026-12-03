import {
  afterNextRender,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  OnDestroy,
  Output,
  ChangeDetectionStrategy,
} from '@angular/core';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
} from '@angular/cdk/drag-drop';
import { CopyableField } from '../../core/model/copyable-field';
import { Note } from '../../core/model/note';

@Component({
  selector: 'app-entry-copyable-info',
  templateUrl: './entry-copyable-info.component.html',
  imports: [CdkDropList, CdkDrag, CdkDragHandle],
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./entry-copyable-info.component.scss'],
})
export class EntryCopyableInfoComponent implements OnDestroy {
  @Input() fields: CopyableField[] = [];
  @Input() origin?: Note['origin'];
  /** File the note was uploaded from; shown instead of the origin file. */
  @Input() sourceFileName?: string | null;
  /**
   * Shows drag handles (also usable with Alt+ArrowUp/Down) on the additional
   * fields when there are at least two. The component never changes `fields`
   * itself: it emits the new order through `reordered`.
   */
  @Input() reorderable = false;
  @Output() reordered = new EventEmitter<CopyableField[]>();
  copiedField: CopyableField | null = null;
  copiedKey: string | null = null;
  feedback = '';
  private copyTimeout?: ReturnType<typeof setTimeout>;

  constructor(
    private cd: ChangeDetectorRef,
    private host?: ElementRef<HTMLElement>,
    private injector?: Injector
  ) {}

  get canReorder(): boolean {
    return this.reorderable && (this.fields?.length ?? 0) >= 2;
  }

  get sections(): {
    title: string;
    fields: CopyableField[];
    reorderable: boolean;
  }[] {
    const source: CopyableField[] = [];
    const file = (this.sourceFileName || this.origin?.file)
      ?.split(/[\\/]/)
      .pop();
    if (file) source.push({ label: 'File name', value: file });
    if (this.origin?.project)
      source.push({ label: 'Project', value: this.origin.project });
    return [
      { title: 'Source context', fields: source, reorderable: false },
      {
        title: 'Additional fields (copyable)',
        fields: this.fields || [],
        reorderable: this.canReorder,
      },
    ];
  }

  drop(event: CdkDragDrop<unknown>): void {
    this.emitMove(event.previousIndex, event.currentIndex);
  }

  /** Alt+ArrowUp/Down on a field's drag handle; keeps focus on that handle. */
  moveWithKeyboard(event: Event, index: number, direction: number): void {
    event.preventDefault();
    const target = index + direction;
    if (!this.emitMove(index, target)) return;
    afterNextRender(
      () =>
        this.host?.nativeElement
          .querySelector<HTMLElement>(`[data-handle-index="${target}"]`)
          ?.focus(),
      { injector: this.injector }
    );
  }

  private emitMove(from: number, to: number): boolean {
    const fields = this.fields || [];
    if (!this.canReorder || from === to || to < 0 || to >= fields.length) {
      return false;
    }
    const reordered = [...fields];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    this.reordered.emit(reordered);
    return true;
  }

  async copy(field: CopyableField, key = ''): Promise<void> {
    try {
      await navigator.clipboard.writeText(field.value);
      this.feedback = '';
      this.copiedField = field;
      this.copiedKey = key;
      clearTimeout(this.copyTimeout);
      this.copyTimeout = setTimeout(() => {
        this.copiedField = null;
        this.copiedKey = null;
        this.cd.markForCheck();
      }, 2000);
    } catch {
      clearTimeout(this.copyTimeout);
      this.copiedField = null;
      this.copiedKey = null;
      this.feedback = 'Copy failed. Select the value and copy it manually.';
    }
    this.cd.markForCheck();
  }

  isCopied(key: string): boolean {
    return this.copiedKey === key;
  }

  isHttpUrl(value: string): boolean {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.copyTimeout);
  }
}
