## 1. Project setup

- [x] 1.1 Create `apps/codever-desktop` with Electron, TypeScript, lint and
  Vitest; verify `npm run lint` and `npm test` pass there
- [x] 1.2 Add the `codever-vault` project with an empty start page to
  `codever-ui`; verify it and the web app both build
- [x] 1.3 Load the vault build in Electron through the app protocol with the
  security settings from design decision 6; verify with a Playwright test
  that Node is unavailable and that requests, navigation and new windows are
  blocked
- [x] 1.4 Add root scripts to start and test the desktop app; verify they
  work from the repository root
- [x] 1.5 Package an unsigned macOS build; verify that it starts and that
  libsodium and the Keychain work in it
- [x] 1.6 Create the core module from design decision 10 with a lint rule
  against Electron and Node imports; verify that lint fails for a test import
  and that a core unit test runs without Electron
- [x] 1.7 Protect the packaged app against being started for debugging, as in
  design decision 6 except for the hardened runtime (task 6.5), and add the
  separate test build; verify with a script that tries `ELECTRON_RUN_AS_NODE`,
  `NODE_OPTIONS`, `--inspect`, `--remote-debugging-port` and changed app code
  on the packaged app, and that none of them runs foreign code or opens the
  vault

## 2. Vault format and keys

- [x] 2.1 Implement key derivation, key wrapping and the recovery key; verify
  with unit tests for right and wrong credentials, checksums and rejected
  parameters
- [x] 2.2 Implement the Keychain-protected device copy of the vault key;
  verify with unit tests for a missing, unreadable and removed copy, and that
  no key is saved when the Keychain is unavailable
- [x] 2.3 Measure Argon2id on the slowest supported Mac available and set the
  parameters; record the result in `design.md`
- [x] 2.4 Implement note encryption with authenticated IDs, part, version and
  revision; verify with unit tests that altered or swapped parts fail
- [x] 2.5 Implement the file store with atomic writes, deletion markers and a
  single running instance; verify with unit tests, including an interrupted
  write and a newer format version
- [x] 2.6 Document the format in `apps/codever-desktop/docs/vault-format.md`
  with a sample vault; verify a test opens the sample

## 3. Vault access

- [x] 3.1 Add the validated preload API and vault session in the main
  process; verify with unit tests that note calls fail while closed and that
  invalid input is rejected
- [x] 3.2 Create the vault on first start and open it on later starts without
  a passphrase, and save a new device copy when the key store reports the old
  one as outdated; verify with a Playwright test that restarts the app, and
  a unit test for the outdated copy
- [x] 3.3 Build the passphrase and recovery key setup; verify with component
  tests for its scenarios, including cancelling
- [x] 3.4 Add the optional app lock with its unlock screen; verify with unit
  tests that the device copy is gone while it is on
- [x] 3.5 Build opening with the passphrase or recovery key when the Keychain
  key is missing, and setting a new passphrase after recovery; verify with
  component tests, and unit tests that the old passphrase fails
- [x] 3.6 Build changing the passphrase and replacing the recovery key;
  verify with unit tests for all scenarios of that requirement
- [x] 3.7 With the app lock on, lock on inactivity, sleep, screen lock, quit
  and request, with the setting for the period; verify with unit tests using
  simulated events, also with the app lock off, and manually with real sleep
- [x] 3.8 Add a button to every passphrase field that shows what was typed;
  verify with component tests, also that submitting and leaving the window
  hide it again

## 4. Notes

- [x] 4.1 Build the note list and view with the shared rendering code; verify
  with component tests for Markdown and copyable fields
- [x] 4.2 Show remote images as links and open links in the system; verify
  with component tests, and a Playwright test that no request is made
- [x] 4.3 Build the editor with online note limits and the privacy hint;
  verify with tests for each limit
- [x] 4.4 Add deleting with confirmation; verify with a test that the record
  has no encrypted parts left
- [x] 4.5 Add search and the tag filter; verify with unit tests for every
  searched field, and that locking drops the search data
- [x] 4.6 Add Markdown import; verify with tests for valid, invalid and too
  large files
- [x] 4.7 Add encrypted drafts, including on lock and quit; verify with a
  Playwright test that ends the app and recovers the changes
- [x] 4.8 Clear copied values; verify with unit tests for unchanged and
  changed clipboard content
- [x] 4.9 Report damaged notes; verify with a test that alters one file and
  opens the others
- [x] 4.10 Say in an empty vault which notes belong in it and which in the web
  app; verify with a component test

## 5. Backup and export

- [x] 5.1 Add encrypted backup and its reminder, with passphrase setup before
  the first one; verify with unit tests for the content, failed writes and
  reminder dates, and that the device copy is not included
- [x] 5.2 Add restore with complete checking and kept previous files; verify
  with unit tests for new, existing, damaged and wrong-credential cases, and
  offer it on the screen of a vault that cannot be opened
- [x] 5.3 Add the readable export; verify with a test that all fields are
  present and that equal or unusual titles get safe file names

## 6. Release readiness

- [x] 6.1 Add a Playwright test that sets up a vault, uses notes, drafts and
  search, quits, and searches all app files for the plaintext; verify that it
  finds none
- [x] 6.2 Check speed with 2,000 notes; verify search answers within 200 ms
  and record the opening time in the README
- [x] 6.3 Lint and test the vault in CI on Linux, run the core module's tests on
  Windows, and add a workflow for all macOS checks that is started by hand;
  verify that the checks pass on a pull request
- [x] 6.4 Run a security review of the key handling, preload API and
  rendering; verify that all serious findings are fixed
