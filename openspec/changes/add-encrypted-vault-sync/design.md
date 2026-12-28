## Context

See proposal.md for motivation and for which decisions are confirmed or only
proposed. This builds on the vault format of `add-desktop-encrypted-vault`:
one record per note with a UUID, a revision, and the encrypted parts `meta`
(title, tags, dates) and `body` (everything else), and deletion markers.

What shapes the design in the current code:

- `updateNote` passes the request body to the database as it is and does not
  check for newer versions. `new Note(noteData)` also accepts any field of
  the model.
- Lists, search, pinned, history, collections and MCP load notes in many
  places. Not one of them can be relied on to hide a field by itself.
- `updateNotePartially`, used by MCP, writes content without validation.
- `assistant.service.js` sends results of the MCP search to the AI provider.
- `express` parses every body with a limit of 6 MB, and nginx has the same
  limit for `/api/`. nginx also allows 10 requests per second and IP address,
  with a burst of 100.
- The terms guard covers all personal writes below `/:userId`, including new
  routers mounted there.
- MCP has its own Keycloak client whose tokens the main API rejects.

## Goals / Non-Goals

**Goals:**

- The server, its operator and its backups never hold what is needed to read
  a note.
- No sequence of offline edits, failed requests and deletions loses a change
  without the user knowing.
- Existing features work with encrypted notes without special handling, or
  refuse them clearly.

**Non-Goals:**

- Merging two versions of a note.
- Hiding from the server how many notes there are, their size, and when they
  change.
- Removing a lost computer's access to the vault key. Signing it out stops
  sync, and what it already has is protected by that computer.

## Decisions

### 1. Encrypted notes are `Note` documents

`Note` gets `encrypted`, `vaultNoteId`, `revision`, `encryptedRecord`, a
size, and a unique partial index on `userId` and `vaultNoteId`. Title, tags
and dates use the existing fields. Search, the text index, pins, favorites,
collections, history and tag counts then work without changes, because the
note simply has no content.

`encryptedRecord`, the size and the revision are `select: false`, so no
existing query returns them.

*Alternative:* a separate collection. It is cleaner to isolate, but search
ranking, paging and every list would have to combine two sources.

### 2. The record is stored as the desktop app made it

The upload contains the complete encrypted record, and the title, tags and
dates once more in readable form. Desktop apps use only the encrypted
version. The server can therefore not change a title unnoticed, and needs no
knowledge of the encryption.

### 3. Only the recovery key opens the vault elsewhere

The server stores the vault key encrypted with the recovery key, and nothing
that depends on a passphrase. The recovery key has 256 random bits, so a
stolen database gives no realistic way to guess it. This answers the question
that `add-desktop-encrypted-vault` left open.

On a new computer, the app downloads this copy, opens it with the recovery
key and creates its own Keychain copy. The passphrase remains local.

Replacing the recovery key uploads a new copy with a version number. Other
computers already have the vault key, and take over the new copy on their
next sync.

*Alternative:* also upload the copy protected by the passphrase. More
convenient, but every weak passphrase could then be guessed from a stolen
database. *Alternative:* passphrase plus a generated secret, as in some
password managers. It is as safe, but the user would have one more thing to
keep, for the same effect as the recovery key.

### 4. Compare lists instead of a change log

`GET /encrypted-vault/notes` returns ID, revision and deleted state of every
note. The app compares this list with its own state and loads or uploads what
differs. With 5,000 notes the list stays below 1 MB.

*Alternative:* a counter with "changes since". It transfers less, but needs
care so that writes finishing out of order are not skipped, and a client that
misses one never notices. The list repairs itself.

### 5. Per note, the app remembers the last synced revision

| Here since last sync | Online since last sync | Result |
|---|---|---|
| unchanged | changed | download |
| changed | unchanged | upload, based on the last synced revision |
| changed | changed | keep online version, own version as new note |
| changed | deleted | own version as new note |
| unchanged | deleted | move to "Recently deleted" |
| deleted | unchanged | delete online |
| deleted | changed | download, tell the user |
| any | older than last synced | keep own version, report |

The server applies a write only if the stored revision is the one it is based
on, in a single database operation. If the stored record is identical to the
one sent, it answers with success, which makes repeating safe.

These rules belong to the core module of the desktop app, which imports
neither Electron nor Node. The main process supplies network and file access.

A conflict copy gets a new ID, and "(conflict copy <date>)" in its title. It
is saved locally before the online version replaces the original.

The last synced revision is part of the vault files and of backups. After
restoring an old backup, unchanged notes are recognized as such and brought
up to date instead of becoming conflicts.

### 6. Deletions

The API keeps deletions in `EncryptedNoteDeletion` with user, vault note ID,
revision and time. The record is written before the note is deleted: if the
second step fails, computers still apply the deletion and it can be repeated.
Records stay until the vault is deleted.

