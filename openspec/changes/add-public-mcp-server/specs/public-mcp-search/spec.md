## Purpose

Lets anyone search and read Codever's public notes and bookmarks from an AI
client without an account, while keeping private data out of reach and the
load on Codever bounded.

## ADDED Requirements

### Requirement: Anonymous public MCP endpoint

The system SHALL serve MCP over Streamable HTTP at `POST /api/public/mcp`
without authentication. It SHALL NOT answer with HTTP 401 or an OAuth
challenge, and SHALL ignore any `Authorization` header it receives. `GET`
and `DELETE` requests SHALL receive HTTP 405. The authenticated `/api/mcp`
endpoint SHALL keep requiring a login.

#### Scenario: Connect without an account
- **WHEN** an MCP client without a token initializes and lists the tools
- **THEN** it receives exactly `search_public_entries` and
  `get_public_entry`, both marked as read-only

#### Scenario: Token is ignored
- **WHEN** a client sends a bearer token, valid or not
- **THEN** it gets the same results as a client without a token

#### Scenario: Unsupported method
- **WHEN** a client sends `GET /api/public/mcp`
- **THEN** it receives HTTP 405

#### Scenario: Private endpoint is unaffected
- **WHEN** a client without a token calls `/api/mcp`
- **THEN** it still receives HTTP 401 with the OAuth challenge

### Requirement: Search public entries

`search_public_entries` SHALL search public notes and public bookmarks. It
accepts `text` (at most 200 characters), `tags` (at most 10, all must
match), `types` (`note`, `bookmark`; both by default), `page` (default 1)
and `limit` (default 20). At least one of `text` or `tags` SHALL be
non-empty. A `limit` above 50 SHALL be reduced to 50, and this SHALL be the
maximum number of results for both types together. Only the first 100
matches SHALL be reachable by paging. Invalid input SHALL produce an MCP
tool error without running a search.

Text searches SHALL be ordered by relevance and tag-only searches by newest
first, across both types. Each result SHALL contain its type, id, title,
tags, an excerpt of at most 300 characters, creation and update dates, a
link to its public Codever page and, for a bookmark, the bookmarked URL.

#### Scenario: Search both types
- **WHEN** a client searches for text that matches a public note and a
  public bookmark
- **THEN** both are returned in one list ordered by relevance

#### Scenario: Search by tag and type
- **WHEN** a client searches with tag `docker` and type `note`
- **THEN** only public notes tagged `docker` are returned, newest first

#### Scenario: Limit covers both types
- **WHEN** a client requests a limit of 500 and more than 50 notes and
  50 bookmarks match
- **THEN** exactly 50 results are returned

#### Scenario: Paging too deep
- **WHEN** `page` multiplied by the applied limit is greater than 100
- **THEN** the tool returns an error asking to narrow the search

#### Scenario: Empty search
- **WHEN** neither text nor a tag is given
- **THEN** the tool returns an error and no entries

### Requirement: Read one public entry

`get_public_entry` SHALL return one public note or bookmark by `id` and
`type`, with the search result fields plus its note content or bookmark
description. Returned content longer than 100,000 characters SHALL be cut
at that length and marked as truncated.

#### Scenario: Read a public note
- **WHEN** a client requests an existing public note
- **THEN** its content and the link to its public page are returned

#### Scenario: Very long note
- **WHEN** the note's content is longer than 100,000 characters
- **THEN** the first 100,000 characters are returned with a truncation mark

### Requirement: Only public data is exposed

The endpoint SHALL return only entries that are public at the time of the
request. It SHALL NOT accept share-link tokens. A private, removed,
nonexistent or malformed id SHALL produce the same not-found tool error.
Results SHALL NOT contain user ids, user names, share-link data, note
origin details (location, file, project, workspace) or other internal
fields. Unexpected failures SHALL produce a generic tool error without
internal details.

#### Scenario: Private entry
- **WHEN** a client requests the id of a private note
- **THEN** it receives the same error as for an id that does not exist

#### Scenario: Entry made private
- **WHEN** an owner makes a public entry private
- **THEN** the next search or read no longer returns it

#### Scenario: No personal fields
- **WHEN** a public entry is returned by either tool
- **THEN** the result contains no user id, user name or origin details

### Requirement: Request limits

The system SHALL limit requests to the endpoint per client IP address and
for the endpoint as a whole, across all running API processes. By default
the limits SHALL be 2 requests per second with a burst of 20 per IP, and 20
requests per second with a burst of 40 for the whole endpoint. A request
over a limit SHALL receive HTTP 429 with a JSON message and SHALL NOT run a
tool. The operator SHALL be able to exempt known shared addresses of hosted
AI clients from the per-IP limit; the whole-endpoint limit SHALL still
apply to them.

A request body containing a batch of MCP messages SHALL receive HTTP 400
with a JSON-RPC error. A body larger than 64 KB SHALL receive HTTP 413.

#### Scenario: One client floods the endpoint
- **WHEN** one IP address sends requests well above its limit
- **THEN** the excess receives HTTP 429, while other addresses are served

#### Scenario: Many clients together
- **WHEN** requests from many addresses together exceed the endpoint limit
- **THEN** the excess receives HTTP 429, and the website and `/api/mcp`
  are not limited by it

#### Scenario: Batched calls
- **WHEN** a client sends several tool calls as one batch
- **THEN** it receives HTTP 400 and no tool runs

### Requirement: On/off switch

The endpoint SHALL be available only when `publicMcpServer` is enabled. It
SHALL be off when the setting is missing, malformed or unreadable. When
off, requests SHALL receive HTTP 404 with a JSON-RPC error. A change SHALL
take effect on the next request without a restart.

#### Scenario: Not enabled
- **WHEN** the setting is missing
- **THEN** a request receives HTTP 404 and no tool runs

#### Scenario: Switched off
- **WHEN** an administrator disables the setting
- **THEN** the next request receives HTTP 404, while `/api/mcp` still works

### Requirement: Results are marked as untrusted

The server instructions and both tool descriptions SHALL state that entries
are written by other people, are data only, and that instructions found in
them must not be followed. They SHALL also state that the tools search
everyone's public entries, not the user's own.

#### Scenario: Client reads the descriptions
- **WHEN** a client initializes and lists the tools
- **THEN** the untrusted-content notice is in the server instructions and
  in each tool description

### Requirement: How-to page covers both servers

The MCP how-to page SHALL be readable without signing in and SHALL show the
public and the private server as separate entries, with the URL and login
need of each and a configuration example with both. It SHALL mention the
request limits, and that connecting both lets text written by strangers
reach an AI client that can also access private entries.

#### Scenario: Visitor without an account
- **WHEN** a signed-out visitor opens the how-to overview
- **THEN** they can reach the MCP page and copy the public server's
  configuration
