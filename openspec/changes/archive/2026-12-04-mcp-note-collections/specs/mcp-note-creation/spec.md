# Spec Delta

## ADDED Requirements

### Requirement: Collection listing over MCP

The system SHALL expose a read-only `list_collections` tool to every MCP
connection that may use `search_entries`, `get_entry`, and `list_tags`. It
SHALL take no arguments and SHALL return all collections owned by the
authenticated user as `id`, `name`, and `description` (when set). It SHALL
NOT return collection items, other users' collections, or internal fields.

#### Scenario: List own collections
- **WHEN** an authorized read-enabled user with collections "DevOps" and
  "Reading list" calls `list_collections`
- **THEN** the result contains both collections with their `id`, `name`,
  and any `description`
- **AND** the result contains no collection items or internal fields

#### Scenario: User has no collections
- **WHEN** an authorized user without collections calls `list_collections`
- **THEN** the result is an empty list and no error is returned

#### Scenario: Other users' collections stay private
- **WHEN** another user owns a collection named "Secret"
- **THEN** the authenticated user's `list_collections` result does not
  contain that collection

#### Scenario: Unexpected arguments
- **WHEN** `list_collections` is called with any argument
- **THEN** the call returns an MCP validation error

### Requirement: Collection assignment on note creation

`create_note` SHALL accept optional `collectionIds`, an array of at most ten
nonblank strings. After the note is saved, the system SHALL add it to each
distinct listed collection owned by the authenticated user. It SHALL NOT
create collections. An empty array SHALL assign nothing. Malformed input
SHALL return an MCP validation error and create no note.

#### Scenario: Create a note in an existing collection
- **WHEN** an authorized write-enabled user calls `create_note` with valid
  note input and `collectionIds` containing the id of their "DevOps"
  collection
- **THEN** the note is saved and is an item of "DevOps"
- **AND** the result reports "DevOps" as assigned

#### Scenario: Duplicate collection ids
- **WHEN** `collectionIds` lists the same collection id twice
- **THEN** the note appears in that collection once

#### Scenario: Malformed collection ids
- **WHEN** `collectionIds` is not an array, contains a non-string or blank
  value, or has more than ten entries
- **THEN** the call returns an MCP validation error and creates no note

#### Scenario: No collection ids supplied
- **WHEN** `create_note` is called without `collectionIds`
- **THEN** the note is saved in no collection and the result contains no
  collection report

### Requirement: Add-only collection assignment on note update

`update_note` SHALL accept optional `addToCollectionIds` with the same shape
and limits as `collectionIds`. The note SHALL be added to each distinct
listed collection owned by the user and SHALL NOT be removed from any
collection. A nonempty `addToCollectionIds` SHALL count as an editable field.
A missing or foreign note SHALL return not-found and assign nothing.

#### Scenario: Add an existing note to a collection
- **WHEN** the owner calls `update_note` with the note's `id` and only
  `addToCollectionIds` containing their "DevOps" collection id
- **THEN** the note becomes an item of "DevOps"
- **AND** its title, content, tags, copyable fields, reference, and
  visibility are unchanged

#### Scenario: Existing memberships are kept
- **WHEN** a note is in "Reading list" and the owner calls `update_note`
  with `addToCollectionIds` containing only "DevOps"
- **THEN** the note is in both "Reading list" and "DevOps"

#### Scenario: Note already in the collection
- **WHEN** `addToCollectionIds` lists a collection that already contains
  the note
- **THEN** the note appears in that collection once and the collection is
  reported as assigned

#### Scenario: Empty list only
- **WHEN** `update_note` is called with only `id` and
  `addToCollectionIds: []`
- **THEN** the call returns an MCP validation error and performs no write

#### Scenario: Foreign note
- **WHEN** a user calls `update_note` with `addToCollectionIds` for a note
  owned by another user
- **THEN** the call returns not-found and no collection is changed

### Requirement: Partial-success collection report

When collection ids are supplied, a successful `create_note` or
`update_note` result SHALL include a `collections` report with `assigned`
(each `id` and `name`) and `failed` (each `id` and a sanitized reason). A
collection that is missing, malformed, or owned by another user SHALL be
reported as failed with reason `not-found`, without disclosing its data.
Assignment failures SHALL NOT undo the note save or field update.

#### Scenario: One valid and one unknown collection
- **WHEN** `create_note` supplies the id of the user's "DevOps" collection
  and an id that matches no collection of the user
