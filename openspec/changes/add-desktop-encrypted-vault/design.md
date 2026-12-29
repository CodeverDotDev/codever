## Context

See proposal.md for motivation and for which decisions are confirmed or only
proposed. What shapes the design in the current code:

- Rendering is reusable: `Markdown2HtmlPipe` and `markdown-import.ts` in
  `codever-ui` need no server. `NoteContentComponent` injects
  `PersonalNotesService`, which calls the API.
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
  computer, and hinder other programs of the same user from reading them.
- Need no passphrase in daily use.
- Keep keys and file access out of the part that renders note content.
- Let later sync read existing vaults without a migration.

**Non-Goals:**

- Protection against malware on the computer, or, while the app lock is off,
  against another person using the unlocked computer.
- Hiding the number of notes, their approximate size and file times from
  someone who has the files.
- Designing the sync protocol or the server's data model.

## Decisions

### 1. Electron in `apps/codever-desktop`

The main process, preload script and packaging live in the new app, in
TypeScript. Notes render the same on every system because Chromium is
bundled.

*Alternative:* Tauri. Much smaller downloads, but it adds Rust and a
different web engine per system. Its support for mobile systems is not needed
for now. *Alternative:* the existing PWA. It cannot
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
Keychain (default) ---> device key --+
passphrase --Argon2id--> key A ------+--unwraps--> vault key --> notes
recovery key ---hash---> key B ------+
```

- The vault key is 256 random bits and never changes in this version.
- By default, Electron's `safeStorage` encrypts a copy of it with a key from
  the macOS Keychain. This copy is in `device.json`, works only on this Mac
  and is never part of a backup.
- Key A and key B exist only after the user sets up a passphrase. Each
  encrypts another copy, stored in the vault header. Changing the passphrase
  or recovery key rewrites only that copy.
- Turning on the app lock deletes the device copy, so the lock is not just a
  screen in front of an open vault. Turning it off creates the copy again.
- The app lock is a setting in `device.json`. If that file is missing or
  damaged and the vault has a passphrase, the lock counts as on, also for a
  restore. Otherwise losing the file would turn the lock off at the next unlock.
  This is not a protection against a program that writes a file of its own there.
- If the Keychain is unavailable, no vault is created. The key is never
  saved unprotected as a fallback.
- Argon2id starts at 256 MiB and 3 passes. The salt and parameters are in the
  header. The app rejects parameters outside fixed bounds, so that an altered
  header can neither weaken new keys nor exhaust memory. Measured on
  2026-12-27 with `npm run measure`, 256 MiB and 3 passes take 0.34 s on an
  Apple M5 Pro, and 1.6 s on its efficiency cores in the background, as a
  rough idea of an older Mac. No older Mac was available to measure.
- The recovery key is 256 random bits, shown in groups with a checksum.
- Encryption is XChaCha20-Poly1305 with a random nonce per write.
- Apart from the Keychain-protected copy, all of it comes from libsodium.
  There is no self-made cryptography.

*Alternative:* always require a passphrase. It protects better, but every
start or lock would need it, for a benefit many users get from FileVault and
their Mac's own lock. *Alternative:* plain local files that are encrypted only
for sync. Any program of the user could read them, and sync needs the
encrypted format anyway.

*Alternative:* encrypt directly with the passphrase key. Every passphrase
change would rewrite all notes, and a recovery key would be impossible.
*Alternative:* the browser's Web Crypto. It has no Argon2id in Electron's
renderer, and would put keys next to rendered content.

### 4. Storage: one file per note

```
vault/
  vault.json          format version, vault ID, KDF settings, keys A and B's
                      copies of the vault key, if set up
  device.json         Keychain-protected copy of the vault key, app lock
  notes/<uuid>.json   note record
  drafts/<uuid>.json  encrypted draft