The existing `DELETE /notes/:noteId` and the vault route use the same service
function, including `cleanupDeletedNotes`.

A deletion from elsewhere moves the encrypted record to `recently-deleted/`
in the vault folder for 30 days. Someone with a stolen Codever login could
otherwise wipe the vault on every computer.

### 7. API layering and protection

A new `encrypted-vault.router.js` below `/api/personal/users/:userId` uses
`keycloak.protect()` and `UserIdValidator.validateUserId(request)`, and calls
an `encrypted-vault.service.js`, which uses the models.

- `encryptedSync` in `feature-toggles.json` is checked only for uploads. This
  is what guarantees access to existing notes when a user loses the feature,
  and later when a subscription ends.
- Existing update functions add `encrypted: { $ne: true }` to their filter,
  so the check and the write are one operation. A new `EncryptedNoteError`
  maps to HTTP 409 in `app.js`.
- The note validator rejects the new fields on normal notes.
- One mapper for MCP results marks encrypted notes. The assistant filters
  them out in its query, so that they do not take the place of usable
  results.

### 8. Size limit

A note has at most 100,000 characters of content, so even in Base64 it is
normally far below 1 MB. The existing limit of 6 MB for a request is enough,
and Express and nginx stay as they are. A note that is still larger, for
example because of its title, stays local and is marked.

### 9. Login

A new public Keycloak client `codever-desktop` uses the authorization code
flow with PKCE (S256), a loopback redirect and the `bookmarks-api` audience.
The app listens on a random local port only during the login, and checks
`state`.

It asks for `offline_access`, because a normal session ends after 10 hours
without use. The refresh token is encrypted with the vault key, so it cannot
be used while the app lock is on. Signing out revokes it.

*Alternative:* a login window inside the app. The user could not tell whether
the page is genuine, and saved passwords and passkeys would not work.

### 10. Requests come from the main process

The renderer stays without network access. Only the main process can reach
the API and login addresses, which are fixed in release builds. Uploads are
limited to 5 per second and wait longer after HTTP 429, so the first upload
of 2,000 notes takes about 7 minutes. It continues after an interruption.

### 11. Joining with an existing local vault

The app creates a vault at first start, so a new computer always has one. If
it is empty, the synced vault replaces it. If it has notes, they are encrypted
again with the synced vault's key as new notes, after the user agrees. The
previous vault folder is kept, as after restoring a backup.

### 12. Web app

The note list and details components show a separate locked component when
`encrypted` is set, before any content component is created. Edit and clone
pages show the same component. "Open in desktop app" uses
`codever-vault://note/<vaultNoteId>`. The app accepts only this form with a
valid UUID.

A website cannot reliably tell whether the app is installed, so the link to
get it is always next to the button. On systems without a desktop app, the
button is replaced by a text. iPads report themselves as Macs and are
recognized by their touch screen.

"Copy link" in the desktop app copies the same address. DOMPurify removes
unknown schemes from note content, so the shared Markdown sanitizing has to
allow exactly this form. Some other programs do not make such an address
clickable.

*Alternative:* copy the address of the note's page on codever.dev, which is
clickable everywhere. It works only for synced notes, needs a login, and
takes a second click to get to the app.

The API address for deleting stays the same, so list updates and cache
clearing in `PersonalNotesService` work as they do today. No encrypted data
gets into the `localStorage` cache, since the API does not send any.

## Risks / Trade-offs

- [Titles and tags can reveal sensitive facts] → Stated before the first
  upload and next to the fields in the editor.
- [Content deleted online remains in database backups until they expire] → It
  is encrypted there. Titles are not, and the Privacy Policy says so.
- [The server withholds changes or shows old data to a new computer] → A new
  computer cannot notice this. Connected ones notice older versions.
- [An existing or future route changes encrypted notes by accident] → Tests
  cover each existing route. The desktop app detects damaged records and
  keeps its own version.
- [A stolen login gives access to titles and to deleting notes] → Content
  stays encrypted, and deleted notes stay recoverable on the computers.
- [A user has neither the recovery key nor a connected computer] → The online
  copy is lost for good. The app says so when it is set up and before sync is
  turned off.
- [Beta users stay on an old version] → The API refuses format versions it
  does not support, and the app refuses vaults newer than itself. Both name
  the update page.

## Migration Plan

1. Create the indexes with a script in `resources/db-migration/mongodb/`.
2. Deploy nginx and the API with an empty `encryptedSync` list. Nothing
   changes for users.
3. Deploy the web app with locked notes.
4. Add the `codever-desktop` client to the production realm.
5. Enable sync for the own account, then for a few beta users.
6. Publish the legal texts before the first user other than the operator is
   enabled.

To go back, empty the toggle: uploads stop, and existing notes stay readable
on the computers. An older API version must not run once encrypted notes
exist, since it would let old clients overwrite them.

## Open Questions

- How long should the beta stay limited to invited users?
- Should the web app ever show the size of an encrypted note?
