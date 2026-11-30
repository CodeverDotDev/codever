## 1. API: token parsing

- [x] 1.1 Add `scope: 'in:'` to `SpecialSearchTerm` and parse `in:` tokens
  in `extractFulltextAndSpecialSearchTerms` into deduplicated, ordered
  `specialSearchTerms.scopes`, throwing `ValidationError` for unknown
  values. Verify with `search.utils.test.js` cases: single and multiple
  tokens, duplicates, unknown value, and tokens never reaching `$text`.
- [x] 1.2 Make `setSpecialSearchTermsFilter` ignore `scopes` for public
  search. Verify with a `search.utils.test.js` case where
  `react in:pinned` gives the same public filter as `react`.

## 2. API: scoped personal search

- [x] 2.1 Create `common/searching/search-scope.helper.js` with
  `getScopedIds(userId, scopes)`. It returns ordered, deduplicated ids
  (pinned bookmark/note only, intersection in the first token's order).
  Verify with a new `search-scope.helper.test.js` covering each list,
  intersection and its order, an empty intersection, pinned
  collections skipped, and a missing user.
- [x] 2.2 Apply `_id: { $in }` in `findPersonalBookmarks` and
  `findPersonalNotes` when scopes are present, returning `[]` for an empty
  scope list. Verify with `bookmarks-search.service.test.js` and
  `notes-search.service.test.js` cases.
- [x] 2.3 Add the list-order path for token-only queries in
  `personal-search.service.js` (ids only, order by list, slice, then load
  full docs). Verify with a new `personal-search.service.test.js`: history
  visit order, pinned order with a tag, page 2 slicing, and the ranked
  path unchanged when words are present.
- [x] 2.4 Add integration tests for `GET /:userId/search-results`:
  `react in:pinned`, `in:history` order, `in:read-later` bookmarks only,
  `in:favorites` -> 400, another `:userId` -> 401. Verify with
  `npx jest --config jest.config.integration.js
  --testPathPattern="search-scope"`.
- [x] 2.5 Document the `in:` tokens, list-order behavior, and `400`
  response for the personal search operation in
  `docs/openapi/openapi.yaml`. Verify the spec renders at `/api/docs`.

## 3. UI: header search

- [x] 3.1 On submit in `SearchbarComponent`, detect scope tokens: switch
  to `ALL_MINE` for signed-in users, and show the login-required dialog
  without searching for anonymous users. Verify with a new
  `searchbar.component.spec.ts` (Vitest) covering both cases.
- [x] 3.2 Show `in:pinned`, `in:history`, and `in:read-later` suggestions
  in the autocomplete panel when the current word starts with `in`.
  Choosing one replaces the word without running the search. Verify with
  Vitest cases in `searchbar.component.spec.ts`.
- [x] 3.3 Add `prefillSearchBar(text)` to `SearchNotificationService` and
  handle it in the searchbar (set text, select Personal, focus, cursor at
  end). Verify with Vitest that the text, domain, and focus are set and no
  navigation happens.

## 4. UI: tab page buttons

- [x] 4.1 Add a `scope` field to `HomeTabPageBase`, and a "Search
  history" / "Search pinned" / "Search read later" button to the three tab
  templates for signed-in users only, calling `prefillSearchBar`. Verify
  with Vitest specs for the three pages: the button shows only when signed
  in, and clicking it calls `prefillSearchBar('in:<list> ')`.

## 5. Verification

- [x] 5.1 Run `npm test` and `npm run test:integration` in
  `apps/codever-api`, and `npm test` and `npm run lint` in
  `apps/codever-ui`. All must pass.
- [ ] 5.2 Manually check with the dev stack (`mock/mock`) on desktop and a
  phone-sized viewport: tab buttons prefill the search; `in:pinned`,
  `in:history`, and `in:read-later` find entries beyond the first tab
  page; saved scoped searches rerun correctly.
