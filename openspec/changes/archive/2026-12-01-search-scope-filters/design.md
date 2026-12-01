# Design

## Context

Scope tokens follow one path through the API. `search.utils` checks each
`in:` value against the `SearchScope` constant. `SearchScopeHelper`
`.getScopedIds(userId, scopes)` loads the user's lists, intersects them,
and keeps the first list's order. `bookmarks-search.service.js` builds its
filter with `isPublic` and `userId` (public: `public: true`; personal:
`userId`) and then adds `_id: { $in: scopedIds }`. `notes-search.service`
`.js` always filters on `userId`. `personal-search.service.js` merges
both by score, or pages token-only queries in `scopedIds` order, loading
the page with a `userId` filter.

The anonymous `/api/public/search-results` route has no Keycloak
middleware, so it can't read user lists.

The user lists already hold other users' public entries: pins, read
later, history, and favorites can all be added from public pages and the
feed. Only the search filters hide them today.

Favorites are two arrays on `User`, `favorites` (bookmarks) and
`favoriteNotes` (notes), appended with `$addToSet` and without
timestamps.

In the UI, `search-scope-chips.ts` holds `Scope`, `SCOPES`, and the token
regex. The search panel lists chip labels and icons. The searchbar's
`onScopeToggled` selects Personal when a scope is turned on, and choosing
Public strips all tokens.

## Goals / Non-Goals

**Goals:**

- Domain (whose entries) and scopes (which of my lists) are independent
  for signed-in users.
- `in:favorites` works like the other scopes.
- Anonymous users keep domain and tags only, with clear feedback.

**Non-Goals:**

- Scopes on the anonymous public endpoint.
- A favorites home tab, or recording when entries were favorited.
- Including other users' private entries; they are never visible.

## Decisions

### 1. `domain` parameter on the personal search endpoint

Add `domain=personal|public` to
`GET /api/personal/users/:userId/search-results`; default `personal`;
other values give a 400 `ValidationError`. The router passes it to
`PersonalSearchService.getPersonalSearchResults`.

Alternatives considered:

- Optional auth on `/api/public/search-results`: rejected. It would mix
  anonymous and user-specific behaviour on one public route and need new
  middleware.
- A separate `/public-search-results` personal route: rejected. It would
  duplicate the scope, paging, and ordering logic.

### 2. Ownership filter depends on the domain

- `personal`: unchanged, `userId` filter on bookmarks and notes.
- `public`: `public: true` filter on bookmarks and notes, any owner.
  Scope IDs still come from the signed-in user's lists.

Bookmarks reuse `buildBookmarksSearch(isPublic, …)`; the personal
service passes `isPublic` from the domain. Notes get the same
`isPublic` switch in `buildNotesSearch`. The token-only page load in
`personal-search.service.js` uses the same ownership filter.

`domain=public` without scope tokens behaves like the public search, so
the endpoint stays consistent, but the UI keeps using the anonymous
endpoint for that case.

### 3. Add `FAVORITES` to `SearchScope` and resolve it in the helper

Add `FAVORITES: 'favorites'`. Validation and the error message already
come from `Object.values(SearchScope)`. The helper projects `favorites`
and `favoriteNotes` and returns reversed bookmarks followed by reversed
notes, as strings.

### 4. Favorites order: newest first, bookmarks before notes

Without timestamps the two types can't be interleaved by time, so
bookmark favorites come first.

### 5. UI: independent domain and scopes

- `onScopeToggled` no longer calls `switchToPersonalSearchDomain`.
- Selecting Public keeps the text, including scope tokens.
- The search results page chooses the endpoint: Personal → personal
  endpoint; Public with scope tokens → personal endpoint with
  `domain=public`; Public without scopes → anonymous public endpoint.
- Extend `Scope`, `SCOPES`, the regex, and the panel chips with
  `{ scope: 'favorites', label: 'Favorites', icon: 'fas fa-star' }`.

### 6. UI: anonymous users

Scope chips get a `disabled-look` class when the user is not signed in:
muted colour, `aria-disabled="true"`, and the existing "Login to search
in …" title. They stay clickable so the login dialog still explains why.
Domain chips and "+ Tag" are unchanged. Submitting a scoped search while
anonymous still opens the login dialog.

### 7. Docs

Update the OpenAPI description (the `domain` parameter, `in:favorites`,
and the 400 messages) and the how-to page.

## Auth and caching

Public plus scopes uses the authenticated endpoint, so it keeps
`keycloak.protect()` and `UserIdValidator.validateUserId`. Search results
are not cached through `HttpClientLocalStorageService`.

## Risks / Trade-offs

- **Same text, different results by domain**: `kotlin in:pinned` returns
  your own pinned entries under Personal and public pinned entries under
  Public. → The selected domain chip is always visible next to the scope
  chips.
- **Your own public entries appear under both domains**: expected; Public
  means "everything public".
- **Bookmarks before notes in token-only favorites**: accepted until
  favorites store timestamps.
- **Saved and recent searches**: they already store `searchDomain`, so a
  saved Public scoped search reruns in Public.
- **Depends on `search-box-layout`**: archive it first.
