# Design

## Context

The desktop header search lives in `shared/search/searchbar.component`.
Escape in the input is handled in `onSearchBoxKeydown`. Today it only closes
the panel (or the mobile sheet) and does not mark the event as handled.

Two existing behaviours interact with clearing the text:

- `searchControl.valueChanges` opens the panel whenever the text changes
  while the input has focus (see the spec "Typing after page load opens the
  panel"). A programmatic clear would trigger this and open the panel again,
  so the next Escape would close the panel instead of removing focus.
- The bookmark and note edit forms listen for `window:keydown.escape` and
  leave the form like Cancel unless `shouldLeaveFormOnEscape` sees
  `event.defaultPrevented`. Because the search does not call
  `preventDefault()`, Escape in the header search on an edit page also leaves
  the form today.

There are no API, auth or localStorage cache implications.

## Goals / Non-Goals

**Goals:**

- Desktop Escape behaves as in the spec delta: close the panel, then clear
  the text, then remove focus.
- Escape used by the search never reaches page-level Escape handlers.

**Non-Goals:**

- Mobile sheet behaviour (phones have no Escape key, and it is unchanged).
- Changing the clear button or the recent searches list.

## Decisions

### Branch on panel state, then on text, in the existing keydown handler

The `Escape` case in `onSearchBoxKeydown` picks the first matching step:
`panelOpen` → `closePanel()`; non-empty text → clear; otherwise
`blur()`. The mobile branch stays as is.

*Alternative*: a separate `(keydown.escape)` binding. Rejected because all
key handling for the input already lives in one switch.

### Clear without opening the panel

Clear the text with `searchControl.setValue('', { emitEvent: false })` and
then run the side effects that `valueChanges` would run (update
`searchBoxText`, recent searches, scope suggestions, reset the active
option), skipping only `openPanel()`.

*Alternative*: a `suppressValueChangeOpen` flag around a normal `setValue`.
It works, but it adds a second suppression flag next to `suppressFocusOpen`
and depends on `valueChanges` firing synchronously. Pulling the shared side
effects into one helper (used by both the subscription and the Escape
clear) avoids the flag and keeps the two paths in sync.

The `searchTextCleared` output is not emitted today by the clear button, so
the Escape clear does not emit it either.

### Mark every desktop Escape as handled

Call `event.preventDefault()` and `event.stopPropagation()` for all three
desktop steps. `preventDefault()` is what `shouldLeaveFormOnEscape` checks,
so edit forms stay open. `stopPropagation()` keeps other window listeners
that do not check `defaultPrevented` from reacting. Blurring an empty box
counts as handled too, so one Escape never does two things at once.

On a `type="text"` input, `preventDefault()` on Escape has no native effect
to suppress.

## Risks / Trade-offs

- [A user expects Escape on an edit page to cancel while the search has
  focus] → Focus is visibly in the search. A third Escape removes focus, and
  the next Escape reaches the edit form as before.
- [The `valueChanges` side effects and the Escape clear drift apart] → Both
  use the same helper, and a Vitest case checks that recent searches and
  scope suggestions reset after an Escape clear.
- [The overlay `(detach)` closes the panel on its own] → This only changes
  `panelOpen`. The next Escape still sees the panel as closed and clears the
  text, as the spec requires.
