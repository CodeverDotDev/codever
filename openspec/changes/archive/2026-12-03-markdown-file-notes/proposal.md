# Proposal

## Why

Users keep notes as `.md` files (READMEs, docs, knowledge bases) and today
must copy-paste them into the note editor, losing the title/tags declared in
YAML front matter and any record of which file the note came from. Jupyter
notebooks can already be uploaded; Markdown files, the more common case, cannot.

## What Changes

- Add a "Upload Markdown file (.md)" action to the note editor
  (create, edit, clone). The file's text fills the regular, editable Markdown
  content; the note's `content` stays the single source of truth and no raw
  copy of the file is stored.
- Keep optional YAML front matter in the note content (editable, included in
  downloads) and read it once on upload: `title` fills an empty form title and
  `tags` are merged with existing tags under the existing tagging policy.
  Malformed front matter is imported unchanged with a notice.
- Hide a leading front matter block when any markdown note is rendered
  (details, preview, lists, public and shared views); it stays visible in the
  editor. Other Markdown rendering (e.g. the assistant chat) is unaffected.
- Uploading into a non-empty editor asks for confirmation, then replaces the
  content.
- Files whose full text exceeds the existing 100,000-character note content
  limit are rejected with a clear message; the limit itself does not change.
- Warn (non-blocking) when the file contains relative image or link
  references, which will not resolve inside Codever.
- Store the uploaded file name as optional, clearable note metadata
  (`sourceFileName`). Show it as the file in the existing read-only Source
  context on note details (not as a copyable field) and use it as the
  download name. Notebook uploads record their file name the same way.
- Add a "Download as .md" action on markdown note details, named from
  `sourceFileName` or, when absent, from the note title.

## Capabilities

### New Capabilities

- `markdown-file-notes`: Importing a Markdown file into a note (front matter
  mapping, size handling, replace confirmation, relative-reference warning),
  hiding front matter when markdown notes are rendered, recording and clearing
  its source file name, and downloading a markdown note as a `.md` file.

### Modified Capabilities

- `jupyter-notebook-notes`: the notebook download file name SHALL prefer the
  recorded source file name over the note title, and notebook uploads SHALL
  record their source file name.
- `copyable-entry-fields`: the read-only Source context SHALL display the
  source file name as the file, preferred over the source metadata file, and
  never as an editable copyable field.

## Impact

- **Apps**: both `codever-api` and `codever-ui`.
- **Routes**: personal (authenticated) note create/update routes under
  `/api/personal/users/:userId/notes` accept and return the new optional
  `sourceFileName`; public note reads and shared-link reads return it. No new
  endpoints; auth (`keycloak.protect()` + `UserIdValidator`) is unchanged.
- **Mongoose models**: `Note` gains an optional `sourceFileName: String`.
  Existing documents need no migration.
- **Validation**: `sourceFileName` is optional, string, bounded length;
  invalid values fail with `ValidationError` (HTTP 400).
- **MCP note creation**: unchanged; `sourceFileName` is not an accepted MCP
  input.
- **OpenAPI**: `apps/codever-api/docs/openapi/openapi.yaml` note schema gains
  `sourceFileName`.
- **Dependencies**: a small front-matter/YAML parser in `codever-ui` (e.g.
  `js-yaml`, already present transitively) or a minimal in-house parser;
  no new API dependencies.
