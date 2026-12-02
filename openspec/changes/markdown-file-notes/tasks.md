# Tasks

## 1. API: `sourceFileName` field

- [ ] 1.1 Add optional `sourceFileName: String` to `model/note.js`; verify
      existing `personal-notes.service.test.js` still passes (`npm test`).
- [ ] 1.2 Validate `sourceFileName` in `note-input.validator.js` (string,
      max 255, empty/null allowed to clear; otherwise `ValidationError`);
      verify with new cases in `note-input.validator.test.js`.
- [ ] 1.3 In `updateNote`, `$unset` `sourceFileName` when sent empty/null;
      verify with a unit test in `personal-notes.service.test.js` asserting
      the update document.
- [ ] 1.4 Add `sourceFileName` to `NOTE_FIELDS` in
      `shared-resource.mapper.js`; verify in `shared-resource.mapper.test.js`.
- [ ] 1.5 Confirm MCP note creation still rejects `sourceFileName`; verify
      by adding it to the forbidden-field list in `mcp.server.test.js`.
- [ ] 1.6 Document `sourceFileName` in `docs/openapi/openapi.yaml`; verify
      the spec loads at `/api/docs` without errors.
- [ ] 1.7 Integration test: create with `sourceFileName`, read via personal,
      public and shared-link routes, clear on update, reject 256 chars with
      400; verify with `npm run test:integration`.

## 2. UI: Markdown import helper

- [ ] 2.1 Add `js-yaml` (+ `@types/js-yaml`) as a direct `codever-ui`
      dependency; verify `npm run build` succeeds.
- [ ] 2.2 Implement pure `shared/markdown-import/markdown-import.ts`
      (`splitFrontMatter`, read-only `parseMarkdownFile`: title/tags
      extraction, list or CSV tags, malformed handling, relative-reference
      detection; input text never modified); verify with a Vitest spec
      covering every scenario in the `markdown-file-notes` front matter and
      relative-reference requirements.

## 3. UI: Note editor upload and source name

- [ ] 3.1 Add `sourceFileName?: string` to `core/model/note.ts`; verify
      `ng lint` and build pass.
- [ ] 3.2 Add the "Upload Markdown file (.md)" action next to the notebook
      upload in `note-editor.component.html`; verify it appears in create,
      edit and clone views in a component spec.
- [ ] 3.3 Implement the upload flow (extension check, 100k limit on the full
      text, replace confirmation, content = full text including front
      matter, title/tag merge via `mergeFormTags`, leave notebook mode,
      notices); verify with `note-editor` Vitest specs for accept (front
      matter kept in content), reject-extension, oversized, cancel and
      over-13-tags cases.
- [ ] 3.4 Show a clearable "Source" chip bound to `sourceFileName` and send
      it on save; verify with a spec that clearing sends an empty value.
- [ ] 3.5 Make notebook upload set `sourceFileName` and notebook removal
      clear it; label existing notebooks with `sourceFileName` when present;
      verify with editor specs.
- [ ] 3.6 Include `sourceFileName` in the change-tracking and draft
      snapshots and in clone; verify the unsaved-changes guard triggers on
      clearing it and that draft restore keeps it (existing draft specs).

## 4. UI: Note details

- [ ] 4.1 In `entry-copyable-info.component.ts`, build the Source context
      "File name" from `sourceFileName` when set, otherwise from
      `origin.file` (pass `sourceFileName` in from note details); verify in
      `copyable-fields.spec.ts` for upload-only, origin-only, both
      (`sourceFileName` wins, project kept) and neither cases, and that the
      copyable fields stay unchanged.
- [ ] 4.2 Extract a shared text-download helper and add `downloadMarkdown()`
      (`text/markdown`, name from sanitized `sourceFileName` or title +
      `.md`), offered only for markdown notes in details; verify with specs
      mirroring the existing notebook download tests.
- [ ] 4.3 Make `downloadNotebook()` prefer `sourceFileName`; verify the
      existing and new notebook download specs pass.
- [ ] 4.4 Hide leading valid front matter in `note-content.component` before
      `md2html` (leave the `md2html` pipe unchanged); verify with specs for
      the hidden, no-front-matter, and malformed cases, and with an
      unchanged `md2html` pipe spec.

## 5. Integration checks

- [ ] 5.1 Manual end-to-end check against local Docker: upload a `.md` with
      front matter and a relative image, save, confirm the details view
      hides the front matter and the editor shows it, download and compare
      with the original, clear the source, and confirm that behavior matches
      the specs.
- [ ] 5.2 Run `npm run -s openspec -- validate markdown-file-notes --strict`
      and confirm it passes.

## Workflow follow-up

- Sync specs and archive the change after review.
