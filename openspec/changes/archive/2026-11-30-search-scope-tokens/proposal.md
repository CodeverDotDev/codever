## Why

On mobile the left menu is hidden, so there is no way to find something in
your pinned entries, history, or read-later list without paging through
them. The landing tab pages only show 10 entries per page, so a filter that
covers only the current page would not help. The header search already
understands special tokens (`site:`, `lang:`, `user:`, `private:only`), so
narrowing a personal search to one of these lists fits the existing
grammar. It also works on every device and from every page, and saved and
recent searches keep working without extra effort.

## What Changes

- Personal search accepts the scope tokens `in:pinned`, `in:history`, and
  `in:read-later`. They limit results to the bookmarks and notes in those
  lists. Several tokens together narrow further: only entries in all of
  those lists match, like words and tags.
- A query with only scope tokens (and optional tags or other special
  terms) lists the matching entries in the order of the user's list.
- An unknown `in:` value is rejected with `400` (`ValidationError`).
- Public search ignores scope tokens. The header search switches to the
  Personal domain when a scope token is typed, and asks anonymous users to
  log in.
- Typing `in:` in the header search suggests the three tokens.
- The History, Pinned, and Read Later tab pages get a "Search history",
  "Search pinned", or "Search read later" button. It fills the header
  search with the matching token and puts the cursor in the box.
- OpenAPI documents the tokens for the personal search endpoint.

## Capabilities

### New Capabilities

- `search-scope-tokens`: `in:` tokens that limit personal search to the
  user's pinned, history, or read-later lists, including list-order results
  for token-only queries and header search support.

### Modified Capabilities

- `home-tabs`: the History, Pinned, and Read Later pages offer a button
  that starts a scoped header search.

## Impact

- API: `apps/codever-api/src/common/searching/` (token parsing and id
  filter), `routes/users/personal-search.service.js`, and the
  `/:userId/search-results` route. Personal routes only; existing
  `keycloak.protect()` and user-ID validation stay in place. No model
  changes.
- UI: `shared/search/searchbar.component.*`, the search results page
  domain handling, and the three tab pages under `public/home-tabs/pages/`.
- Docs: `apps/codever-api/docs/openapi/openapi.yaml`.
- Pinned collections are not searchable; search covers bookmarks and notes
  only.
- History has no size cap, so `in:history` may build a large id list. A
  cap is a separate follow-up.
- The planned `filter-home-tab-lists` change is dropped in favor of this
  one. The search box layout redesign is a separate change,
  `search-box-layout`, that builds on these tokens.
