# Proposal

## Why

The header search mixes two ideas. Personal or Public picks whose entries
are searched, while the `in:` scopes narrow results to one of the user's
lists. Today a scope always forces Personal, and choosing Public removes
all scopes. That blocks useful searches such as "public entries I pinned"
or "public bookmarks in my read later", even though those lists already
hold other users' public entries. Users also can't search their
favorites at all: the API rejects `in:favorites` with a 400.

This change makes scopes filters that work with either domain for
signed-in users, and adds `in:favorites`.

## What Changes

- **codever-api**: the personal search endpoint
  `GET /api/personal/users/:userId/search-results` (authenticated) accepts
  a `domain` query parameter, `personal` (default) or `public`.
  - `personal` keeps today's behaviour: only the user's own entries.
  - `public` searches public entries of any owner, including the user's
    own public entries. Scope tokens narrow them to the user's lists.
- **codever-api**: `in:favorites` is a new scope token backed by
  `User.favorites` and `User.favoriteNotes`. A token-only query lists
  favorites newest first.
- **codever-api**: the 400 message for unknown scopes lists `favorites`.
  The OpenAPI description covers `domain` and `in:favorites`.
- **codever-api**: the anonymous public endpoint
  `/api/public/search-results` is unchanged and keeps ignoring scopes.
- **codever-ui**: the domain toggle and the scope chips are independent.
  - Turning a scope on no longer selects Personal.
  - Selecting Public no longer removes scope tokens.
  - Public plus scopes calls the personal endpoint with `domain=public`.
  - Public without scopes still uses the anonymous public endpoint.
- **codever-ui**: a Favorites chip follows Read later, and typing `in:`
  suggests `in:favorites`.
- **codever-ui**: anonymous users can pick the domain and add tags only.
  Scope chips look dimmed and show a login hint; tapping one opens the
  login dialog, as today.
- **codever-ui**: the how-to page explains scopes with both domains and
  lists `in:favorites`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `search-scope-tokens`: scopes apply to both domains for signed-in users;
  adds `in:favorites`, its order, the invalid-token message, and the
  header suggestions; drops the forced switch to Personal.
- `search-box-layout`: the chip row gains Favorites; chips no longer
  change the domain, Public keeps scope tokens, and anonymous users see
  dimmed scope chips. This capability is still being added by the
  `search-box-layout` change, so that change must be archived first.

## Impact

- **APIs**: one optional query parameter and one more `in:` value on the
  personal search endpoint. Response shape is unchanged. Public routes
  are unchanged.
- **Mongoose models**: none. Reads `User.favorites`,
  `User.favoriteNotes`, and the existing list fields.
- **Auth**: Public plus scopes needs a signed-in user because it reads
  their lists. It goes through `keycloak.protect()` and the user ID check.
- **Dependencies**: none added. Must be archived after
  `search-box-layout`.
- **UI caching**: search results are not cached in localStorage.
