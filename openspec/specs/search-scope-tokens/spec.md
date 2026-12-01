# search-scope-tokens Specification

## Purpose

Lets signed-in users narrow a search to their pinned entries, history,
read-later list, or favorites with `in:` tokens, in the Personal or Public
domain, on any device and page.

## Requirements

### Requirement: Scope tokens limit personal search to user lists

The personal search endpoint
`GET /api/personal/users/:userId/search-results` SHALL accept the tokens
`in:pinned`, `in:history`, `in:read-later`, and `in:favorites` anywhere in
`q`, in either domain. Each token SHALL limit results to entries in the
matching list of the authenticated user. Several different tokens SHALL
return only entries that are in all of those lists. Tokens SHALL combine
with full-text terms, tags, and other special terms, and SHALL NOT be
treated as full-text terms. `in:read-later` SHALL return bookmarks only.
Pinned collections SHALL NOT appear in results.

#### Scenario: Words within pinned entries

- **WHEN** the user searches `react hooks in:pinned`
- **THEN** only pinned bookmarks and notes that match `react hooks` are
  returned, ranked as in a normal personal search

#### Scenario: Entry outside the list

- **WHEN** the user searches `react in:read-later` and has a matching
  bookmark that is not in their read-later list
- **THEN** that bookmark is not returned

#### Scenario: Several lists

- **WHEN** the user searches `docker in:read-later in:history`
- **THEN** only matching bookmarks that are both in the read-later list and
  in the history are returned

#### Scenario: No entry in every list

- **WHEN** the user searches `in:pinned in:read-later` and no bookmark is
  in both lists
- **THEN** the API responds `200` with an empty list

#### Scenario: Combined with tags

- **WHEN** the user searches `in:history [angular]`
- **THEN** only history entries tagged `angular` are returned

#### Scenario: Empty list

- **WHEN** the user searches `in:pinned` and has nothing pinned
- **THEN** the API responds `200` with an empty list

#### Scenario: Words within favorites

- **WHEN** the user searches `kotlin in:favorites` and has favorited a
  matching bookmark and a matching note of their own
- **THEN** both are returned, ranked as in a normal personal search

#### Scenario: Favorites combined with another list

- **WHEN** the user searches `in:favorites in:pinned`
- **THEN** only entries that are both favorited and pinned are returned

### Requirement: Search domain decides entry ownership

The personal search endpoint SHALL accept a `domain` query parameter with
the values `personal` (default) and `public`. With `personal`, results
SHALL include only the authenticated user's own entries. With `public`,
results SHALL include only public entries, of any owner. Any other value
SHALL produce `400` with a `ValidationError`.

#### Scenario: Default domain

- **WHEN** the user searches `kotlin in:favorites` without `domain`
- **THEN** only their own favorited entries matching `kotlin` are
  returned, private or public

#### Scenario: Favorited entry of another user in Personal

- **WHEN** the user has favorited another user's public bookmark that
  matches `kotlin` and searches `kotlin in:favorites` with
  `domain=personal`
- **THEN** that bookmark is not returned

#### Scenario: Pinned public entries of others

- **WHEN** the user has pinned another user's public bookmark that
  matches `react` and searches `react in:pinned` with `domain=public`
- **THEN** that bookmark is returned

#### Scenario: Own private entry in Public

- **WHEN** the user has pinned their own private note that matches
  `react` and searches `react in:pinned` with `domain=public`
- **THEN** that note is not returned

#### Scenario: Invalid domain

- **WHEN** the user searches with `domain=everyone`
- **THEN** the API responds `400` with a `ValidationError`

### Requirement: Token-only queries keep list order

When `q` contains scope tokens but no full-text terms, the API SHALL return
the matching entries in the order of the user's list, in either domain:
most recently visited first for `in:history`, the saved order for
`in:pinned` and `in:read-later`, and most recently favorited first for
`in:favorites`, with favorited bookmarks before favorited notes. With
several tokens, entries SHALL follow the first token's list. `page` and
`limit` SHALL apply to this ordered result.

#### Scenario: Browse history in visit order

- **WHEN** the user searches `in:history` with `page=1&limit=10`
- **THEN** the 10 most recently visited bookmarks and notes are returned,
  most recent first

#### Scenario: Second page

- **WHEN** the user searches `in:pinned [java]` with `page=2&limit=10`
- **THEN** entries 11 to 20 of the pinned entries tagged `java` are
  returned in pinned order

#### Scenario: Browse favorites

- **WHEN** the user favorited bookmark A, then bookmark B, then note C,
  and searches `in:favorites`
- **THEN** the results are B, A, then C

#### Scenario: Public history in visit order

- **WHEN** the user searches `in:history` with `domain=public`
- **THEN** only public entries from their history are returned, most
  recently visited first

### Requirement: Invalid scope tokens are rejected

The API SHALL respond `400` with a `ValidationError` when `q` contains an
`in:` token with any value other than `pinned`, `history`, `read-later`, or
`favorites`. The message SHALL list the supported values.

#### Scenario: Unknown list

- **WHEN** the user searches `in:likes`
- **THEN** the API responds `400` with a `ValidationError` naming
  `pinned`, `history`, `read-later`, and `favorites`

### Requirement: Anonymous public search ignores scope tokens

The anonymous public search endpoint SHALL ignore scope tokens and SHALL
NOT treat them as full-text terms. Scoped public searches SHALL use the
personal search endpoint with `domain=public`. The personal search
endpoint SHALL keep requiring a valid access token for the same `:userId`.

#### Scenario: Token in anonymous public search

- **WHEN** a visitor searches public entries for `react in:pinned` on the
  anonymous public endpoint
- **THEN** results are the same as for `react`

#### Scenario: Another user's lists

- **WHEN** the authenticated user requests
  `/api/personal/users/:userId/search-results?q=in:pinned` for a different
  `:userId`
- **THEN** the API responds `401` with a `UseridValidationError`

### Requirement: Header search supports scope tokens

The header search SHALL suggest `in:pinned`, `in:history`,
`in:read-later`, and `in:favorites` when the user types `in:`. Scope
tokens SHALL NOT change the selected domain. When a signed-in user
searches with scope tokens, the web UI SHALL call the personal search
endpoint with `domain` set to the selected domain. Public searches without
scope tokens SHALL keep using the anonymous public endpoint. When an
anonymous user submits a search with a scope token, the web UI SHALL show
the login-required dialog instead of searching. Scoped searches SHALL be
stored in recent and saved searches with their domain.

#### Scenario: Token suggestions

- **WHEN** a signed-in user types `in:` in the header search
- **THEN** `in:pinned`, `in:history`, `in:read-later`, and `in:favorites`
  are suggested

#### Scenario: Public scoped search

- **WHEN** a signed-in user with Public selected searches
  `angular in:history`
- **THEN** Public stays selected and the public entries from their
  history that match `angular` are shown

#### Scenario: Public search without scopes

- **WHEN** a user with Public selected searches `angular`
- **THEN** the anonymous public search endpoint is used

#### Scenario: Switch to personal

- **WHEN** a signed-in user searches `angular in:history` with Public
  selected, then selects Personal and searches again
- **THEN** the text is unchanged and only their own history entries that
  match `angular` are shown

#### Scenario: Anonymous user

- **WHEN** an anonymous visitor searches `in:pinned`
- **THEN** the login-required dialog is shown and no search is run

#### Scenario: Save a scoped search

- **WHEN** a signed-in user with Public selected saves
  `in:read-later [kotlin]`
- **THEN** it appears in their saved searches and running it again returns
  public read-later bookmarks tagged `kotlin`
