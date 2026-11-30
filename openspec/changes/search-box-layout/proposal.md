## Why

The header search packs six controls around one input: search button,
domain dropdown, input, clear, an "add to search query" dropdown, and save.
It also has a minimum width of 320px plus a margin, and sits next to the
logo and the menu button. On a phone (about 360-390px wide) it is cramped
or wraps. The Personal/Public dropdown hides the domain on most screens.
With the `in:` scope tokens from `search-scope-tokens`, there are now five
scopes to pick from, which a dropdown handles poorly. A single row of scope
chips makes the domain and scope visible and tappable, on mobile and
desktop alike.

## What Changes

- **Mobile (below 992px):** the navbar shows a search icon instead of the
  full search box. Tapping it, or pressing Ctrl/Cmd+K, opens a full-width
  search panel below the navbar with:
  - a close button, the input, clear, and save;
  - a scrollable chip row;
  - recent searches.

  On the search results page, a compact box with the current query
  replaces the icon and opens the panel.
- **Desktop:** the input row becomes search, input, clear, and save. The
  domain dropdown and the "add to search query" dropdown are removed.
  Focusing the input opens a panel under it with the chip row above the
  recent searches.
- **Chip row:** Personal · Public | Pinned · History · Read later | + Tag.
  - Personal and Public pick the domain.
  - The scope chips add or remove the matching `in:` token in the text and
    select Personal. Typing or deleting a token updates the chips.
  - Choosing Public removes scope tokens from the text.
  - "+ Tag" opens the existing tag filter dialog.
- **Domain indicator:** the placeholder shows the domain ("Search personal"
  or "Search public") alongside the existing personal background tint.
- **Anonymous users:** Personal and the scope chips show the
  login-required dialog.
- The tab page "Search …" buttons from `search-scope-tokens` open the
  mobile panel when on a phone-sized screen.

## Capabilities

### New Capabilities

- `search-box-layout`: header search layout on mobile and desktop, the
  search panel, and the scope chip row kept in sync with the search text.

### Modified Capabilities

None. `search-scope-tokens` is a capability in a pending change. This
change builds on it and must be applied after it.

## Impact

- UI only: `shared/search/searchbar.component.*`,
  `shared/navigation/navigation.component.*`, a new search panel component
  under `shared/search/`, and `SearchNotificationService`.
- Cypress `cypress/e2e/public/searchbar.cy.ts` uses the removed
  `search-selection-dropdown-small` selector and must be updated.
- No API changes. Saved and recent searches are unchanged because chips
  only edit the text.
- Depends on `search-scope-tokens` being applied first.