- [ ] 6.5 Sign and notarize the Apple silicon and Intel builds, with the
  hardened runtime from design decision 6; verify that a
  downloaded build opens on another Mac without a warning about an unknown
  developer, that an updated build still opens the vault from the Keychain,
  that the script from task 1.7, extended by loading a foreign library, passes
  on the signed build, and that the macOS workflow from task 6.3 passes.
  Then update the user guide from task 6.6: remove the preview warning and
  replace building from source with the download; verify by following the new
  install section on another Mac
- [ ] 6.6 Write the user guide, covering which notes belong in the vault, in
  the web app or in a password manager, recovery, backups, FileVault and what
  is not protected with and without the app lock, and add the app to
  `AGENTS.md`; say that turning on the app lock does not protect older copies
  and backups, and that the clipboard history is not cleared; verify by
  following the guide from installation to restore
- [ ] 6.7 Test the signed build from task 6.5 in the App Sandbox of macOS;
  verify that the vault, the Keychain, the single running instance, links,
  import, backup, restore and export work, and that the app cannot read a
  file the user did not pick; record in `design.md` whether it is used, and
  if not, why

- [ ] 6.8 Let someone who did not write the app test its security before the
  public beta, with the signed build from task 6.5; verify that all serious
  findings are fixed

## 7. Findings of the first review

An independent review on 2026-12-28 found these. Each fix has a test that fails
without it.

- [x] 7.1 Report a completed rename as done even if waiting for the disk fails,
  and close the vault if a failed restore leaves none in place; verify with
  tests that let single file operations fail
- [x] 7.2 Never replace a file with a backup that lacks notes, and say what is
  missing when restoring it; verify with a damaged note
- [x] 7.3 Try again after a draft could not be saved, ask before quitting, and
  report it after locking; verify with a Playwright test that quits while the
  folder is not writable
- [x] 7.4 Save the values of copyable fields exactly as entered; verify with
  spaces at both ends
- [x] 7.5 Keep the device key if only drafts are left, and keep drafts and
  settings that the app cannot read; verify with files of a newer version
- [x] 7.6 Take no input while a note is being saved, and treat a note as deleted
  if only its draft could not be removed; verify with component and unit tests
- [x] 7.7 Lock without waiting for a running backup or export; verify with a
  write that does not finish
- [x] 7.8 Ask for the existing passphrase before turning on the app lock; verify
  that a wrong one leaves the lock off
- [x] 7.9 Open links only right after a click or key press that the main process
  received; verify that code in the page cannot open an address by itself
- [x] 7.10 Remove `<style>` from notes; verify that formulas still look right
- [x] 7.11 Let the search for readable text fail if it cannot open a file, start
  before the app and use the real passphrase screens; verify with a file that
  cannot be read
- [x] 7.12 Remove the notebook import from the proposal, and add the "Check for
  updates" menu item from design decision 9; verify that the item opens the
  download page in the browser

## 8. Findings of the second review

An independent review of the fixes on 2026-12-28 found these. Its number of the
finding is in brackets.

- [x] 8.1 Ask before quitting, and warn after locking, if it is not known in
  time whether the latest changes are saved (3); verify with a page that does
  not answer
- [x] 8.2 Do not count a restored backup without all notes as the last backup
  (13); verify that the reminder appears
- [x] 8.3 Make the test of a restore that cannot be undone independent of the
  path separator (14)
- [x] 8.4 Remove notes from the screen before running tasks have finished (4);
  verify with a question of the Keychain that nobody answers

## 9. Findings of the security review

The review for task 6.4 on 2026-12-28 found these in the running test build.
Each fix has a test that fails without it.

- [x] 9.1 End the process of a page that hangs when the vault locks (15); verify
  that its note disappears from the screen
- [x] 9.2 Delete the key copy in replaced vaults when the app lock is turned on
  (16); verify that such a vault still opens with its passphrase
- [x] 9.3 Send all connections of the page to a dead end (17); verify with
  WebRTC and a local server that counts connections
- [x] 9.4 Keep a note inside its own area (18); verify that the buttons of the
  app work while a note tries to cover them
- [x] 9.5 Check the content of decrypted notes (19); verify that a manipulated
  note counts as damaged
- [x] 9.6 Refuse downloads (20); verify with code in the page that starts one
- [x] 9.7 Update DOMPurify and KaTeX to versions without known vulnerabilities;
  verify that formulas look the same

## 10. Findings of the third review

An independent review of the whole app on 2026-12-29 found these. Its number of
the finding is in brackets. Each fix has a test that fails without it, except
10.8.

- [x] 10.1 Treat the app lock as on if its setting is lost, when opening and when
  restoring (H1); verify with a missing and a damaged `device.json`
- [x] 10.2 Ask in a dialog of the main process before turning on the app lock,
  and say in the folder dialog that an export is readable (H2); verify that code
  in the page cannot turn on the lock. Deleting and overwriting notes stay
  without such a question, see design decision 6
- [x] 10.3 Find key copies in replaced vaults with a damaged `vault.json` or no
  passphrase, and name replaced vaults of another origin (M1); verify each case
- [x] 10.4 Refuse unknown note types and a manipulated list of contents in a
  backup (M2); verify that a note above a limit is still restored
- [x] 10.5 Ask before quitting while the files of an export are being deleted
  (M3); verify with a write that does not finish
- [x] 10.6 Offer no editing for notes of the reserved type "notebook", and refuse
  to overwrite them (L1); verify with a component and a unit test
- [x] 10.7 Remove addresses on the web from all other elements and styles (L2);
  verify with SVG, tables, inputs and backgrounds
- [x] 10.8 Do not use the Keychain when starting with a locked vault (L4)
- [x] 10.9 Use the chosen period on the screen for a new passphrase (L3), and
  leave an unfinished restore of a newer version alone (L5); verify both
- [x] 10.10 Clear a value that is still being copied when the vault locks (L6);
  verify with a clipboard that answers late
