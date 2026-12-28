## Why

Notes in the desktop vault exist on one computer only and are missing from
Codever's search. Syncing them encrypted makes them available on the user's
other computers and findable next to bookmarks and normal notes, while
Codever still cannot read them. This is what sets the vault apart from other
encrypted note apps, and what a later subscription could pay for.

## What Changes

- Let users connect the desktop app to their Codever account, through a login
  in the system browser. Without sync, the app keeps working without a login.
- Sync the vault in the background. Title, tags and dates are readable
  online. Everything else is uploaded encrypted.
- Set up another computer with the Codever login and the recovery key.
- Keep both versions when a note was changed on two computers, and keep notes
  deleted elsewhere recoverable on each computer for 30 days.
- Show encrypted notes in the web app as locked entries that can be found,
  pinned, favorited, put in collections, deleted and opened in the desktop
  app, but not read or edited.
- Let users copy a link to an encrypted note in the desktop app and use it
  elsewhere, for example in a normal Codever note.
- Say on the download page and in the web editor that sensitive notes belong in
  the desktop app, and all others in the web app.
- Refuse every other way to change, share or publish an encrypted note,
  including over MCP.
- Let users turn sync off and remove everything encrypted from the server.
- Limit uploads to allowlisted users at first.
- Publish the first public beta of the desktop app.

### Decisions

Confirmed with the user on 2026-12-25 and 2026-12-27:

- Encrypted notes never open in the web app.
- Title and tags are readable online. All other note data is encrypted.
- Login is needed only for syncing.
- The first public beta is the vault together with sync.

Proposed defaults, open to change in review:

- **A new computer needs the recovery key, not the passphrase.** The server
  never gets anything that a guessed passphrase could open. The passphrase
  stays a setting of each computer.
- Title and tags can be edited only in the desktop app.
- On a conflict, the online version keeps its place and the other version
  becomes a separate note.
- Notes deleted elsewhere stay recoverable on each computer for 30 days, so
  that a stolen account cannot wipe them everywhere.
- Users who lose access to sync can still download and delete their notes.
  Only uploading stops.
- Limits of 5,000 encrypted notes and 250 MB per user.

### Out of scope

Billing, several vaults per account, sharing encrypted notes, syncing drafts,
replacing the vault key, automatic updates, mobile apps, and Windows and
Linux builds.

## Capabilities

### New Capabilities

- `desktop-vault-sync`: connecting the app to an account, syncing, conflicts,
  deletions, further computers and turning sync off.
- `encrypted-notes-online`: the API for encrypted notes, and how they appear
  and are protected in the web app, search and exports.

### Modified Capabilities

- `desktop-vault-notes`: the app may contact Codever for sync, the hint about
  title and tags describes the actual sync state, and copied links to notes
  stay in the clipboard.
- `desktop-vault-access`: turning on sync also needs the recovery key setup.
- `mcp-note-creation`: encrypted notes can be found but not read or changed.
- `resource-sharing`: encrypted notes cannot be shared.

`desktop-vault-notes` and `desktop-vault-access` come from
`add-desktop-encrypted-vault`, which must be implemented and archived first.

## Impact

- **Apps**: `codever-desktop`, `codever-api` and `codever-ui`.
- **Routes**: new personal (authenticated) routes below
  `/api/personal/users/:userId/encrypted-vault`. Existing personal note and
  share link routes refuse changes to encrypted notes. No public route
  changes.
- **APIs**: notes in existing responses can have `encrypted: true` and a
  `vaultNoteId`, and then have no `content`. New HTTP 409 response with the
  code `ENCRYPTED_NOTE`.
- **Mongoose models**: new fields on `Note`; new `EncryptedVault` and
  `EncryptedNoteDeletion`.
- **Configuration**: an `encryptedSync` entry in `feature-toggles.json`,
  limits in `env.json`, a new public Keycloak client `codever-desktop`, and
  an nginx location with a larger body limit for note uploads.
- **Database**: one script that creates the new indexes. Existing notes are
  not changed.
- **Dependencies**: none added.
- **Legal**: the Privacy Policy must describe what is readable and what is
  encrypted. The Terms need a statement that Codever cannot recover encrypted
  notes. A new Terms version asks every user to accept again.
