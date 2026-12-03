import { Pipe, PipeTransform } from '@angular/core';

import { stripFrontMatter } from '../markdown-import/markdown-import';

/**
 * Removes a valid leading YAML front matter block before a note is rendered.
 * Only for note content: other Markdown (e.g. assistant messages) is rendered
 * as is.
 */
@Pipe({ name: 'stripFrontMatter' })
export class StripFrontMatterPipe implements PipeTransform {
  transform(content: string | null | undefined): string {
    return stripFrontMatter(content ?? '');
  }
}