- **THEN** the note is saved and added to "DevOps"
- **AND** the result is an MCP success with "DevOps" under `assigned` and
  the unknown id under `failed` with reason `not-found`

#### Scenario: Another user's collection
- **WHEN** `collectionIds` contains the id of a collection owned by another
  user
- **THEN** that id is reported as failed with reason `not-found`
- **AND** the other user's collection is unchanged and its name is not
  disclosed

#### Scenario: Assignment fails unexpectedly
- **WHEN** the note is saved but adding it to a listed collection fails for
  another reason
- **THEN** the result is an MCP success containing the saved note and link
- **AND** that collection is reported as failed with a sanitized reason
  without stack traces

### Requirement: On-request collection guidance

The descriptions of `list_collections`, `create_note`, and `update_note`
SHALL instruct agents to look up and assign collections only when the user
asks to file a note into a collection, to choose only from existing
collections returned by `list_collections`, to include chosen collections in
the preview for confirmation, and to report failed assignments to the user.

#### Scenario: Agent discovers collection guidance
- **WHEN** a client retrieves tool metadata
- **THEN** the descriptions state that collections are used only on user
  request, are chosen from `list_collections`, are shown in the preview,
  and that no collection can be created over MCP

#### Scenario: Save without a collection request
- **WHEN** a user asks the agent to save a note without mentioning a
  collection
- **THEN** the guidance does not ask the agent to call `list_collections`
  or to supply collection ids

## MODIFIED Requirements

### Requirement: Markdown note creation

The system SHALL expose `create_note` to authorized write-enabled MCP
connections. It SHALL accept nonblank string `title` and `content`, optional
string-array `tags`, optional string `reference`, optional `origin` with
string `location`, `file`, `project`, and `workspace` fields, optional
`copyableFields` as defined by the "Copyable fields over MCP" requirement,
optional `collectionIds` as defined by the "Collection assignment on note
creation" requirement, and optional boolean `public`. The note SHALL be
saved for the authenticated user with type `note` and content type
`markdown`. Markdown content SHALL be preserved, including code fences and
language labels, and SHALL NOT exceed 100,000 characters. Tags SHALL follow
the `entry-tagging-policy` capability.

#### Scenario: Save prose and snippets as one note
- **WHEN** an authorized user supplies a valid title and Markdown containing
  prose and multiple language-labelled code blocks
- **THEN** one Markdown note is persisted for that user with the submitted
  content intact
- **AND** no separate snippet entry is created

#### Scenario: Minimal input
- **WHEN** an authorized user supplies only a valid title and content
- **THEN** the saved note is private with no tags, no copyable fields, no
  collection membership and no inferred reference or origin metadata

#### Scenario: Invalid required content
- **WHEN** title or content is missing, has the wrong type, is blank, or
  content exceeds 100,000 characters
- **THEN** the call returns an MCP validation error and creates no note

#### Scenario: Unsupported creation inputs
- **WHEN** the call supplies a notebook payload, caller-selected content
  type, a new collection definition, or other unsupported field
- **THEN** the call returns an MCP validation error and creates no note

### Requirement: Partial note update

The system SHALL expose `update_note` to authorized write-enabled MCP
connections. It SHALL require a valid note `id` and SHALL modify only the
fields explicitly supplied among `title`, `content`, `tags`, `reference`,
`copyableFields`, and `public`, and SHALL add collection memberships only as
defined by the "Add-only collection assignment on note update" requirement;
omitted fields SHALL remain unchanged.
`tags`, when present, SHALL be the complete desired list following the
`entry-tagging-policy` capability, and `content` SHALL obey the existing
100,000-character limit. `copyableFields`, when present, SHALL be the
complete desired list as defined by the "Copyable fields over MCP"
requirement. The update SHALL be scoped to the authenticated user's own
note; a missing id or a note owned by another user SHALL return not-found
without disclosing content. Updates SHALL be idempotent and retry-safe.

#### Scenario: Change a single field
- **WHEN** an authorized user calls `update_note` with a valid `id` and only
  `title`
- **THEN** the note's title is updated and its content, tags, copyable
  fields, reference, visibility, and collection memberships are unchanged

#### Scenario: Change multiple fields
- **WHEN** an authorized user calls `update_note` with a valid `id` and
  supplies both `title` and `tags`
- **THEN** only those two fields change and all other fields are preserved

#### Scenario: Tags replace the complete list
- **WHEN** `update_note` supplies a `tags` array
- **THEN** the note's tags are replaced by the normalized supplied list,
  subject to the thirteen-tag ceiling
