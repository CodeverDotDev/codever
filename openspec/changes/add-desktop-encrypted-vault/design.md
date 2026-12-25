## Context

See proposal.md for motivation and for which decisions are confirmed or only
proposed. What shapes the design in the current code:

- Rendering is reusable: `NotebookRendererComponent`, `Markdown2HtmlPipe` and
  `markdown-import.ts` in `codever-ui` need no server. `NoteContentComponent`
  injects `PersonalNotesService`, which calls the API.
- `main.ts` in `codever-ui` starts with Keycloak, the service worker and HTTP
  interceptors, so the web app cannot be the desktop app's entry point.
- `DraftService` writes plaintext to `localStorage`.
- Note content can load images from any site, and sanitizing keeps them.
- `createNote` in the API assigns its own ObjectId, `updateNote` does not
  check for newer versions, and deletes leave no trace. The vault format has
  to carry what sync will need.

## Goals / Non-Goals

**Goals:**

- Protect notes when someone gets the files, a backup or the switched-off
  computer.
- Keep keys and file access out of the part that renders note content.
- Let later sync read existing vaults without a migration.

**Non-Goals:**

- Protection against malware or another person using the unlocked computer.
- Hiding the number of notes, their approximate size and file times from
  someone who has the files.
- Designing the sync protocol or the server's data model.

## Decisions

### 1. Electron in `apps/codever-desktop`

The main process, preload script and packaging live in the new app, in
TypeScript. Notes render the same on every system because Chromium is
bundled.

*Alternative:* Tauri. Much smaller downloads, but it adds Rust and a
different web engine per system. *Alternative:* the existing PWA. It cannot
offer the same promise, because the server delivers its code.

### 2. The vault screens are a second Angular project in `codever-ui`

Add a `codever-vault` project to `angular.json` with its own entry point in
`apps/codever-ui/src/vault/`. Its build output is packaged by
`apps/codever-desktop`. It imports the shared rendering code directly and has
no Keycloak, service worker or HTTP client.

A vault component replaces `NoteContentComponent` and composes the same pipe
and renderer, so the web component stays as it is.

*Alternative:* an Angular app inside `apps/codever-desktop` that imports from
`codever-ui`. It risks two copies of Angular, one per `node_modules`.

### 3. Keys

```
passphrase --Argon2id--> key A --+
                                 +--unwraps--> vault key --> encrypts notes
recovery key ---hash---> key B --+
```

- The vault key is 256 random bits and never changes in this version.
- Key A and key B each encrypt a copy of it, stored in the vault header.
  Changing the passphrase or recovery key rewrites only that copy.
- Argon2id starts at 256 MiB and 3 passes. The salt and parameters are in the
  header. The app rejects parameters outside fixed bounds, so that an altered
  header can neither weaken new keys nor exhaust memory.
- The recovery key is 256 random bits, shown in groups with a checksum.
- Encryption is XChaCha20-Poly1305 with a random nonce per write.
- All of it comes from libsodium. There is no self-made cryptography.

*Alternative:* encrypt directly with the passphrase key. Every passphrase
change would rewrite all notes, and a recovery key would be impossible.
*Alternative:* the browser's Web Crypto. It has no Argon2id in Electron's
renderer, and would put keys next to rendered content.

### 4. Storage: one file per note

```
vault/
  vault.json          format version, vault ID, KDF settings, wrapped keys
  notes/<uuid>.json   note record
  drafts/<uuid>.json  encrypted draft
```

A note record holds, in readable form, only the note's UUID, format version,
revision and a deleted flag. It has two encrypted parts:

- `meta`: title, tags, created and updated dates
- `body`: content, notebook, content type, copyable fields, reference and
  source file name

At sync time only `meta` is sent in readable form, and `body` can be uploaded
as it is. Vault ID, note ID, part name, format version and revision are
authenticated with each part, so parts cannot be swapped between notes.

Writes go to a temporary file, are flushed, and then replace the old file.
The app allows one running instance.

A delete rewrites the record without `meta` and `body` and sets the deleted
flag. This lets later sync avoid bringing back a note from a second copy of
the vault, such as a restored backup.

*Alternative:* SQLite with encryption. It needs a native module per platform,
and its advantages do not matter for a few thousand notes. *Alternative:* one
file for everything. Each save would rewrite the vault, and one damaged byte
could lose all of it.

### 5. Search in memory

After unlocking, the main process decrypts all notes once and builds an
in-memory list of searchable text. Raw notebooks are read only when opened.
Locking drops the list. Nothing is indexed on disk.

### 6. The main process holds the keys

The renderer gets decrypted notes through a small preload API, such as
`unlock`, `listNotes`, `getNote` and `saveNote`. It never gets keys or file
paths. The main process validates every call and its sender.

- The renderer runs sandboxed, with context isolation and without Node.
- Pages load from an app protocol with a strict Content Security Policy that
  allows no remote source.
- The session blocks all requests except the app protocol and `data:` and
  `blob:` images, denies permissions, and is kept in memory only.
- New windows and navigation are blocked. Clicked `http`, `https` and
  `mailto` links go to the system.
- Spell checking and crash reports are off, since both can store or send
  text.
- Development tools are disabled in release builds.

Locking reloads the renderer after its unsaved changes are saved as a draft,
so that no decrypted note stays in the page.

### 7. Drafts

The renderer sends unsaved changes to the main process 2 seconds after typing
pauses, and at least every 5 seconds. They are encrypted like notes. On lock,
sleep or quit, the main process asks for the latest changes and locks after
at most 1 second even without an answer.

### 8. Backup, restore and export

A backup is one file with the header, all readable note records and an
authenticated list of its contents, so missing records are noticed. Records
are copied encrypted. Drafts are not included, and the backup screen says so.

Restore works in a new folder. Only after every record is checked does that
folder take the vault's place, and the old one is renamed.

The readable export makes safe, unique file names from titles and writes to a
new folder.

### 9. Release

macOS builds for Apple silicon and Intel are signed and notarized. There are
no automatic updates, which keeps the "no requests" promise simple. The menu
has a "Check for updates" item that opens the download page in the browser.

### Auth and cache impact

No API route, `keycloak.protect()` or `UserIdValidator` use changes. The
vault does not use `HttpClientLocalStorageService` or `localStorage`.

## Risks / Trade-offs

- [A user loses both passphrase and recovery key] → The notes are lost.
  Setup says so and checks the recovery key before finishing.
- [A weak passphrase can be guessed from stolen files] → Argon2id and the
  minimum length slow this down but cannot prevent it. The sync phase must
  decide whether a new computer also needs a generated secret.
- [Changing the passphrase does not protect against someone who has an old
  copy and knows the old passphrase, as the vault key stays the same] → The
  app says that old backups still open. Replacing the vault key can be added
  without a format change.
- [JavaScript cannot reliably erase memory, and memory can reach disk through
  swap] → Keys are overwritten where possible, locking drops all data, and
  the documentation recommends FileVault.
- [Someone with write access puts back an old version of a note] → Not
  detected in this version. It reveals nothing.
- [An outdated Electron has known security holes, and there are no automatic
  updates] → No remote content is loaded. Security releases need a regular
  check and a manual download by users.
- [Shared rendering code changes for the web and breaks the vault] → The
  vault project has its own tests and is built in CI.

## Migration Plan

Nothing existing is migrated. The app is released separately from the web app
and API, first as a beta download. If a release is faulty, the previous one
can be installed again as long as the format version is the same. An app that
finds a newer format version refuses to open the vault and changes nothing.

## Open Questions

- Where are downloads published: GitHub releases or codever.dev?
- Is "Codever Vault" the final name?
