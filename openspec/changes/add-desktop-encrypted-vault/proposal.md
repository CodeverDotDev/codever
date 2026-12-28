## Why

Codever has no safe place for sensitive notes: anything saved online is
readable by the server. A desktop app that encrypts notes on the user's own
computer gives them that place, and is the first step towards syncing
encrypted notes as a paid feature.

## What Changes

- Add a desktop app, Codever Vault, for macOS first. It holds only encrypted
  notes and works without a Codever account or an internet connection.
- Encrypt the vault with a key kept in the macOS Keychain, so that it opens
  without a passphrase. Codever never has the key.
- Ask for a passphrase, and create a recovery key, only when the user makes
  an encrypted backup or turns on the optional app lock.
- Create, edit, tag, search and delete Markdown notes with copyable fields,
  and import `.md` and `.ipynb` files.
- With the app lock on, lock the vault after inactivity, when the computer
  sleeps or its screen locks, and on request.
- Keep unsaved changes as encrypted drafts only.
- Add encrypted backup and restore, and a readable export.
- Store notes in a versioned format that later sync can use without
  migrating vaults.

### Decisions

Confirmed with the user on 2026-12-25:

- Encrypted notes never open in the web app.
- The first version holds only encrypted notes, not normal Codever entries.
- Once sync exists, title and tags are readable online so that they stay
  searchable there. All other note data stays encrypted.

Confirmed on 2026-12-28:

- The app is meant only for sensitive notes. All others belong in the web app,
  and the app says so.

Confirmed on 2026-12-27:

- The vault key is kept in the Keychain by default, and the passphrase lock
  is optional. Encryption on disk protects copied files and hinders other
  programs, and must not make daily use harder.
- The app is built with Electron. A mobile app is not planned for now, but
  should stay possible as another client of the later sync.
- Only the user can read encrypted notes. The app offers no interface through
  which other programs or AI agents can read them, not even on request. Notes
  that an agent should read belong in normal Codever notes.
- This change is an internal milestone. The first public beta is the vault
  together with sync, because local encryption alone does not set Codever
  apart from other apps. What does is finding sensitive notes in the same
  search as bookmarks and normal notes.

Proposed defaults, open to change in review:

- The app lives in `apps/codever-desktop` of this repository.
- macOS as the first platform.
- Title and tags are encrypted on disk as well.
- With the app lock on, lock after 5 minutes of inactivity by default.
- The app itself is free. A later subscription would pay for sync, and
  ending it must never stop users from reading or exporting their notes.

### Later phases, not part of this change

1. Sync of encrypted notes, with Keycloak login only for syncing and locked
   cards in the web app, first for allowlisted users. It is planned as its
   own change and completes the first public beta.
2. Billing for sync.

### Out of scope

Windows and Linux builds, attachments, automatic updates, Touch ID, showing
normal Codever entries, and converting existing online notes. Converting
could not remove their old plaintext from database backups.

Jupyter notebooks are not part of the vault either (decided on 2026-12-28).
They are working files rather than sensitive notes, their original stays
readable for Jupyter, and showing them needs more code that has to be safe.
The file format reserves a type for them, so they can be added later.

## Capabilities

### New Capabilities

- `desktop-vault-access`: creating and opening the vault, the passphrase and
  recovery key, and the optional app lock.
- `desktop-vault-notes`: working with encrypted notes offline, including
  search, import, drafts, copying and privacy while rendering.
- `desktop-vault-backup`: encrypted backup, restore and readable export.

### Modified Capabilities

None. The behavior of the web app and the API does not change.

## Impact

- **Apps**: new `apps/codever-desktop`. `codever-ui` gains a second build
  target for the vault screens, which reuses its note rendering. The web app
  itself is unchanged. `codever-api` is not touched.
- **Routes**: none, neither public nor personal. The app makes no requests.
- **APIs and Mongoose models**: no changes.
- **Dependencies**: Electron, its packaging tool and a libsodium build, in
  `apps/codever-desktop` only.
- **Release**: no public release in this phase. Signing and notarizing need
  an Apple Developer membership. The beta needs a place for downloads.
- **Legal**: Codever receives no data from the app in this phase. The sync
  phase will need Privacy Policy and Terms changes.
