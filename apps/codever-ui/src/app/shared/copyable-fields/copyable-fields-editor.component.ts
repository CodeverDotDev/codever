import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  OnChanges,
  SimpleChanges,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
} from '@angular/cdk/drag-drop';
import { AbstractControl, ReactiveFormsModule } from '@angular/forms';
import { MatTooltip } from '@angular/material/tooltip';
import {
  copyableFieldGroup,
  copyableFieldsForm,
  MAX_COPYABLE_FIELDS,
  MAX_LABEL_LENGTH,
  MAX_VALUE_LENGTH,
} from './copyable-fields.form';

@Component({
  selector: 'app-copyable-fields-editor',
  imports: [
    ReactiveFormsModule,
    MatTooltip,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
  ],
  templateUrl: './copyable-fields-editor.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./copyable-fields-editor.component.scss'],
})
export class CopyableFieldsEditorComponent implements OnChanges {
  @Input({ required: true }) fields: ReturnType<typeof copyableFieldsForm>;
  readonly maxFields = MAX_COPYABLE_FIELDS;
  readonly labelLimit = MAX_LABEL_LENGTH;
  readonly valueLimit = MAX_VALUE_LENGTH;
  readonly description =
    'Add optional label/value pairs you want to copy quickly, such as commands, ' +
    'URLs or config values (⚠️ no sensitive data such as passwords or API keys).';
  isExpanded = false;
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  ngOnChanges(_changes: SimpleChanges): void {
    if (this.fields?.length) this.isExpanded = true;
  }

  toggle(): void {
    this.isExpanded = !this.isExpanded;
  }

  fieldError(
    control: AbstractControl,
    fieldName: string,
    limit: number
  ): string {
    const value = control.value as string;
    if (!value?.trim()) return `${fieldName} is required.`;
    if (/[\r\n\u2028\u2029]/.test(value))
      return `${fieldName} must use a single line.`;
    if (value.trim().length > limit)
      return `${fieldName} must be at most ${limit} characters.`;
    return `${fieldName} is invalid.`;
  }

  add(): void {
    if (this.fields.length < this.maxFields) {
      this.fields.push(copyableFieldGroup());
      this.fields.markAsDirty();
    }
  }

  remove(index: number): void {
    this.fields.removeAt(index);
    this.fields.markAsDirty();
  }

  /**
   * A drag takes the row out of the page and puts it back, so the handle
   * loses focus to the page body. Focus returns to the moved row's handle so
   * form shortcuts such as Ctrl/Cmd+Enter keep working after a drop.
   */
  drop(event: CdkDragDrop<unknown>): void {
    this.moveTo(event.previousIndex, event.currentIndex);
    this.focusHandle(event.currentIndex);
  }

  /** Alt+ArrowUp/Down on a row's drag handle; keeps focus on that handle. */
  moveWithKeyboard(event: Event, index: number, direction: number): void {
    event.preventDefault();
    const target = index + direction;
    if (!this.moveTo(index, target)) return;
    this.focusHandle(target);
  }

  private focusHandle(index: number): void {
    this.changeDetectorRef.detectChanges();
    this.host.nativeElement
      .querySelector<HTMLElement>(`[data-handle-index="${index}"]`)
      ?.focus();
  }

  moveTo(from: number, to: number): boolean {
    if (from === to || to < 0 || to >= this.fields.length) return false;
    const row = this.fields.at(from);
    this.fields.removeAt(from);
    this.fields.insert(to, row);
    this.fields.markAsDirty();
    return true;
  }
}
