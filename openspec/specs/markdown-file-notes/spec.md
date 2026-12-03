# markdown-file-notes Specification

## Purpose

Lets users bring existing Markdown files into Codever notes and take markdown
notes back out as `.md` files, while remembering which file a note came from.

## Requirements

### Requirement: Upload a Markdown file into the note editor

When creating, editing, or cloning a note, the user SHALL be able to select a
file with a `.md` or `.markdown` extension. The file's text SHALL become the
note's editable Markdown content, and the note SHALL be saved as a markdown
note. No copy of the file other than the note content SHALL be stored.

#### Scenario: Markdown file fills the editor
- **WHEN** the user selects a valid `.md` file in an empty note editor
- **THEN** the editor content shows the file's full text, including any front
  matter, the content remains editable, and the preview renders it as Markdown

#### Scenario: Non-Markdown file is rejected
- **WHEN** the user selects a file whose extension is not `.md` or
  `.markdown` through the Markdown upload action
- **THEN** the system shows an error and the editor content is unchanged

#### Scenario: Saved note is a markdown note
- **WHEN** the user saves a note whose content came from an uploaded file
- **THEN** the note is stored with content type `markdown` and its content
  equals the editor content at save time

### Requirement: Confirm before replacing existing content

When the editor already contains content, uploading a Markdown file SHALL ask
the user to confirm, and on confirmation SHALL replace the existing content.

#### Scenario: User confirms replacement
- **WHEN** the editor has content and the user uploads a `.md` file and
  confirms
- **THEN** the existing content is replaced by the file's content

#### Scenario: User cancels replacement
- **WHEN** the editor has content and the user uploads a `.md` file and
  cancels
- **THEN** the editor content, title, tags, and source file name are unchanged

### Requirement: Map YAML front matter to note fields

A YAML front matter block at the very start of the file SHALL be kept in the
content unchanged. On upload, its `title` SHALL fill the note title only when
the title is empty, and its `tags` (list or comma-separated string) SHALL be
merged into the note's tags following the entry tagging policy. Later form
edits SHALL NOT rewrite the front matter.

#### Scenario: Front matter title fills an empty title
- **WHEN** the uploaded file's front matter has `title: My Doc` and the note
  title is empty
- **THEN** the note title becomes `My Doc` and the front matter remains at the
  start of the content

#### Scenario: Existing title is preserved
- **WHEN** the note already has a title and the front matter has a `title`
- **THEN** the note title is unchanged

#### Scenario: Front matter tags are merged
- **WHEN** the note has tags `[a]` and the front matter has `tags: [A, b]`
- **THEN** the note tags become `[a, b]` after normalization

#### Scenario: Merged tags exceed the maximum
- **WHEN** merging front matter tags results in more than thirteen unique tags
- **THEN** all tags are kept, the form shows the tag-limit validation error,
  and saving is blocked until the user corrects the selection

#### Scenario: Title falls back to the file name
- **WHEN** the note title is empty and the file has no front matter `title`
- **THEN** the note title becomes the file name without its extension

#### Scenario: Form edits do not rewrite front matter
- **WHEN** after uploading, the user changes the note's title or tags in the
  form and saves
- **THEN** the front matter text in the content is unchanged

### Requirement: Hide front matter when rendering markdown notes

When a markdown note is rendered (details, preview, lists, public and shared
views), a valid YAML front matter block at the very start of its content SHALL
NOT be displayed. The stored content, editor, and downloads SHALL keep it.
Other Markdown rendering SHALL be unaffected.

#### Scenario: Rendered note hides front matter
- **WHEN** a markdown note whose content starts with a valid front matter
  block is rendered
- **THEN** only the content after the front matter is displayed

#### Scenario: Editor still shows front matter
- **WHEN** the user edits a note whose content starts with front matter
- **THEN** the editor shows the full content including the front matter

#### Scenario: Notes without front matter render as before
- **WHEN** a markdown note whose content does not start with a valid front
  matter block is rendered
- **THEN** it renders exactly as before this change

#### Scenario: Non-note Markdown is unaffected
- **WHEN** Markdown outside of notes (e.g. assistant messages) starts with a
  front matter block
- **THEN** it renders as before this change

### Requirement: Malformed front matter is reported

If the file starts with a front matter block that cannot be parsed, the system
SHALL import the file's full text as content, SHALL NOT change title or tags
from it, and SHALL show a non-blocking notice.

