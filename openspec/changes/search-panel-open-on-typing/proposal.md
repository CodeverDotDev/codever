## Why

On desktop, the header search gets focus automatically when a page loads,
and its panel rightly stays closed. But typing into that box does not open
the panel unless the text has `in:` scope suggestions, so the user sees no
recent searches or chips while typing. The same happens after Escape closes
the panel: the cursor stays in the box, yet further typing keeps it closed.

## What Changes

- On desktop, changing the search text while the input has focus opens the
  panel (chip row plus recent searches filtered by the text), whether the
  focus came from the automatic focus on page load or the panel was closed
  with Escape.
- The automatic focus on page load stays silent: it does not open the panel.
  The spec now states this explicitly; the code already behaves this way.
- Keys that do not change the text (modifiers, shortcuts such as
  Ctrl/Cmd+Shift+P) do not open the panel. A click, ArrowUp/ArrowDown and
  Ctrl/Cmd+K keep opening it as today.
- The mobile full-width panel is unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `search-box-layout`: "Desktop search shows chips on focus" now separates
  the automatic page-load focus (panel stays closed) from user intent
  (click, arrow keys, Ctrl/Cmd+K or text changes open it), and reopens the
  panel on typing after Escape.

## Impact

- Apps: `codever-ui` only (header search component and its tests).
  `codever-api` is not touched.
- Routes: no public or personal (authenticated) API routes change. The
  panel shows the same recent searches as before, for signed-in and
  anonymous users.
- APIs, Mongoose models: none.
- Dependencies: none.
- Tests: Vitest specs for the search bar; the Cypress header search spec
  gains a load-then-type case.
