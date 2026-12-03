# Spec Delta

## MODIFIED Requirements

### Requirement: Read-only source context

When a note contains available structured source metadata, the web UI SHALL display a separate read-only Source context section. The section SHALL display the file name and project when available, SHALL omit absent values, and SHALL not treat source context as editable Copyable fields. Source context values SHALL be copyable individually by copying the value only. The displayed file name SHALL be the note's source file name when set, otherwise the file name from its source metadata.

#### Scenario: Display source context
- **WHEN** a note has source metadata containing a file path and project
- **THEN** the UI displays the file name and project in Source context
- **AND** the full local path and workspace are not displayed by default
- **AND** neither displayed value appears as an editable copyable-field row

#### Scenario: No source context
- **WHEN** a note has no file or project source metadata
- **THEN** the Source context section is not rendered

#### Scenario: Source file name is shown as the file
- **WHEN** a note has a source file name `README.md` and no other source
  metadata
- **THEN** Source context displays `README.md` as the file
- **AND** it does not appear as an editable copyable-field row

#### Scenario: Source file name preferred over source metadata file
- **WHEN** a note has a source file name `README.md` and source metadata with
  file path `src/app/notes.ts` and project `codever`
- **THEN** Source context displays `README.md` as the file and `codever` as
  the project
