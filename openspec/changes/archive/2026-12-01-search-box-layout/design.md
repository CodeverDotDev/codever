## Context

`SearchbarComponent` (`shared/search/`) renders one Bootstrap input group
with:

- a search button;
- a Personal/Public dropdown (labelled above 1400px, a bare caret below);
- the input with a `mat-autocomplete` of recent searches;
- clear;
- an "Add to search query → Tag(s)" dropdown;
- save.

It lives in an always-visible `<li>` in the navbar (`navbar-expand-lg`, so
the menu collapses below 992px), with `min-width: 320px` and `me-5`. On a
phone this does not fit next to the logo and the menu button.

`search-scope-tokens` adds `in:pinned`, `in:history`, and `in:read-later`,
plus `SearchNotificationService.prefillSearchBar(text)`. This change
assumes both are in place.

## Goals / Non-Goals

**Goals:**

- A navbar that fits on a 360px screen, with a comfortable full-width
  search on mobile.
- Domain and scope visible and changeable in one tap (chips) on every
  screen size.
- The text stays the single source of truth, so saved and recent searches
  and URLs keep working.

**Non-Goals:**

- Changing the search results page, the API, or search semantics.
- Reworking the dashboard "My searches" or tags pages, which reuse the
  `search-component` class.
- Adding new scopes beyond the three `in:` tokens.

## Decisions

### 1. One `SearchPanelComponent` for both layouts

Add `shared/search/search-panel/search-panel.component.{ts,html,scss}`,
containing the chip row and the recent-searches list. It replaces the
`mat-autocomplete` for recent searches.

*Why not keep `mat-autocomplete`:* its panel is hidden when there are no
options, so the chips would vanish for users without recent searches.
Clicking non-option content also blurs the input and closes the panel.

- **Desktop:** the panel is a CDK `Overlay` connected to the input group,
  opened on focus. It closes on Escape, on submit, on an outside click, or
  when focus leaves the search box and the panel.
- **Mobile:** the panel is the body of a fixed, full-width sheet below
  the navbar that also holds the input row.
- Chip and list buttons use `(mousedown)="$event.preventDefault()"` so the
  input keeps focus.
- Recent searches stay keyboard navigable (Arrow keys and Enter) via CDK
  `ActiveDescendantKeyManager`, keeping today's behavior.

### 2. Breakpoint and navbar

Use `BreakpointObserver` with `(max-width: 991.98px)`, matching Bootstrap
`lg` and the navbar collapse. This replaces the one-off `window.innerWidth`
read.

- **Mobile:** the navbar renders a search icon button (or, on `/search`, a
  compact read-only box showing the current `q`) between the logo and the
  menu button. The `min-width: 320px` and `me-5` rules apply only on
  desktop.
- **Ctrl/Cmd+K:** opens the mobile sheet on mobile and focuses the input
  on desktop.

### 3. Chip state is derived from the text

A pure helper `search-scope-chips.ts` exposes:

- `activeScopes(text): Scope[]`;
- `toggleScope(text, scope): string`, which appends ` in:<scope>` or
  removes that token and collapses spaces;
- `stripScopes(text): string`.

Chips render from `activeScopes(searchControl.value)` on every value
change, so typing and tapping always agree. Domain rules sit in the
component:

- turning a scope on selects Personal;
- selecting Public calls `stripScopes`;
- anonymous users get the existing login-required dialog.

### 4. Remove the two dropdowns

The Personal/Public dropdown becomes the first two chips. "Add to search
query → Tag(s)" becomes the "+ Tag" chip, which calls the existing
`addTagFilter()`. Save and clear stay as icon buttons in the input row.
The placeholder becomes "Search personal (Ctrl/Cmd+K)" or "Search public
(Ctrl/Cmd+K)". The `my-bookmarks-selection` tint stays.

### 5. Prefill opens the sheet on mobile

The searchbar's `prefillSearchBar` handler (from `search-scope-tokens`)
also opens the mobile sheet when the breakpoint matches. On desktop it
focuses the input, which opens the overlay panel.

### 6. Typed scope suggestions sit above recent searches

Chips help discovery; typing helps power users. When the word at the cursor
is `in` or starts with `in:`, the panel lists matching scopes (not already
in the text) above the recent searches. Enter or Tab inserts the first
match once `in:` is typed; a bare `in` only suggests, so Enter still
searches. Arrow keys and clicks work as for recent searches. Selecting a
scope switches to Personal, or asks anonymous users to log in.

## Risks / Trade-offs

- **Replacing `mat-autocomplete`** → keyboard behavior must be rebuilt.
  Mitigated by CDK `ActiveDescendantKeyManager` and Vitest coverage of
  Arrow, Enter, and Escape.
- **Mobile sheet and the on-screen keyboard** → a fixed sheet can be
  pushed by the viewport. Keep the sheet top-anchored under the navbar and
  let the recent list scroll inside it.
- **Hidden domain on desktop until focus** → mitigated by the placeholder
  text and the existing tint.
- **Cypress** → `searchbar.cy.ts` uses the removed
  `search-selection-dropdown-small` selector. Replace it with new
  `data-test` hooks: `search-open-mobile`, `search-chip-<name>`, and
  `search-panel`.
- **Auth and caching** → there are no new API calls. Recent and saved
  searches still come from `UserDataStore`. No localStorage changes.

## Migration Plan

UI-only, shipped after `search-scope-tokens`. No data migration. Rollback
is a code revert.