```

A note record holds, in readable form, only the note's UUID, format version,
revision and a deleted flag. It has two encrypted parts:

- `meta`: title, tags, created and updated dates
- `body`: content, content type, copyable fields, reference and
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

After opening the vault, the main process decrypts all notes once and builds an
in-memory list of searchable text. Locking drops the list. Nothing is indexed
on disk.

### 6. The main process holds the keys

The renderer gets decrypted notes through a small preload API, such as
`unlock`, `listNotes`, `getNote` and `saveNote`. It never gets keys or file
paths. The main process validates every call and its sender.

If code ever ran in the page, it could read and overwrite notes, since that is
what the page is for. A question for every change would not prevent this, and
people would stop reading it. But two calls do more, and need an answer in a
dialog of the main process:

- Turning on the app lock. Until then, the Keychain opens the vault, so a
  passphrase set by such code can be replaced. Afterwards, the user would be
  locked out.
- The readable export. The folder dialog says that the files are not encrypted.

- The renderer runs sandboxed, with context isolation and without Node.
- Pages load from an app protocol with a strict Content Security Policy that
  allows no remote source.
- The session blocks all requests except the app protocol and `data:` and
  `blob:` images, denies permissions, and is kept in memory only.
- New windows and navigation are blocked. `http`, `https` and `mailto` links
  go to the system, one for each click or Enter key that the main process
  received itself. Code in the page could otherwise send notes away in an
  address. There is no further question, since people would stop reading it.
- `<style>` is removed from notes, because it would apply to the whole window.
  Formulas need `style` attributes, so the area of a note cuts off whatever is
  placed outside of it.
- All connections of the page go to a proxy address where nothing can listen.
  The request filter does not see WebRTC, which connects without a request. A
  later sync needs a session of its own for its requests.
- Downloads are refused. Only the main process writes files.
- Spell checking and crash reports are off, since both can store or send
  text.
- Development tools are disabled in release builds.

With the app lock on, locking reloads the renderer after its unsaved changes
are saved as a draft, so that no decrypted note stays in the page. It does not
wait for a backup or export that is being written: a backup has only encrypted
data and is finished, and an export stops and deletes its files.

The page is replaced before the key is wiped, because a task that is still
running needs the key and can take long. If the page has not answered within a
second, its process is ended, since a page that hangs ignores a reload.

Turning on the app lock also deletes the key copy in older states of the vault
that a restore has kept, also if their `vault.json` is damaged. A replaced vault
of another origin has a key of its own. Deleting that could make its notes
unreadable for good, so the app keeps it and says so before turning on the lock.
Copies made outside of the app, for example by Time
Machine, still open the vault together with this Mac's Keychain. Making them
useless needs a new vault key and encrypting every note again. This version does
not do that, and the user guide says so.

**Starting the app must not be a way to the key.** The Keychain trusts the
app, so another program, such as a script or an AI agent with terminal
access, could start it with debugging options and run its own code in it,
without a Keychain prompt. Electron allows this by default. Release builds
therefore:

- switch off the fuses `runAsNode`, `nodeOptions` and `nodeCliInspect`
- switch on `onlyLoadAppFromAsar` and `embeddedAsarIntegrityValidation`, so
  that only the app's own unmodified code is loaded
- quit before reading any key if started with a command-line switch that the
  app does not know, such as `--remote-debugging-port`, for which there is no
  fuse
- use the hardened runtime of macOS without exceptions for foreign libraries
  or debugging, as soon as they are signed: without a developer signature,
  macOS then refuses to load Electron's own framework

Playwright controls Electron through these debugging options. The UI tests
therefore use a separate test build with its own name, Keychain entry and
vault folder. The release build has its own test for the points above.

### 7. Drafts

The renderer sends unsaved changes to the main process 2 seconds after typing
pauses, and at least every 5 seconds. They are encrypted like notes. On lock,
sleep or quit, the main process asks for the latest changes and locks after
at most 1 second even without an answer. Quitting asks the user first if the
changes are not saved by then, since nobody could report a later failure.

### 8. Backup, restore and export

A backup needs keys A and B, since the device copy is useless on another
computer. It is one file with the header, all readable note records and an
authenticated list of its contents, so missing records are noticed. Records
are copied encrypted. Drafts are not included, and the backup screen says so.

Restore works in a new folder. Only after every record is checked does that
folder take the vault's place, and the old one is renamed. A new device copy
is created unless the app lock is on.

The check covers the form of each note and its type, but not the limits of the
editor. A note above them can be read and shortened, and refusing the whole
backup would cost the user all others.

Quitting stops an export and deletes its files. If that takes longer than 2
seconds, the app asks whether to wait, since the files are readable.

The readable export makes safe, unique file names from titles and writes to a
new folder.

### 9. Release

macOS builds for Apple silicon and Intel are signed and notarized. There are
no automatic updates, which keeps the "no requests" promise simple. The menu
has a "Check for updates" item that opens the download page in the browser,
for now the releases page of the repository on GitHub.

Chromium's sandbox confines only the renderer. The main process has all rights
of the user's account. The App Sandbox of macOS would confine it as well: the
app could then reach only its own folder and files the user picks. It needs a
signed build. Whether it works outside the Mac App Store has to be tested,
since Electron documents its support for such apps, such as access to picked
files, for its Mac App Store build. It also moves the vault folder, so the
decision must be made before the first beta.

### 10. A core module without Electron or Node

Encryption, the note format, validation and search live in
`apps/codever-desktop/src/core/`. This module uses only TypeScript and
libsodium's WebAssembly build, and imports neither Electron nor Node. The main
process passes in what depends on the system: files, the Keychain, the clock
and, with sync, network access. A lint rule enforces this.

The core can then be tested without starting Electron, and a later mobile app
could reuse it. It becomes a package of its own only when a second app needs
it.

### 11. Notes for Windows and Linux

Both are later changes, in the order Windows, then Linux if users ask. The
screens, core module, note format and sync stay the same. What differs, based
on Electron's documentation:

| | macOS | Windows | Linux |
|---|---|---|---|
| Key protected from other users | yes | yes | depends on the keyring |
| Key protected from the user's other programs | yes, unless allowed | no | depends on the keyring |
| Screen lock event | yes | yes | no |
| Sleep event | yes | yes | yes |

- **Windows:** the setup should recommend the app lock, since other programs
  of the user can otherwise get the key.
- **Linux:** without a keyring, `safeStorage` uses a fixed password and
  reports the backend `basic_text`. The app must treat this as an unavailable
  key store, never save a key that way, and require the app lock.
- **Linux:** the app lock has to rely on inactivity and sleep, or listen to
  the desktop's own lock signal.
- The app must describe the protection of the system it runs on, not that of
  macOS.
- Signing, installers, `codever-vault://` links and testing are separate work
  for each system.

