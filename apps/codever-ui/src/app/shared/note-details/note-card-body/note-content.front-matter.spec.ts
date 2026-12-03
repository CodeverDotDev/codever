import { provideZoneChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { Note } from '../../../core/model/note';
import { PersonalNotesService } from '../../../core/personal-notes.service';
import { Markdown2HtmlPipe } from '../../pipe/markdown2html.pipe';
import {
  changeRenderedBody,
  flipTaskMarker,
  NoteContentComponent,
} from './note-content.component';

describe('NoteContentComponent front matter', () => {
  const render = (content: string, extra: Partial<Note> = {}) => {
    const updateNote = vi.fn().mockReturnValue(of({}));
    TestBed.configureTestingModule({
      imports: [NoteContentComponent],
      providers: [
        provideZoneChangeDetection(),
        { provide: PersonalNotesService, useValue: { updateNote } },
      ],
    });
    const fixture = TestBed.createComponent(NoteContentComponent);
    const note: Note = {
      _id: 'n1',
      type: 'note',
      title: 'Note',
      content,
      tags: [],
      contentType: 'markdown',
      ...extra,
    };
    fixture.componentRef.setInput('note', note);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, note, updateNote };
  };

  it('hides a valid front matter block', () => {
    const { element } = render('---\ntitle: Hidden\ntags: [a]\n---\n# Visible');

    expect(element.textContent).not.toContain('title: Hidden');
    expect(element.querySelector('h1')?.textContent).toContain('Visible');
  });

  it('renders notes without front matter as before', () => {
    const { element } = render('# Title\n\nText\n\n---\n\nMore');

    expect(element.querySelector('h1')?.textContent).toContain('Title');
    expect(element.querySelector('hr')).not.toBeNull();
    expect(element.textContent).toContain('More');
  });

  it('renders a malformed block as ordinary Markdown', () => {
    const { element } = render('---\ntitle: [unclosed\n---\nBody');

    expect(element.textContent).toContain('title: [unclosed');
    expect(element.textContent).toContain('Body');
  });

  it('toggles the clicked task without counting markers in the front matter', () => {
    const content = '---\nchecks:\n  - [x]\n---\n- [ ] first\n- [ ] second';
    const { fixture, element, note, updateNote } = render(content);
    fixture.componentRef.setInput('editable', true);
    fixture.detectChanges();

    const boxes = element.querySelectorAll<HTMLInputElement>(
      'input.note-task-checkbox'
    );
    expect(boxes).toHaveLength(2);
    boxes[1].click();

    expect(note.content).toBe(
      '---\nchecks:\n  - [x]\n---\n- [ ] first\n- [x] second'
    );
    expect(updateNote).toHaveBeenCalledOnce();
  });

  it('leaves front matter to md2html for Markdown outside notes', () => {
    // The assistant renders messages with md2html directly; only notes hide
    // their front matter.
    const pipe = new Markdown2HtmlPipe(TestBed.inject(DomSanitizer));
    const html = (
      pipe.transform('---\ntitle: Kept\n---\n# Heading') as {
        changingThisBreaksApplicationSecurity: string;
      }
    ).changingThisBreaksApplicationSecurity;

    expect(html).toContain('title: Kept');
    expect(html).toContain('Heading');
  });

  it('changes the whole content when there is no front matter', () => {
    expect(
      changeRenderedBody('- [ ] a', (body) => flipTaskMarker(body, 0))
    ).toBe('- [x] a');
  });
});
