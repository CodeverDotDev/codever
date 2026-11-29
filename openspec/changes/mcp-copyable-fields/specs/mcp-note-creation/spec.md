## MODIFIED Requirements

### Requirement: Markdown note creation

The system SHALL expose `create_note` to authorized write-enabled MCP
connections. It SHALL accept nonblank string `title` and `content`, optional
string-array `tags`, optional string `reference`, optional `origin` with
string `location`, `file`, `project`, and `workspace` fields, optional
`copyableFields` as defined by the "Copyable fields over MCP" requirement,
and optional boolean `public`. The note SHALL be saved for the authenticated
user with type `note` and content type `markdown`. Markdown content SHALL be
preserved, including code fences and language labels, and SHALL NOT exceed
100,000 characters. Tags SHALL follow the `entry-tagging-policy` capability.

#### Scenario: Save prose and snippets as one note
- **WHEN** an authorized user supplies a valid title and Markdown containing
  prose and multiple language-labelled code blocks
- **THEN** one Markdown note is persisted for that user with the submitted
  content intact
- **AND** no separate snippet entry is created

#### Scenario: Minimal input
- **WHEN** an authorized user supplies only a valid title and content
- **THEN** the saved note is private with no tags, no copyable fields and no
  inferred reference or origin metadata

#### Scenario: Invalid required content
- **WHEN** title or content is missing, has the wrong type, is blank, or
  content exceeds 100,000 characters
- **THEN** the call returns an MCP validation error and creates no note

#### Scenario: Unsupported creation inputs
- **WHEN** the call supplies a notebook payload, caller-selected content
  type, collection assignment, or other unsupported field
- **THEN** the call returns an MCP validation error and creates no note

### Requirement: Partial note update

The system SHALL expose `update_note` to authorized write-enabled MCP
connections. It SHALL require a valid note `id` and SHALL modify only the
fields explicitly supplied among `title`, `content`, `tags`, `reference`,
`copyableFields`, and `public`; omitted fields SHALL remain unchanged.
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
  fields, reference, and visibility are unchanged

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

### Requirement: Recommended preview and confirmation

The creation tool's discoverable guidance and connection documentation SHALL
instruct agents to show the draft title, full content, tags, visibility,
reference, copyable fields, and supplied project context; obtain user
confirmation; apply requested revisions; then invoke creation and present
the saved link. The guidance SHALL strongly recommend at most eight relevant
tags where possible, SHALL discourage invented or unsolicited local metadata,
and SHALL tell agents not to place credentials or other secrets in copyable
fields unless the user supplied them for that purpose. Documentation SHALL
explicitly state that preview rendering and confirmation depend on the
agent/client and are not server-enforced.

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

## ADDED Requirements

### Requirement: Copyable fields over MCP

`create_note` and `update_note` SHALL accept `copyableFields` as an array of
objects with exactly the string properties `label` and `value`. The fields
SHALL obey the rules of the `copyable-entry-fields` capability: at most ten
fields, a nonblank single-line label of at most 100 characters and a
nonblank single-line value of at most 1,000 characters, surrounding
whitespace trimmed, duplicate labels allowed, and the submitted order
preserved. On `update_note`, a supplied list SHALL replace the stored list
completely and an empty list SHALL remove all copyable fields.

Successful `create_note` and `update_note` results SHALL include the saved
`copyableFields` when the note has at least one. The owner's `get_entry`
result SHALL include `copyableFields` in stored order for notes and for
bookmarks that have at least one field, and SHALL omit the property when
there are none. `search_entries` results SHALL NOT include copyable fields.

Failures SHALL be reported as follows, with no write performed:
- A `copyableFields` value that is not an array, or an item that is not an
  object with only `label` and `value` strings, SHALL return an MCP
  validation error.
- More than ten fields, or a blank, multi-line or too-long label or value,
  SHALL return an MCP tool error with `isError: true` that names the
  offending field position and the rule it breaks.

#### Scenario: Create a note with copyable fields
- **WHEN** an authorized write-enabled user calls `create_note` with a valid
  title, content and `copyableFields`
  `[{ "label": "Related note", "value": "https://…/details" },
  { "label": "Host", "value": "db-1" }]`
- **THEN** the note is saved with both fields in that order
- **AND** the result contains the same `copyableFields`

#### Scenario: Add a field to an existing note
- **WHEN** the owner calls `update_note` with the note's id and a
  `copyableFields` list containing the existing fields plus one new field
- **THEN** the stored list equals the supplied list
- **AND** title, content, tags, reference and visibility are unchanged

#### Scenario: Clear copyable fields
- **WHEN** the owner calls `update_note` with `copyableFields: []`
- **THEN** the note has no copyable fields afterwards
- **AND** the owner's subsequent `get_entry` result has no `copyableFields`

#### Scenario: Omitted list keeps stored fields
- **WHEN** the owner calls `update_note` with only `id` and `title` on a note
  that has copyable fields
- **THEN** the stored copyable fields and their order are unchanged

#### Scenario: Read copyable fields of a note or bookmark
- **WHEN** the owner calls `get_entry` for a note or a bookmark that has
  copyable fields
- **THEN** the result contains `copyableFields` with every label and value in
  stored order

#### Scenario: Search results stay concise
- **WHEN** the owner calls `search_entries` and a matching entry has copyable
  fields
- **THEN** the result for that entry contains no `copyableFields` property

#### Scenario: Malformed copyable fields
- **WHEN** `create_note` or `update_note` supplies `copyableFields` as a
  string, or an item with a missing `value` or an extra property
- **THEN** the call returns an MCP validation error and no note is created
  or changed

#### Scenario: Copyable field breaks a rule
- **WHEN** `create_note` or `update_note` supplies eleven fields, or a field
  whose value contains a line break or exceeds 1,000 characters
- **THEN** the call returns an MCP tool error with `isError: true` naming the
  field position and rule
- **AND** no note is created or changed

#### Scenario: Another user's note
- **WHEN** a user calls `update_note` with `copyableFields` for a note owned
  by another user
- **THEN** the call returns not-found and the other user's fields are neither
  changed nor disclosed
