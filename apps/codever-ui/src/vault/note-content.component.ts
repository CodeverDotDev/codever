import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  input,
} from '@angular/core';
import type { NoteBody } from '../../../codever-desktop/src/core/note';
import { EntryCopyableInfoComponent } from '../app/shared/copyable-fields/entry-copyable-info.component';
import { CopyCodeButtonDirective } from '../app/shared/directive/copy-code-button.directive';
import { NotebookRendererComponent } from '../app/shared/notebook-renderer/notebook-renderer.component';
import { Markdown2HtmlPipe } from '../app/shared/pipe/markdown2html.pipe';
import { StripFrontMatterPipe } from '../app/shared/pipe/strip-front-matter.pipe';
import { showRemoteContentAsLinks } from './remote-content';

// Here and not in main.ts, so that no note can be shown without it.
showRemoteContentAsLinks();

/**
 * Shows the content of a note with the rendering code of the web app. The web
 * app's own NoteContentComponent cannot be used, since it calls the API.
 *
 * Links need no code here: the main process stops every navigation and opens
 * web addresses in the default browser (window.ts in apps/codever-desktop).
 */
@Component({
  selector: 'app-vault-note-content',
  imports: [
    CopyCodeButtonDirective,
    EntryCopyableInfoComponent,
    Markdown2HtmlPipe,
    NotebookRendererComponent,
    StripFrontMatterPipe,
  ],
  template: `
    <div class="vault-note">
      @if (note().contentType === 'notebook') {
        <app-notebook-renderer [ipynbJson]="note().notebookContent" />
      } @else {
        <div
          appCopyCodeButton
          [innerHTML]="note().content | stripFrontMatter | md2html"
        ></div>
      }
      <app-entry-copyable-info
        [fields]="note().copyableFields"
        [sourceFileName]="note().sourceFileName"
      />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteContentComponent {
  readonly note = input.required<NoteBody>();

  /** A checked box would look saved, but only the editor changes a note. */
  @HostListener('click', ['$event'])
  keepCheckbox(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target.matches('input[type="checkbox"]')) {
      event.preventDefault();
    }
  }
}
