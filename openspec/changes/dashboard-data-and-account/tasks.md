## 0. Prerequisite

- [x] 0.1 Start from a branch that contains the `terms-acceptance` change
      (merged into `master`, or a branch from `feat/terms-acceptance`).
      Verify `TermsAcceptanceService`, `LEGAL_CONTACT_EMAIL` and the
      `/privacy-policy` page exist in `apps/codever-ui`.

## 1. Notes export dialog

- [x] 1.1 Add `ExportNotesDialogComponent` in `shared/dialog`, opened with
      `{ userId }`: fetches all notes on open, shows a preparing state,
      enables "Download" and "View in browser" when loaded, shows the
      error text on failure, keeps the notebook notice, names the file
      `codever_notes_<ISO time>.json`, revokes the blob URL on close.
      Verify with a Vitest spec for loading, ready, error and the file
      name.
- [x] 1.2 Remove `BackupBookmarksDialogComponent` and its spec once nothing
      uses it. Verify with `npm run build` in `apps/codever-ui`.

## 2. Shared service

- [x] 2.1 Add `DataPortabilityService` in `core/user` with
      `openBookmarksExport`, `openNotesExport` and `openBookmarksImport`;
      move the post-import history and latest-bookmarks updates from
      `UserBookmarksComponent` into it. Verify with a Vitest spec: each
      method opens its dialog with `{ userId }`; an import with created
      bookmarks updates both stores; closing without import does not.
- [x] 2.2 Make `UserBookmarksComponent` and `MyNotesComponent` call the
      service; `/dashboard/notes` uses the new notes dialog. Verify with
      their Vitest specs and by exporting from both section pages.

## 3. Account deletion request dialog

- [x] 3.1 Add `DeleteAccountRequestDialogComponent` in `shared/dialog` with
      the texts from the spec, the contact address as text with "Copy
      address", links to export bookmarks and notes, "Send request" and
      "Cancel". Verify with a Vitest spec: the `mailto:` URL has the
      contact address, the encoded subject and the username in the body;
      "Cancel" closes; no HTTP request is made.

## 4. Dashboard tile

- [x] 4.1 Change the landing grid to two columns (`row-cols-md-2`) and add
      the "Your data & account" card with the "Export & import" and
      "Account" sections; leave the "Your content" links unchanged.
      Verify with the dashboard Vitest spec: four groups, seven section
      links, three action buttons.
- [x] 4.2 Wire the buttons to `DataPortabilityService` and "Delete my
      account…" to the new dialog, using the user ID and username from
      `UserInfoStore`. Verify in the spec that each button opens its
      dialog.
- [x] 4.3 Show the Terms status from `TermsAcceptanceService.getStatus()`
      with links to `/terms-and-conditions` and `/privacy-policy`; on error
      show only the links. Verify with spec cases for accepted and error.
- [x] 4.4 Add "Export bookmarks" and "Export notes" to the Terms
      acceptance dialog with the short text from the spec, calling
      `DataPortabilityService`; no import. Verify with the dialog's Vitest
      spec: both buttons open their export dialog with the user ID, the
      acceptance dialog stays open, and there is no import control.

## 5. Verification

- [x] 5.1 `npm test` and `npm run lint` in `apps/codever-ui`.
- [x] 5.2 Re-read the Privacy Policy retention table and contact section
      and confirm the deletion dialog texts match.
- [x] 5.3 Manual check in the browser: the dashboard on a wide and a
      narrow screen; export bookmarks (JSON and HTML) and notes from the
      dashboard and the section pages; import bookmarks from the
      dashboard and see them in History; the Terms status; "Delete my
      account…" opens an email with the right address, subject and
      username; as a user who has not accepted the current Terms, export
      bookmarks and notes from the acceptance dialog, then decline.
