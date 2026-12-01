# Tasks

## 1. API: `in:favorites` scope

- [x] 1.1 Add `FAVORITES: 'favorites'` to `SearchScope`; update
  `search.utils.test.js` (`in:favorites` accepted; `in:likes` rejected
  with a message listing four values); verify with
  `npx jest --testPathPattern="search.utils"`
- [x] 1.2 In `search-scope.helper.js`, project `favorites` and
  `favoriteNotes` and add the `FAVORITES` case (reversed bookmarks, then
  reversed notes); cover order and intersection in
  `search-scope.helper.test.js`; verify with
  `npx jest --testPathPattern="search-scope.helper"`

## 2. API: `domain` parameter

- [x] 2.1 In `user.router.js`, read `domain` from the query (default
  `personal`), reject other values with a `ValidationError`, and pass it
  to `getPersonalSearchResults`; verify with the router integration test
  in 2.4
- [x] 2.2 Pass `isPublic` from the domain through
  `personal-search.service.js` to `findPersonalBookmarks`,
  `findPersonalBookmarkIds`, `findPersonalNotes`, and
  `findPersonalNoteIds`; make `buildNotesSearch` use `public: true`
  instead of `userId` when public; use the same ownership filter for the
  token-only page load; cover both domains in
  `bookmarks-search.service.test.js`, `notes-search.service.test.js`, and
  `personal-search.service.test.js` (replace the `in:favorites` rejection
  case); verify with
  `npx jest --testPathPattern="(bookmarks|notes|personal)-search"`
- [x] 2.3 Update `docs/openapi/openapi.yaml`: the `domain` parameter,
  `in:favorites`, list order, and 400 messages; verify the YAML parses and
  `/api/docs` shows them
- [x] 2.4 Extend `search-scope.integration-test.js`:
  - Personal: own favorited bookmark and note are returned; another
    user's favorited public bookmark is not.
  - Public: another user's pinned public bookmark is returned; own
    private pinned note is not; `in:history` keeps visit order.
  - Token-only `in:favorites` is newest first, bookmarks then notes.
  - `in:likes` and `domain=everyone` give 400.

  Verify with
  `npx jest --config jest.config.integration.js
  --testPathPattern="search-scope"`

## 3. UI: scopes independent of the domain

- [x] 3.1 Add `'favorites'` to `Scope`, `SCOPES`, and the regex in
  `search-scope-chips.ts`; extend `search-scope-chips.spec.ts`
  (`activeScopes`, `toggleScope`, and `scopeSuggestionsAt` for `in:f`);
  verify with
  `npx ng test --watch=false --include "src/app/shared/search/**/*.spec.ts"`
- [x] 3.2 In `searchbar.component.ts`, stop forcing Personal in
  `onScopeToggled` and in the `valueChanges` handler, and keep the text
  (no `stripScopes`) when Public is selected; remove `stripScopes` if it
  is no longer used; update `searchbar.component.spec.ts`; verify with the
  targeted test command
- [x] 3.3 Add a `domain` argument to `PersonalSearchService`
  `.getSearchResults` (sent as a query parameter); in
  `search-results-page.component.ts`, use it for Public with scope tokens
  and a signed-in user, and keep the public service otherwise; add or
  update specs for both services' callers; verify with
  `npx ng test --watch=false --include "src/app/search-results/**/*.spec.ts"`
- [x] 3.4 Add the Favorites chip (`fas fa-star`) after Read later; give
  scope chips the disabled look and `aria-disabled` for anonymous users
  while keeping the login dialog on tap; update the panel spec; verify
  with the targeted search test command
- [x] 3.5 Update the how-to bookmarks page: scopes work with both domains,
  sign-in is required, and `in:favorites` is listed; verify by viewing
  `/howto/bookmarks`
- [x] 3.6 Update `searchbar.cy.ts`: typing `in:f` suggests
  `search-suggestion-favorites`, and tapping Public keeps an `in:` token;
  verify with the searchbar Cypress spec

## 4. Integration checks

- [x] 4.1 Run the API unit tests (`npm test`) and the UI tests, lint, and
  build (`npm test -- --watch=false`, `npm run lint`, `npm run build`);
  all pass with no new lint errors
- [x] 4.2 Manually verify signed in: pin another user's public bookmark,
  search `in:pinned` with Public and see it; switch to Personal and see
  only your own pins; check that the scope chips look dimmed when signed
  out

## Workflow follow-up

- Archive `search-box-layout` before archiving this change, so the
  `search-box-layout` delta applies to an existing main spec.