To keep this cheap, code that is specific to macOS stays in the main process
behind the interfaces of the core module, and the core tests should run on
all three systems.

### Auth and cache impact

No API route, `keycloak.protect()` or `UserIdValidator` use changes. The
vault does not use `HttpClientLocalStorageService` or `localStorage`.

## Risks / Trade-offs

- [The Mac or its Keychain entry is lost before the first backup] → The notes
  are lost. First start says so, and the backup reminder appears as soon as
  there are notes.
- [A user loses both passphrase and recovery key] → With the app lock off,
  the vault still opens and a new passphrase can be set. With it on, the
  notes are lost. Setup says so and checks the recovery key.
- [The Keychain does not stop every program: malware, or an AI agent that may
  control the screen, can use the open app or trick the user into allowing
  access] → The documentation says so and recommends the app lock for very
  sensitive notes.
- [Keychain access depends on the app's name and signature, so changing
  either can make the device copy unreadable] → Fix both before the first
  beta. The passphrase or recovery key still opens the vault.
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

Nothing existing is migrated. This change ends with an internal
build. The first public beta follows with the sync change, and is released
separately from the web app and API. If a release is faulty, the previous one
can be installed again as long as the format version is the same. An app that
finds a newer format version refuses to open the vault and changes nothing.

## Open Questions

- Where are downloads published: GitHub releases or codever.dev?
- Is "Codever Vault" the final name? It must be settled before the first
  beta, because the Keychain entry depends on it.
