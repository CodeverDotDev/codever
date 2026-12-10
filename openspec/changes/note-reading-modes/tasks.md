## 1. Toolbar

- [x] 1.1 Move the fullscreen toggle from the title row into `.zoom-bar` as
      a second group after an `aria-hidden` divider; make both toggles
      `<button type="button">` with `aria-pressed` and titles
- [x] 1.2 Add the wide toggle before fullscreen, only when `!partOfList`,
      hidden below 1000px, disabled while fullscreen is on
- [x] 1.3 Update `note-details.component.spec.ts` for the new toolbar
      (groups, divider, no fullscreen in the title row, no wide toggle in
      lists)

## 2. Zoom fit and restore

- [x] 2.1 Add a pure `fitZoom(prev, oldWidth, newWidth, cap)` helper
      (round to 10%, never below `prev`, capped) with unit tests,
      including the spec examples (1.48x -> 150, 120% at 1.5x -> 150,
      1.8x -> 180, 3.5x -> 200, already above cap -> unchanged)
- [x] 2.2 Add `zoomBeforeWide` / `zoomBeforeFullscreen`; save on enter,
      restore and clear on exit
- [x] 2.3 Apply the fit for fullscreen in `fullscreenChangeHandler` after
      the width settles; restore there when fullscreen ends (toggle and
      Esc share the path)
- [x] 2.4 Tests: toggle wide off after zooming restores the exact zoom;
      Esc restores the fullscreen zoom; wide -> fullscreen -> exit returns
      to wide at its zoom, then wide off returns to the original

## 3. Wide mode layout

- [x] 3.1 Add `ReadingLayoutService` (root, `wide` signal) in `core/`
- [x] 3.2 Bind a `note-wide` class in `AppComponent`; add global styles
      hiding `#sidebar-wrapper` and widening `.container` to
      `min(1600px, 100vw - 4rem)`
- [x] 3.3 Toggle the signal from the note component; measure the card
      before and after the next animation frame and apply `fitZoom` with
      cap 150
- [x] 3.4 Turn wide mode off on `ngOnDestroy`, on note id change and on
      navigation away from a note details page
- [x] 3.5 Tests: service state on toggle, destroy and note change; app
      shell class binding

## 4. Line cap

- [x] 4.1 Add the ~110-character cap (55rem x zoom) for prose elements in wide mode and fullscreen
      (markdown content and notebook markdown cells), centred; leave code
      blocks, tables, images and notebook outputs uncapped
- [x] 4.2 Confirm normal mode renders unchanged

## 4b. Code zoom

- [x] 4b.1 Keep a code zoom offset: half of each mode's boost (rounded
      down to 10%) goes to code; save and restore it with the zoom; tests
      for wide, fullscreen, stacked modes and zooming inside a mode
- [x] 4b.2 Scale markdown code blocks and notebook code cells with
      `--code-scale`; pass the code zoom to the single code-block
      fullscreen through `data-content-font-size`

## 5. Verification

- [x] 5.1 `npm test` and `npm run lint` in `apps/codever-ui`
- [ ] 5.2 Manual check on 1366px, 1920px and a large screen: details page
      with and without a table of contents, a notebook note, a note in a
      list, a shared-link note; wide on/off, fullscreen on/off with Esc,
      wide -> fullscreen -> back, navigating to another note while wide
