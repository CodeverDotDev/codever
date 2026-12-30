## ADDED Requirements

### Requirement: Restored annotations

When a bookmark in the file is restored, the system SHALL also restore its
`annotations` for the new bookmark, owned by `:userId`, each with a new id.
Only `quote`, `prefix`, `suffix`, `comment`, `createdAt` and `updatedAt` SHALL
be read. The limits for new annotations SHALL apply, and dates SHALL follow
the rules for bookmark dates. An annotation outside the limits SHALL be
skipped without stopping the restore of its bookmark or other annotations. A
bookmark skipped as a duplicate or as invalid SHALL NOT have its annotations
restored, and existing annotations SHALL NOT change.

#### Scenario: Move annotated bookmarks to a new account
- **WHEN** a user restores a file with an annotated bookmark they do not have
- **THEN** the bookmark is created with the annotations and their dates

#### Scenario: Bookmark already saved
- **WHEN** the file has annotations for a URL the user already bookmarked
- **THEN** the bookmark counts as a duplicate
- **AND** no annotation is added to the existing bookmark

#### Scenario: File without annotations
- **WHEN** the file was exported before annotations existed
- **THEN** its bookmarks are restored as before

#### Scenario: One invalid annotation
- **WHEN** a bookmark in the file has a valid annotation and one without a
  quote
- **THEN** the bookmark and the valid annotation are restored

## MODIFIED Requirements

### Requirement: Restored fields

The system SHALL restore only these fields from each bookmark in the
file: `name`, `location`, `description`, `tags`, `copyableFields`,
`sourceCodeURL`, `publishedOn`, `language`, `youtubeVideoId`,
`stackoverflowQuestionId`, `public` (see visibility), `createdAt` and
`updatedAt` (see dates). `annotations` SHALL be restored as described in
"Restored annotations". All other fields, including `likeCount`,
`shareableId` and `descriptionHtml`, SHALL be ignored. The like count
SHALL start at 0 and the rendered description SHALL be generated from
`description`. Tags and copyable fields SHALL be normalised and
validated as when a bookmark is created in Codever.

#### Scenario: Popular bookmark restored

- **WHEN** a bookmark in the file has `likeCount: 42`
- **THEN** the restored bookmark has a like count of 0

#### Scenario: Description restored

- **WHEN** a bookmark in the file has `description: "**fast** parser"`
  and no `descriptionHtml`
- **THEN** the restored bookmark shows the description rendered from
  that Markdown