#### Scenario: Invalid YAML front matter
- **WHEN** the uploaded file starts with a front matter block containing
  invalid YAML
- **THEN** the full file text becomes the content, title and tags are not
  changed from it, a notice explains the front matter was not applied, and
  the block is rendered as ordinary Markdown

### Requirement: Enforce the note content size limit on upload

The uploaded file's full text, including front matter, SHALL be subject to the
same maximum length as typed markdown note content (100,000 characters).
Larger files SHALL be rejected without changing the editor.

#### Scenario: Oversized file is rejected
- **WHEN** the user uploads a `.md` file whose full text exceeds 100,000
  characters
- **THEN** the system shows a message naming the limit and the editor content,
  title, tags, and source file name are unchanged

#### Scenario: API rejects oversized content
- **WHEN** a personal note create or update request has markdown content
  longer than 100,000 characters
- **THEN** the request fails with `ValidationError` (HTTP 400), as today

### Requirement: Warn about relative references

When the uploaded content contains relative image or link targets, the system
SHALL show a non-blocking warning that they will not resolve, and SHALL import
the content unchanged.

#### Scenario: Relative image in uploaded file
- **WHEN** the uploaded file contains `![diagram](./img/diagram.png)`
- **THEN** the content is imported unchanged and a warning about unresolved
  relative references is shown

#### Scenario: Absolute references only
- **WHEN** the uploaded file contains only absolute `http(s)` links and images
- **THEN** no relative-reference warning is shown

### Requirement: Record the source file name

A note SHALL support an optional source file name. Uploading a file SHALL set
it to the uploaded file's name; the user SHALL be able to clear it. Editing
the content SHALL NOT clear it. Cloning a note SHALL copy it.

#### Scenario: Upload records the file name
- **WHEN** the user uploads `README.md` and saves the note
- **THEN** the saved note's source file name is `README.md`

#### Scenario: User clears the source file name
- **WHEN** the user removes the source file name in the editor and saves
- **THEN** the saved note has no source file name and its content is unchanged

#### Scenario: Content edits keep the source file name
- **WHEN** the user edits the content of a note that has a source file name
  and saves
- **THEN** the source file name is unchanged

### Requirement: Source file name in the notes API

Personal note create and update SHALL accept an optional `sourceFileName`
string of at most 255 characters, and note reads (personal, public, shared
link, personal export) SHALL return it when set.

#### Scenario: Create with source file name
- **WHEN** an authenticated user creates a note with
  `sourceFileName: "README.md"`
- **THEN** the response and later reads include `sourceFileName: "README.md"`

#### Scenario: Invalid source file name
- **WHEN** a personal note create or update request has a `sourceFileName`
  that is not a string or is longer than 255 characters
- **THEN** the request fails with `ValidationError` (HTTP 400) and nothing is
  written

#### Scenario: Notes without a source file name
- **WHEN** a note created before this change is read
- **THEN** it is returned without `sourceFileName` and behaves as before

### Requirement: Show the source file name on note details

Note details SHALL display the source file name in the read-only Source
context section when the note has one, and SHALL NOT add it to the note's
copyable fields.

#### Scenario: Note with a source file name
- **WHEN** a user views the details of a note whose source file name is
  `README.md`
- **THEN** `README.md` is shown as the file in Source context and the note's
  copyable fields are unchanged

#### Scenario: Note without a source file name
- **WHEN** a user views the details of a note without a source file name or
  other source metadata
- **THEN** no Source context section is shown

### Requirement: Download a markdown note as a .md file

Note details for a markdown note SHALL offer a download action that saves the
note content as a `.md` file with media type `text/markdown`. The file name
SHALL be the source file name when set, otherwise the note title with a `.md`
extension. The action SHALL be available to anyone who can view the details.

#### Scenario: Download uses the source file name
- **WHEN** a user downloads a markdown note whose source file name is
  `README.md`
- **THEN** a file named `README.md` containing the full note content,
  including any front matter, is saved

#### Scenario: Download falls back to the title
- **WHEN** a user downloads a markdown note without a source file name titled
  `My Doc`
- **THEN** a file named from `My Doc` with a `.md` extension is saved

#### Scenario: Not offered for notebook notes or lists
- **WHEN** a note is a notebook note, or is shown in a list or summary view
- **THEN** no Markdown download action is presented
