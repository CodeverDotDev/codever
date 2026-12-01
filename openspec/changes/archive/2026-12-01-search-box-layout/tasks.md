## 1. Chip logic

- [x] 1.1 Create `shared/search/search-scope-chips.ts` with
  `activeScopes`, `toggleScope`, and `stripScopes`. Verify with
  `search-scope-chips.spec.ts` (Vitest): toggling on and off, duplicate
  tokens, extra spaces, tokens next to tags, and stripping all scopes.

## 2. Search panel

- [x] 2.1 Create `SearchPanelComponent` with the chip row (Personal,
  Public, Pinned, History, Read later, + Tag) and the recent-searches list
  with keyboard navigation. Chips and rows must not take focus from the
  input. Verify with `search-panel.component.spec.ts`: chip states follow
  the text, chip clicks emit events, and Arrow/Enter/Escape work on the
  list.
- [x] 2.2 Wire chip events in `SearchbarComponent`: scope on selects
  Personal, Public strips scopes, + Tag calls `addTagFilter()`, anonymous
  users get the login-required dialog, and no chip runs a search. Verify
  with `searchbar.component.spec.ts` cases for each rule.

## 3. Desktop layout

- [x] 3.1 Replace the domain dropdown, the "add to search query" dropdown,
  and `mat-autocomplete` with the input row (search, input, clear, save)
  and a CDK overlay panel opened on focus. Update the placeholder to show
  the domain. Verify with Vitest that the panel opens on focus even
  without recent searches, stays open on chip clicks, and closes on
  Escape or submit.

## 4. Mobile layout

- [x] 4.1 Use `BreakpointObserver` (`max-width: 991.98px`) in the
  searchbar and navigation. Below it, render the search icon, or on
  `/search` a compact query box, and a full-width sheet with close, input,
  clear, save, and the panel. Limit `min-width` and `me-5` to desktop.
  Verify with Vitest that the icon and sheet render at mobile width and
  submit closes the sheet.
- [x] 4.2 Make Ctrl/Cmd+K and `prefillSearchBar` open the sheet on mobile
  and focus the input on desktop. Verify with Vitest for both
  breakpoints.

## 5. E2E and verification

- [x] 5.1 Add `data-test` hooks (`search-open-mobile`,
  `search-chip-<name>`, `search-panel`) and update
  `cypress/e2e/public/searchbar.cy.ts` for desktop and a 375px viewport.
  Verify with `npm run cy:run` against the dev stack.
- [x] 5.2 Run `npm test`, `npm run lint`, and `npm run build` in
  `apps/codever-ui`. All must pass.
- [ ] 5.3 Manually check on 360px, 768px, and desktop widths: the navbar
  fits on one line, chips and text stay in sync, tab page "Search …"
  buttons open the sheet on mobile, and saved searches still run.
