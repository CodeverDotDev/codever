## Context

`NoteDetailsComponent` (`shared/note-details`) owns zoom
(`contentFontSize`, 50–200% in 10% steps, applied as a `font-size` % on
`.note-zoomable-content`) and fullscreen (native Fullscreen API on the card,
state synced in the `fullscreenchange` handler). The same component renders
notes in lists (`partOfList`) and on details pages.

The app shell (`app.component.html`) has a `#sidebar-wrapper` (16.5rem,
shown from 1200px) and a `.container` with a fixed max-width (920px from
1000px, 1080px from 1600px). `styles.scss` already has a
`#wrapper.toggled` rule that slides the sidebar out, but nothing sets the
class today. The note details wrapper already pushes the table of contents
into the right gutter with negative margins on wide screens.

## Goals / Non-Goals

**Goals:**
- One zoom-restore model shared by wide mode and fullscreen.
- Wide mode without overlaying or reflowing anything outside the main
  column besides the sidebar.

**Non-Goals:**
- Remembering wide mode or zoom across notes or visits.
- A keyboard shortcut for wide mode (can be added later).
- Changing zoom, line length or layout in normal mode.

## Decisions

### Toolbar

Move the fullscreen `<span>` from the title row into `.zoom-bar` as a
second `.zoom-group`, preceded by a divider element (`|`, styled
`text-body-secondary`, not a text character in the accessibility tree:
`aria-hidden="true"`). The wide button (`fa-arrows-alt-h` /
`fa-compress-alt`, available since Font Awesome is served from the bundle at 5.15.4) sits before fullscreen, rendered only when
`!partOfList`, and hidden below 1000px with a CSS media query so no
resize listener is needed. Use `<button type="button">` with
`aria-pressed` for both toggles, like the favourite star.

### Sidebar collapse through a shell-level class

Add a small root service `ReadingLayoutService` in `core/` with a
`wide` signal. `AppComponent` binds `[class.note-wide]` on `#wrapper` (or
`body`). Global styles for `.note-wide`:

- `#sidebar-wrapper { display: none }` (instant, no slide: the slide
  transition would make the width measurement below unreliable);
- `.container { max-width: min(1600px, 100vw - 4rem) }`.

The note component sets the signal on toggle and clears it in
`ngOnDestroy` and when the note id changes, which covers navigation and
the "not remembered" requirement.

Alternatives: overlaying the sidebar with `position: fixed` (rejected:
z-index fights, sidebar still reachable underneath); reusing
`#wrapper.toggled` (rejected: below 1200px its meaning is inverted,
showing the sidebar).

### Fit zoom from measured widths

```
fit(prev, oldWidth, newWidth, cap) =
  clamp(round10(prev * newWidth / oldWidth), prev, max(cap, prev))
```

`oldWidth` is the card's `clientWidth` read before the switch; `newWidth`
is read after layout (`requestAnimationFrame` after the class change for
wide mode; in the `fullscreenchange` handler for fullscreen). Measuring
the real card covers the table-of-contents and no-TOC layouts and all
breakpoints without duplicating CSS numbers in TypeScript. Caps: 150%
for wide, 200% (`ZOOM_MAX`) for fullscreen. If the user is already above
the cap, the zoom is kept (never lowered).

Alternative: a fixed 150% (rejected: too much on a 1366px laptop, where the
width grows ~1.35x, and wrong for users who already zoomed).

### Code gets half the boost

Fullscreen exists partly to show long code without horizontal scrolling.
Zooming code with the text would cancel that (about 135 columns at 180% on
a 1920px screen, the same as the normal page). Code at the old zoom would
look small next to the large text. So code gets half of the text's added
zoom, rounded down to 10%:

```
boost      = fittedTextZoom - textZoomBefore
codeBoost  = floor10(boost / 2)
codeOffset += boost - codeBoost        // code zoom = text zoom - offset
```

Keeping an offset (instead of a second absolute zoom) makes `+`/`-` move
both by the same step, and stacked modes add their offsets. Each mode
saves the offset with the zoom and restores both. The content element sets
`--code-scale` = code zoom / text zoom; markdown code blocks use
`calc(0.8125em * var(--code-scale))`, and notebook code cells scale as a
whole (source and outputs) so their inner `pre` is not scaled twice.
`data-content-font-size`, read by the single code-block fullscreen, carries
the code zoom.

Rejected: code at full text zoom (no extra columns) and code fixed at the
pre-mode zoom (too small next to 180-200% text).

### Zoom restore stack

```
            wide on: save Z              fullscreen on: save W
 [normal] --------------------> [wide] -----------------------> [fs]
          <--------------------        <-----------------------
            wide off: zoom = Z           fs end (toggle or Esc):
                                         zoom = W
```

Two nullable fields, `zoomBeforeWide` and `zoomBeforeFullscreen`. Entering
a mode saves the current zoom and applies the fit; leaving restores the
saved value and clears it. Fullscreen restore runs in
`fullscreenChangeHandler` when `isFullScreen` turns false, so Esc and the
toggle share one path. The wide toggle is disabled while
`isFullScreen`.

### Line cap from rem and the zoom

```scss
.note-reading-cap {
  .note-markdown,
  .notebook-markdown-cell {
    > :is(p, ul, ol, dl, h1, h2, h3, h4, h5, h6, blockquote) {
      max-width: calc(55rem * var(--note-zoom, 1));
      margin-inline: auto;
    }
  }
}
```

The content element sets `--note-zoom` (zoom / 100) next to its
`font-size`. 55rem at 100% is about 110 characters of body text, and the
width grows with the zoom, so the cap holds at any zoom and screen size.
A plain `110ch` was rejected: `ch` follows each element's own font size,
so headings would get a wider box than paragraphs and their left edges
would not line up. The markdown wrapper gets the class `note-markdown`;
notebook markdown cells already have `notebook-markdown-cell`. Code
blocks, tables, images and notebook outputs are not matched and keep the
full width.

Alternative: capping the whole content column (rejected: wide code blocks
and tables would lose the space the mode exists for).

## Risks / Trade-offs

- [Prose centred, code full width, looks uneven] → The text column is
  centred and code blocks extend equally on both sides, a common reading
  layout; adjust after a visual check if needed.
- [Measuring before fullscreen layout settles] → Read the width in the
  `fullscreenchange` handler and, if it equals the old width, once more in
  the next animation frame.
- [Shell class left on after an error or unexpected navigation] → Cleared
  in `ngOnDestroy` (leaving the page destroys the component) and on a note
  id change (the router reuses the component).
- [Table of contents pushed into the right gutter clipped in wide mode] →
  The gutter margins are switched off while wide; the TOC sits inside the
  wider container.
- [Lists: several notes, one fullscreen] → Fullscreen is per card, as
  today; the zoom fields are per component instance.

## Migration Plan

UI-only; ships with a normal deploy. Rollback is a revert.
