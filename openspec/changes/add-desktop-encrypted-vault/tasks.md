## 1. Project setup

- [ ] 1.1 Create `apps/codever-desktop` with Electron, TypeScript, lint and
  Vitest; verify `npm run lint` and `npm test` pass there
- [ ] 1.2 Add the `codever-vault` project with an empty start page to
  `codever-ui`; verify it and the web app both build
- [ ] 1.3 Load the vault build in Electron through the app protocol with the
  security settings from design decision 6; verify with a Playwright test
  that Node is unavailable and that requests, navigation and new windows are
  blocked
- [ ] 1.4 Add root scripts to start and test the desktop app; verify they
  work from the repository root
- [ ] 1.5 Package an unsigned macOS build; verify that it starts and that
  libsodium works in it

## 2. Vault format and keys

- [ ] 2.1 Implement key derivation, key wrapping and the recovery key; verify
  with unit tests for right and wrong credentials, checksums and rejected
  parameters
- [ ] 2.2 Measure Argon2id on the slowest supported Mac available and set the
  parameters; record the result in `design.md`
- [ ] 2.3 Implement note encryption with authenticated IDs, part, version and
  revision; verify with unit tests that altered or swapped parts fail
- [ ] 2.4 Implement the file store with atomic writes, deletion markers and a
  single running instance; verify with unit tests, including an interrupted
  write and a newer format version
- [ ] 2.5 Document the format in `apps/codever-desktop/docs/vault-format.md`
  with a sample vault; verify a test opens the sample

## 3. Vault access

- [ ] 3.1 Add the validated preload API and vault session in the main
  process; verify with unit tests that note calls fail while locked and that
  invalid input is rejected
- [ ] 3.2 Build setup with passphrase and recovery key check; verify with
  component tests for the setup scenarios
- [ ] 3.3 Build unlock and recovery with a new passphrase; verify with
  component tests, and unit tests that the old passphrase fails
- [ ] 3.4 Build changing the passphrase and replacing the recovery key;
  verify with unit tests for all scenarios of that requirement
- [ ] 3.5 Lock on inactivity, sleep, screen lock, quit and request, with the
  setting for the period; verify with unit tests using simulated events, and
  manually with real sleep

## 4. Notes

- [ ] 4.1 Build the note list and view with the shared rendering code; verify
  with component tests for Markdown, notebooks and copyable fields
- [ ] 4.2 Show remote images as links and open links in the system; verify
  with component tests, and a Playwright test that no request is made
- [ ] 4.3 Build the editor with online note limits and the privacy hint;
  verify with tests for each limit
- [ ] 4.4 Add deleting with confirmation; verify with a test that the record
  has no encrypted parts left
- [ ] 4.5 Add search and the tag filter; verify with unit tests for every
  searched field, and that locking drops the search data
- [ ] 4.6 Add Markdown and notebook import; verify with tests for valid,
  invalid and too large files
- [ ] 4.7 Add encrypted drafts, including on lock and quit; verify with a
  Playwright test that ends the app and recovers the changes
- [ ] 4.8 Clear copied values; verify with unit tests for unchanged and
  changed clipboard content
- [ ] 4.9 Report damaged notes; verify with a test that alters one file and
  opens the others

## 5. Backup and export

- [ ] 5.1 Add encrypted backup and its reminder; verify with unit tests for
  the content, failed writes and reminder dates
- [ ] 5.2 Add restore with complete checking and kept previous files; verify
  with unit tests for new, existing, damaged and wrong-credential cases
- [ ] 5.3 Add the readable export; verify with a test that all fields are
  present and that equal or unusual titles get safe file names

## 6. Release readiness

- [ ] 6.1 Add a Playwright test that sets up a vault, uses notes, drafts and
  search, quits, and searches all app files for the plaintext; verify that it
  finds none
- [ ] 6.2 Check speed with 2,000 notes and 20 large notebooks; verify search
  answers within 200 ms and record the unlock time in the README
- [ ] 6.3 Build and test the vault in CI; verify the workflow passes on a
  pull request
- [ ] 6.4 Run a security review of the key handling, preload API and
  rendering; verify that all serious findings are fixed
- [ ] 6.5 Sign and notarize the Apple silicon and Intel builds; verify that a
  downloaded build opens on another Mac without a warning about an unknown
  developer
- [ ] 6.6 Write the user guide, covering recovery, backups, FileVault and
  what is not protected, and add the app to `AGENTS.md`; verify by following
  the guide from download to restore
