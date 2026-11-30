# search-scope-tokens Specification

## Purpose

Lets signed-in users narrow a personal search to their pinned entries,
history, or read-later list with `in:` tokens, on any device and page.

## Requirements

### Requirement: Scope tokens limit personal search to user lists

The personal search endpoint
`GET /api/personal/users/:userId/search-results` SHALL accept the tokens
`in:pinned`, `in:history`, and `in:read-later` anywhere in `q`. Each token
SHALL limit results to the bookmarks and notes in the matching list of the
authenticated user. When several different scope tokens are given, results
SHALL include only entries that are in all of those lists. Tokens SHALL
combine with
full-text terms, tags, and other special terms, which keep their existing
meaning. Scope tokens SHALL NOT be treated as full-text terms. `in:read-later`
SHALL return bookmarks only, because the list holds only bookmarks. Pinned
collections SHALL NOT appear in results.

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

### Requirement: Token-only queries keep list order

When `q` contains scope tokens but no full-text terms, the API SHALL return
the matching entries in the order of the user's list: most recently visited
first for `in:history`, and the saved order for `in:pinned` and
`in:read-later`. With several tokens, entries SHALL follow the order of the
first token's list. `page` and `limit` SHALL apply to this ordered result.

#### Scenario: Browse history in visit order

- **WHEN** the user searches `in:history` with `page=1&limit=10`
- **THEN** the 10 most recently visited bookmarks and notes are returned,
  most recent first

#### Scenario: Second page

- **WHEN** the user searches `in:pinned [java]` with `page=2&limit=10`
- **THEN** entries 11 to 20 of the pinned entries tagged `java` are
  returned in pinned order

### Requirement: Invalid scope tokens are rejected

The API SHALL respond `400` with a `ValidationError` when `q` contains an
`in:` token with any value other than `pinned`, `history`, or `read-later`.
The message SHALL list the supported values.

#### Scenario: Unknown list

- **WHEN** the user searches `in:favorites`
- **THEN** the API responds `400` with a `ValidationError` naming
  `pinned`, `history`, and `read-later`

### Requirement: Scope tokens are personal only

Public search SHALL ignore scope tokens and SHALL NOT treat them as
full-text terms. The personal search endpoint SHALL keep requiring a valid
access token for the same `:userId`.

#### Scenario: Token in public search

- **WHEN** a visitor searches public entries for `react in:pinned`
- **THEN** results are the same as for `react`

#### Scenario: Another user's lists

- **WHEN** the authenticated user requests
  `/api/personal/users/:userId/search-results?q=in:pinned` for a different
  `:userId`
- **THEN** the API responds `401` with a `UseridValidationError`

### Requirement: Header search supports scope tokens

The header search SHALL suggest `in:pinned`, `in:history`, and
`in:read-later` when the user types `in:`. When the search text contains a
scope token and the user is signed in, the header search SHALL search the
Personal domain, switching to it if Public was selected. When an anonymous
user submits a search with a scope token, the web UI SHALL show the
login-required dialog instead of searching. Scoped searches SHALL be
stored in recent and saved searches like any other text.

#### Scenario: Token suggestions

- **WHEN** a signed-in user types `in:` in the header search
- **THEN** `in:pinned`, `in:history`, and `in:read-later` are suggested

#### Scenario: Switch to personal

- **WHEN** a signed-in user with Public selected searches
  `angular in:history`
- **THEN** the Personal domain is selected and their matching history
  entries are shown

#### Scenario: Anonymous user

- **WHEN** an anonymous visitor searches `in:pinned`
- **THEN** the login-required dialog is shown and no search is run

#### Scenario: Save a scoped search

- **WHEN** a signed-in user saves the search `in:read-later [kotlin]`
- **THEN** it appears in their saved searches and running it again returns
  their read-later entries tagged `kotlin`
