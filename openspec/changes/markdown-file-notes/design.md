# Design

## Context

See proposal.md (Why) and the specs for required behavior.

- The note editor (`note-editor.component.ts`) already uploads `.ipynb`
  files with `FileReader`, switching to a notebook mode that stores raw JSON
  in `notebookContent`. When an existing notebook is edited, the file name is
  rebuilt as `title + '.ipynb'` because the real name isn't stored.
- Markdown content is plain `content` (max 100,000 chars, enforced in
  `note-input.validator.js` and the editor's `maxNumberOfCharacters`).
- `note-details.component.ts` has `downloadNotebook()` / `notebookFilename()`
  using a Blob + anchor download.
- Tag merging and normalization live in `shared/tags/tag-policy.ts`
  (`normalizeTags`, `mergeFormTags`).
- The `Note` schema has `origin.file`, which the IDE extension fills with the
  path of the code file a note was captured from.
- Shared-link reads go through `shared-resource.mapper.js` (`NOTE_FIELDS`
  whitelist); the personal export excludes only `notebookContent`.

## Goals / Non-Goals

**Goals:**
- Markdown import is client-side only; the API sees an ordinary markdown note
  plus one optional metadata field.
- One file-name field shared by markdown and notebook notes.

**Non-Goals:**
- Storing the raw `.md` file, syncing with it, or detecting divergence.
- Rewriting or uploading relative images.
- Writing front matter back into downloaded `.md` files.
- Accepting `sourceFileName` through MCP note creation.
- Drag-and-drop or multi-file import.

## Decisions

### D1: New `sourceFileName` field, not `origin.file`

Add `sourceFileName: String` to the `Note` schema. `origin.file` holds IDE
code-file paths (e.g. `src/app.ts`) for notes *about* that file; reusing it
would make the download name for those notes wrong and mix two meanings.
Alternative: `origin.file` with a discriminator — rejected as more coupling
for no gain.

### D2: Content is the source of truth; no raw copy

The uploaded full text, front matter included, goes into the existing
`content` control. Downloads therefore round-trip the file. Alternative "store
raw file like `notebookContent`" — rejected: duplicates data, creates file
vs. content drift, and adds export/share size. Alternative "strip front
matter on upload" — rejected by the user: it loses metadata on download.

### D3: Front matter parsing in the UI with `js-yaml`

A small pure helper (`shared/markdown-import/markdown-import.ts`) exposes:
- `splitFrontMatter(text)` -> `{ frontMatter?, body }`, which recognizes a
  block only when the text starts with `---` on the first line and a closing
  `---` (or `...`) line follows.
- `parseMarkdownFile(fileName, text)` ->
  `{ title?, tags[], frontMatterError?, hasRelativeRefs }`. It never
  modifies the text; the caller stores the full text as content.
- Parse with `js-yaml` `load` using the safe default schema; add `js-yaml` as
  a direct `codever-ui` dependency (it's already present transitively).
  Alternative: hand-rolled `key: value` parser — rejected because tags often
  use YAML lists and edge cases add up quickly.
- `tags` accepts a YAML list or a comma-separated string; non-string items
  are ignored. The editor merges them through `mergeFormTags`, so the
  13-tag ceiling and normalization from `entry-tagging-policy` apply as is.
- Title precedence: existing form title > front matter `title` > file name
  without extension. Mapping happens once at upload; later form edits do not
  rewrite the front matter (no two-way sync).
- Relative-reference detection: a regex over Markdown link/image targets and
  `<img src>` that flags targets without a scheme (`http:`, `https:`,
  `mailto:`, `data:`), not starting with `#` or `/`.

Keeping this a pure function makes it easy to unit test with Vitest, without
the component.

### D4: Editor flow

```
 select .md --> extension ok? --no--> error, stop
                    |
                   yes
                    v
              read text (FileReader)
                    v
       full text > 100k? --yes--> error, stop
                    |
                    no
                    v
              parse (D3, read-only)
                    v
         editor has content? --yes--> confirm --cancel--> stop
                    |                     |
                    no                    ok
                    +---------------------+
                    v
   set content = full text, merge tags, maybe title,
   sourceFileName = file.name; leave notebook mode if active;
   show notices (front matter, relative refs)
```

- The upload sits next to the existing notebook upload button, using
  `accept=".md,.markdown,text/markdown"`.
- In the editor only, a small "Source: README.md (x)" chip shows
  `sourceFileName` and clears it. Note details uses Source context (D9).
- Notebook upload sets `sourceFileName = file.name`; "remove notebook" clears
  it. When an existing notebook note is edited, the label uses
  `note.sourceFileName ?? title + '.ipynb'`.
- `sourceFileName` is part of the editor's change-tracking snapshot and the
  create-draft snapshot (a small string), so clearing it counts as an unsaved
  change and survives draft recovery.
- Clone copies `sourceFileName` together with the other note fields.

### D5: API layering (Router -> Service -> Model)

- Model: add an optional `sourceFileName` to `model/note.js`.
- Validation: `note-input.validator.js` checks that `sourceFileName`, when
  present, is a string of at most 255 characters, otherwise it throws
  `ValidationError` (400). Empty string or `null` on update clears it.
- Service: create and update already persist the validated body. Update must
  `$unset` `sourceFileName` when the client sends it cleared, so that stale
  values don't remain.
- Shared links: add `sourceFileName` to `NOTE_FIELDS` in
  `shared-resource.mapper.js`.
- No router changes. Auth is unchanged: personal routes keep
  `keycloak.protect()` + `UserIdValidator.validateUserId`.
- OpenAPI: add `sourceFileName` to the Note schema.
- MCP: the MCP input schema already rejects unknown note fields, so it stays
  unchanged.

### D6: Downloads on note details

Generalize the existing helper into a shared `downloadText(content, type,
fileName)` used by `downloadNotebook()` and a new `downloadMarkdown()`
(`text/markdown;charset=utf-8`). File name: sanitized `sourceFileName` when
set (ensuring `.md` / `.ipynb` extension matches the note type), otherwise the
sanitized title plus the extension. Offered only in the details view, the same
way as the notebook download.

### D7: Hide front matter in note rendering only

All note rendering (details, preview, lists, hot-keys dialog, public and
shared views) goes through `note-content.component`, which pipes
`note.content` into `md2html`. Strip the leading block there with
`splitFrontMatter(content).body` (e.g. a small `stripFrontMatter` pipe or
computed property) before `md2html`.
- Not in `md2html` itself: that pipe also renders assistant messages and
  must stay generic.
- Applies to every markdown note, not only uploaded ones, so notes created
  via the API or MCP that start with front matter render consistently.
- Only a block that parses as YAML is hidden; malformed blocks render as
  ordinary Markdown, which matches the import notice.
- The editor textarea, saved content, search index, and downloads keep the
  full text.

```
 content --> splitFrontMatter --> body --> md2html --> DOMPurify --> view
    |
    +--> editor / API / download (unchanged, full text)
```

### D8: Caching

No new GET endpoints. Note GETs cached by `HttpClientLocalStorageService`
gain only a new optional field; existing cache keys and `isSensitive` flags
stay as they are. Cached entries without the field render as "no source".

### D9: Source file name in Source context, not copyable fields

`entry-copyable-info.component.ts` already renders a read-only "Source
context" section from `origin` (file name + project). Note details passes
`sourceFileName` to it as well, and the "File name" row uses `sourceFileName`
when set, otherwise the last segment of `origin.file`. The project still
comes from `origin.project`.
- Not a copyable field: copyable fields are user-edited label/value pairs
  without meaning attached (duplicates allowed, reorderable, capped in
  number). The download name needs one dependable value, and
  `copyable-entry-fields` already keeps source metadata separate.
- `sourceFileName` wins over `origin.file` because the user chose it
  explicitly (upload) and it matches the download name.

## Risks / Trade-offs

- [Source name implies the content matches the file] -> show it as
  "Source", not "File", and let users clear it. Downloads use the current
  content.
- [`js-yaml` adds bundle weight] -> it's loaded only in the lazy notes
  module, and its size is small compared with the existing editor
  dependencies.
- [Front matter keys other than title/tags aren't mapped] -> they stay in the
  content and are hidden only when rendered, so nothing is lost.
- [Front matter and form title/tags can drift apart after edits] -> accepted;
  mapping is one-time and documented as such. The form fields are what
  Codever uses for search filters and display.
- [Existing notes that start with a valid `---` YAML block now render
  differently] -> this is rare and intended. Only YAML-valid blocks at the very
  start are hidden.
- [Relative-ref regex false positives/negatives] -> the warning doesn't block
  anything, so a miss costs only a missing hint.
- [A user-supplied file name appears in the UI and in download names] ->
  render it as text only (Angular interpolation) and sanitize it for
  downloads.

## Migration Plan

Additive only: existing notes simply have no `sourceFileName`, and no data
migration is needed. Deploy the API before the UI, because older APIs would
ignore the field. To roll back, revert the UI and API; stored values become
inert.

## Open Questions

- Exact wording of the editor's "Source" chip (cosmetic).
