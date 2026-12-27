## ADDED Requirements

### Requirement: Encrypted notes stay closed over MCP

`search_entries` and `get_entry` SHALL return an encrypted note of the user
with its title, tags, dates and `encrypted: true`, without content or an
excerpt. `update_note` SHALL refuse to change its fields with a tool error
that says the note can be edited only in the desktop app. Adding it to
collections SHALL stay possible. `create_note` SHALL NOT be able to create
encrypted notes.

#### Scenario: Encrypted note is requested
- **WHEN** an MCP client calls `get_entry` for an encrypted note
- **THEN** the result has the title, tags and `encrypted: true`, and no
  content or encrypted data

#### Scenario: Encrypted note is updated
- **WHEN** an MCP client calls `update_note` with new content for an
  encrypted note
- **THEN** the result is a tool error and the note is unchanged

#### Scenario: Only collections are added
- **WHEN** `update_note` has only `addToCollectionIds` for an encrypted note
- **THEN** the note is added to the user's listed collections
