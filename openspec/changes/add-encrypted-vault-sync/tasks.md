## 1. Prerequisites

- [ ] 1.1 Implement and archive `add-desktop-encrypted-vault`; verify that
  its specs are in `openspec/specs/` and that validating this change shows no
  notes about missing specs
- [ ] 1.2 Settle the app's name and signature; verify that they are recorded
  in `apps/codever-desktop/README.md`

## 2. API for encrypted notes

- [ ] 2.1 Extend `Note`, add `EncryptedVault`, `EncryptedNoteDeletion` and the
  index script; verify with model tests that existing queries do not return
  the encrypted record
- [ ] 2.2 Add the vault routes for creating, reading, replacing the encrypted
  key and deleting everything; verify with unit and integration tests for the
  scenarios, including HTTP 401, 404 and 409
- [ ] 2.3 Add listing, downloading and uploading notes with revision checks;
  verify with integration tests for parallel and repeated uploads
- [ ] 2.4 Add deleting with deletion records, shared with the existing delete
  route; verify with tests for both routes and for a failure between the two
  steps
- [ ] 2.5 Add the `encryptedSync` toggle and the limits; verify with tests
  that uploads are refused while downloading and deleting still work
- [ ] 2.6 Verify through nginx that a note with the longest allowed content and
  all copyable fields can be uploaded, and that one above 6 MB gives HTTP 413
- [ ] 2.7 Document the routes in `openapi.yaml`; verify that `/api/docs`
  shows them

## 3. Protection in existing features

- [ ] 3.1 Refuse changes to encrypted notes in note updates, partial updates
  and copyable field order, and reserved fields on normal notes; verify with
  an integration test per route
- [ ] 3.2 Refuse sharing links; verify with an integration test
- [ ] 3.3 Mark encrypted notes in MCP results and refuse field updates; verify
  with MCP tool tests, including the collection-only update
- [ ] 3.4 Leave encrypted notes out of the assistant; verify with a unit test
  of the request sent to the AI provider
- [ ] 3.5 Check search, latest notes, pinned, history, favorites, collections
  and export; verify with an integration test that each returns the mark and
  no encrypted data

## 4. Web app

- [ ] 4.1 Add the locked note component to lists, search results and the
  details page; verify with component tests that no content actions are shown
- [ ] 4.2 Block the edit and clone pages and content shortcuts; verify with
  component tests
- [ ] 4.3 Adapt the delete confirmation and the notes export dialog; verify
  with component tests
- [ ] 4.4 Add "Open in desktop app" with the link to get the app next to it,
  the text for devices without a desktop app, and the download page; verify
  with component tests for a Mac, a phone and an iPad, and manually with the
  app installed
- [ ] 4.5 Allow links to encrypted notes in the content of normal notes;
  verify with unit tests that this exact form is kept and that other schemes
  and forms are still removed
- [ ] 4.6 Say on the download page which notes belong in the desktop app, and
  add a short hint to the editor for normal notes; verify with component tests

## 5. Desktop login

- [ ] 5.1 Add the `codever-desktop` client to the realm import and describe
  adding it to an existing realm; verify that its token is accepted by the
  personal API and rejected by MCP
- [ ] 5.2 Add login, encrypted token storage, renewal and sign-out; verify
  with unit tests, and with a test against the local Keycloak
- [ ] 5.3 Limit requests of the main process to the fixed addresses; verify
  with a Playwright test that the app makes no request with sync off, and
  none from the renderer with sync on

## 6. Desktop sync

- [ ] 6.1 Store the last synced revision per note, also in backups; verify
  with unit tests for restoring an old backup
- [ ] 6.2 Implement the comparison from design decision 5; verify with a unit
  test per table row
- [ ] 6.3 Run sync on opening, changes, interval and request, with waiting
  after errors and HTTP 429; verify with unit tests, including interrupted
  uploads
- [ ] 6.4 Check authenticity, IDs and older versions of downloaded notes;
  verify with unit tests with altered data
- [ ] 6.5 Add "Recently deleted" with restoring and the 30-day limit; verify
  with unit and component tests
- [ ] 6.6 Build turning sync on, including the information before the first
  upload and the recovery key setup; verify with component tests
- [ ] 6.7 Build joining on another computer, with and without local notes;
  verify with a test that uses two vault folders
- [ ] 6.8 Build replacing the recovery key, turning sync off and deleting the
  online copy; verify with tests on two vault folders
- [ ] 6.9 Show the sync state, notes that are only local, and problems;
  verify with component tests per state
- [ ] 6.10 Open notes from links, also inside notes of the app; verify with
  tests for valid, unknown and malformed links and for a locked vault
- [ ] 6.11 Update the editor hint for sync on and off; verify with component
  tests
- [ ] 6.12 Add "Copy link" to notes; verify with unit tests that the link has
  only the ID, and that the clipboard is not cleared after copying it

## 7. Beta release

- [ ] 7.1 Test two desktop apps, the web app and the local API together:
  offline edits, conflicts, deletions and joining; verify that both vaults
  have the same notes at the end
- [ ] 7.2 Search the database, API logs and access logs for note content after
  that test; verify that nothing is found
- [ ] 7.3 Run a security review of login, sync and the new routes; verify that
  all serious findings are fixed
- [ ] 7.4 Update the Privacy Policy and the Terms, and add the waiting "Link
  checks" paragraph to the Privacy Policy; verify that the pages show the new
  versions and that existing users are asked to accept
- [ ] 7.5 Include the new collections in the account deletion procedure;
  verify that no data of a deleted test account is left
- [ ] 7.6 Extend the user guide with sync, further computers and a lost
  computer; verify by following it on a second Mac
- [ ] 7.7 Publish the signed beta and enable the first users; verify a full
  sync against production with the own account
