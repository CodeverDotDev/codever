## Context

Mobile users cannot reach the left menu, so they have no way to look
through their pinned entries, history, or read-later list beyond the
first page of each landing tab. Instead of adding filter boxes to the tab
pages, this change lets the header search narrow a personal search to
those lists with `in:` tokens.

Current state:

- `common/searching/utils/search.utils.js` parses `q` into full-text terms,
  `[tags]`, and special terms (`lang:`, `site:`, `user:`, `private:only`).
  `generateSearchFilterAndSortBy` merges everything into one Mongo filter.
  It sorts by `textScore` when there are full-text terms, and by
  `createdAt` (newest first) otherwise.
- `findPersonalBookmarks` / `findPersonalNotes` run that filter.
  `personal-search.service.js` pages both separately and merges them by
  score for `GET /:userId/search-results`.
- The user document stores `history: [String]` (bookmark or note ids,
  most recent first), `readLater: [String]` (bookmark ids), and
  `pinned: [{ type, id }]` (bookmark, note, or collection).
- In the UI, `SearchbarComponent` navigates to `/search?q=&sd=&page=`.
  `SearchNotificationService.updateSearchBar` already lets other
  components set the search text and domain.

## Goals / Non-Goals

**Goals:**

- `in:pinned`, `in:history`, and `in:read-later` narrow personal search,
  alone or together, and combine with words, tags, and special terms.
- Token-only queries browse a list in its own order.
- The header search guides users: token suggestions, automatic switch to
  Personal, and login prompt for anonymous users.
- The tab pages offer a one-click way to start a scoped search.

**Non-Goals:**

- Searching pinned collections.
- Capping history size, or fixing the unfiltered Read Later order on the
  tab page.
- Fixing the existing personal search paging, where bookmarks and notes
  are each paged separately and then merged.
- The search box layout redesign (chips, mobile panel). That is the
  separate `search-box-layout` change.
- Changing the left-menu pinned filter or the Ctrl+Shift+P/H dialogs.

## Decisions

### 1. Parse `in:` as a special search term

Add `scope: 'in:'` to `SpecialSearchTerm` and parse it in
`extractFulltextAndSpecialSearchTerms` into
`specialSearchTerms.scopes` (deduplicated, in the order typed). An unknown
value throws `ValidationError`, which `app.js` maps to `400`. The parser
is shared by public and personal search, so the token is never sent to
`$text`. `setSpecialSearchTermsFilter` ignores `scopes` when `isPublic`.

*Alternative:* a separate `scope` query parameter. Rejected because
tokens are visible in the text, which makes them work with saved and
recent searches, shared URLs, and typing.

### 2. Resolve list ids once per request on the server

A new `common/searching/search-scope.helper.js` exposes
`getScopedIds(userId, scopes)`. It loads the user document with a
projection on `history`, `pinned`, and `readLater`. It returns the ordered,
deduplicated ids following decision 4: the history ids, `pinned` entries
of type bookmark or note, and the read-later ids. The services add
`_id: { $in: ids }` to the filter. Mongoose casts the string ids. Ids that
point to deleted entries simply match nothing.

`findPersonalBookmarks` and `findPersonalNotes` call the helper when
`scopes` is not empty. Every personal caller (search results, MCP tools,
the per-type personal search routes) then behaves the same. When a scope
list is empty, the service returns `[]` without querying.

### 3. Token-only queries: match ids, order by list, then page

When `scopes` is set and there are no full-text terms,
`personal-search.service.js` takes a list-order path:

1. Build the filter as usual: user, tags, special terms, `_id $in`.
2. Query bookmarks and notes with projection `_id` and no paging.
3. Order the matched ids by their position in the scoped id list.
4. Slice by `page` / `limit`, load the full documents for that slice, and
   return them in that order.

With full-text terms, the existing ranked path is used unchanged, plus
the id filter.

*Alternative:* `$indexOfArray` aggregation. Rejected for now because two
simple queries keep the change small and work the same for both
collections.

### 4. Several tokens = intersection, in the first token's order

The scoped id list is the first token's list, keeping only ids that are
also in every other given list. This matches how words, `[tags]`
(`$all`), and other special terms combine: each token narrows further.
The first token's list also gives a stable order for token-only queries.
An empty intersection returns `[]` without querying.

*Alternative:* union ("any of these lists"). Rejected because it would
make scope tokens the only part of the query that widens results.

### 5. Header search behavior

- On submit, if the text matches `\bin:(pinned|history|read-later)\b`:
  anonymous users get the existing login-required dialog and no search
  runs. Signed-in users get `searchDomain = ALL_MINE` before navigation.
  The search results page already shows personal results for
  `sd=all-mine`.
- Suggestions: when the word at the cursor starts with `in:` (or is
  `in`), the autocomplete panel shows the three tokens above recent
  searches. Choosing one replaces that word and keeps focus. It does not
  run the search. The unused `watchForTags` / `qq` stub stays as is.
- `SearchNotificationService` gets `prefillSearchBar(text)`. The searchbar
  responds by setting the text, selecting Personal, focusing the input,
  and putting the cursor at the end.

### 6. Tab page buttons

`HistoryPageComponent`, `PinnedPageComponent`, and
`ReadLaterPageComponent` show a small outline button with a search icon
above the list for signed-in users. It calls
`prefillSearchBar('in:<list> ')`. A shared `scope` field on
`HomeTabPageBase` keeps the three templates identical apart from the
label. The page itself does not change and no request is made.

## Risks / Trade-offs

- **Whole-word matching** → `$text` finds whole words (with stemming),
  not parts of words, so `reac` won't match "React". This is consistent
  with header search today. Token-only browsing plus tags covers most
  "find it in my list" cases.
- **Large `$in` lists** → history is not capped, so `in:history` can send
  thousands of ids. Mongo handles this, but a history cap should follow.
- **Token-only path loads all matching ids** → only `_id` is fetched,
  limited to one user's list. This is acceptable at current list sizes.
- **Ranked results ignore list order** → accepted. Relevance is the
  expected order when words are given.
- **Auth and caching** → the existing personal route checks
  (`keycloak.protect()` and `UserIdValidator`) apply unchanged. Search
  results are not cached in localStorage, so no cache changes are needed.

## Migration Plan

Additive. No data migration. Queries without `in:` behave as before,
apart from a literal `in:xyz` word, which now returns `400`. Rollback is a
code revert.