- **AND** tags not in the supplied list are removed

#### Scenario: Update with no editable fields
- **WHEN** `update_note` is called with only an `id` and no editable fields
- **THEN** the call returns an MCP validation error and performs no write

#### Scenario: Missing or foreign note
- **WHEN** `update_note` is called with a missing id, or with the id of a
  note owned by another user
- **THEN** the call returns not-found and performs no write, and the note's
  content and metadata are not disclosed

#### Scenario: Invalid content or tags
- **WHEN** `update_note` supplies blank content, content over 100,000
  characters, or fourteen normalized unique tags
- **THEN** the call returns an actionable MCP validation error and the
  stored note is unchanged

#### Scenario: Successful update result
- **WHEN** `update_note` succeeds
- **THEN** the result contains the persisted `id`, `type`, `title`,
  normalized `tags`, `contentType`, `public`, timestamps, and an
  authenticated `/my-notes/<id>/details` URL
- **AND** the result does not echo full content or expose internal fields

### Requirement: Opt-in write access and read-only compatibility

Note creation and update SHALL require valid authentication for the MCP resource, both per-user `mcpServer` and `mcpCreateNotes` entitlements, and both `mcp:read` and `mcp:write` scopes. Write scope SHALL be opt-in, not automatically granted to existing read-only connections. Read-only tool discovery SHALL expose `search_entries`, `get_entry`, `list_tags`, and `list_collections` without `create_note` or `update_note`. Read-only calls and existing non-mutating prompts SHALL remain usable without write scope. OAuth resource metadata SHALL advertise both supported scopes without granting them.

#### Scenario: Read-only token
- **WHEN** a user enabled for both toggles connects with a valid `mcp:read` token lacking `mcp:write`
- **THEN** the four read tools remain available and `create_note` and `update_note` are absent from tool discovery
- **AND** directly requesting `create_note` or `update_note` returns an MCP error and performs no write

#### Scenario: Explicitly write-enabled token
- **WHEN** a user enabled for both toggles connects with a valid token containing both scopes
- **THEN** `create_note` and `update_note` are available alongside the existing read tools
- **AND** a valid call can create or update a note for that user

#### Scenario: Invalid authentication
- **WHEN** `/api/mcp` receives a missing, invalid, or wrong-audience token
- **THEN** it returns HTTP 401 with the existing OAuth authentication challenge and performs no write

#### Scenario: Missing endpoint scope or disabled access
- **WHEN** a valid token lacks `mcp:read`, even if it has `mcp:write`, or the user's `mcpServer` access is disabled, even if `mcpCreateNotes` is enabled
- **THEN** the endpoint returns HTTP 403 and performs no write

#### Scenario: MCP credential used against ordinary write routes
- **WHEN** an MCP-only audience token is presented to an ordinary personal REST write endpoint
- **THEN** that endpoint rejects the credential under its existing authorization behavior
- **AND** adding MCP creation does not grant general REST write access

### Requirement: Recommended preview and confirmation

The creation tool's discoverable guidance and connection documentation SHALL
instruct agents to show the draft title, full content, tags, visibility,
reference, copyable fields, any requested collections, and supplied project
context; obtain user confirmation; apply requested revisions; then invoke
creation and present the saved link. The guidance SHALL strongly recommend
at most eight relevant tags where possible, SHALL discourage invented or
unsolicited local metadata, and SHALL tell agents not to place credentials
or other secrets in copyable fields unless the user supplied them for that
purpose. Documentation SHALL explicitly state that preview rendering and
confirmation depend on the agent/client and are not server-enforced.

#### Scenario: Agent discovers creation guidance
- **WHEN** a write-enabled client retrieves tool metadata
- **THEN** the creation description includes preview, confirmation, the
  eight-tag recommendation, and presenting the returned link
- **AND** annotations identify creation as a write operation that is not
  idempotent

#### Scenario: Copyable-field guidance is discoverable
- **WHEN** a write-enabled client retrieves the metadata of `create_note` and
  `update_note`
- **THEN** the descriptions state that copyable fields are part of the
  preview, that a supplied `copyableFields` list replaces the stored list,
  and that secrets are not to be added unless the user supplied them for
  that purpose

#### Scenario: No server draft prerequisite
- **WHEN** an authorized client directly calls `create_note` with valid
  inputs and no draft ID or confirmation token
- **THEN** the server saves the note without requiring an additional
  preview/confirmation endpoint
