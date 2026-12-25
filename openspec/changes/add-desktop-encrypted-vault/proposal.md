## Why

Codever has no safe place for sensitive notes: anything saved online is
readable by the server. A desktop app that encrypts notes on the user's own
computer gives them that place, and is the first step towards syncing
encrypted notes as a paid feature.

## What Changes

- Add a desktop app, Codever Vault, for macOS first. It holds only encrypted
  notes and works without a Codever account or an internet connection.
- Protect the vault with a passphrase, and give the user a recovery key at
  setup. Nobody else, including Codever, can open the vault.
- Create, edit, tag, search and delete Markdown notes with copyable fields,
  and import `.md` and `.ipynb` files.
- Lock the vault after inactivity, when the computer sleeps or its screen
  locks, and on request.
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

Proposed defaults, open to change in review:

- Electron, in `apps/codever-desktop` of this repository.
- macOS as the first platform.
- Title and tags are encrypted on disk as well.
- Lock after 5 minutes of inactivity by default.
- The app itself is free. A later subscription would pay for sync, and
  ending it must never stop users from reading or exporting their notes.

### Later phases, not part of this change

1. Sync of encrypted notes, with Keycloak login only for syncing and locked
   cards in the web app, first for allowlisted users.
2. Billing for sync.

### Out of scope

Windows and Linux builds, attachments, automatic updates, Touch ID, showing
normal Codever entries, and converting existing online notes. Converting
could not remove their old plaintext from database backups.

## Capabilities

### New Capabilities

- `desktop-vault-access`: creating, unlocking and locking the vault, and
  regaining access with the recovery key.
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
- **Release**: needs an Apple Developer membership to sign and notarize the
  app, and a place to publish downloads.
- **Legal**: Codever receives no data from the app in this phase. The sync
  phase will need Privacy Policy and Terms changes.
