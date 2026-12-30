# Codever Vault (codever-desktop)

Desktop app for encrypted notes, built with Electron. It is meant only for
sensitive notes. All others belong in the web app, where they can be read and
shared in any browser. Passwords belong in a password manager.

You can write, search and import notes, back them up, restore and export them,
with an optional app lock. The [user guide](docs/user-guide.md) explains how, and
what is not protected. The app is not released yet. The plan is in
[`openspec/changes/add-desktop-encrypted-vault`](../../openspec/changes/add-desktop-encrypted-vault).

## Structure

- `src/core`: encryption, keys, the note format, note rules and search. It must
  not import Electron or Node; lint checks this.
- `src/main`: main process with the window, security settings, Keychain,
  vault files and the open vault.
- `docs/vault-format.md`: what is in the vault and backup files, with samples.
- `docs/user-guide.md`: for the people who use the app.
- `src/preload`: what the vault screens can call, as `window.vault`.
- The vault screens are the Angular project `codever-vault` in
  `apps/codever-ui/src/vault`.

## How it fits together

If Electron is new to you: an app is a Node.js program and a Chromium browser
in one package, split into separate processes.

```
main process (Node.js)              renderer process (Chromium)
+--------------------------+        +------------------------------+
| src/main                 |        | Angular vault screens        |
| files, Keychain, keys,   |        | no Node, no files, no network|
| opens the window         |        |             |                |
|                          |  IPC   |             v window.vault   |
| ipcMain.handle(...)  <---+--------+--- src/preload               |
+--------------------------+        +------------------------------+
```

1. Electron starts `src/main/main.ts`.
2. It protects the session and opens a window with `app://vault/index.html`.
3. `src/main/app-protocol.ts` answers that address with the Angular files.
4. `src/preload/preload.ts` runs before the page and offers it `window.vault`.
5. When the page calls a function of it, a message goes to the main process,
   which does the work and sends back the result.

The code comments explain the details. A good order to read them: `main.ts`,
`window.ts`, `app-protocol.ts`, `preload.ts`, `key-store.ts`, and then
`scripts/package.mjs`. Electron's own introductions:
[process model](https://www.electronjs.org/docs/latest/tutorial/process-model)
and [security](https://www.electronjs.org/docs/latest/tutorial/security).

## How the encryption works

```
Keychain ------------------------> +
passphrase --Argon2id--> key A --> +--> vault key --> notes
recovery key --hash----> key B --> +
```

- One random **vault key** encrypts all notes. It is never saved as it is, only
  in encrypted copies. Each copy is one way to open the vault.
- So a new passphrase replaces one small copy, and no note has to be encrypted
  again.
- **Argon2id** makes trying passphrases slow. A recovery key is random and too
  long to guess, so a fast hash is enough for it.
- Encrypted data also carries a **tag** that detects changes, and is bound to
  its note, vault and revision. Nobody can swap parts between notes.

A good order to read the code in `src/core`: `encryption.ts`, `keys.ts`,
`recovery-key.ts`, `device-key.ts` and `note-record.ts`. Then, in `src/main`,
`atomic-file.ts` and `vault-store.ts`.

## How the vault opens and locks

`src/main/vault-session.ts` is the only code that holds the vault key. The page
gets a state from it, and shows the screen for that state:

| State | Meaning | Screen |
|---|---|---|
| `open` | the key is in memory | notes and security settings |
| `locked` | the app lock is on | passphrase or recovery key |
| `key-missing` | the Keychain does not have the key | the same, or an explanation |
| `new-passphrase` | opened with the recovery key | choose a new passphrase |
| `failed` | for example a damaged file | explanation, try again |

What happens when you click "Unlock":

1. `unlock.component.ts` calls `window.vault.unlock({ passphrase })`.
2. The preload script sends the message `vault:unlock` to the main process.
3. `main.ts` checks that the message comes from our page, and `vault-api.ts`
   that the value has the right form.
4. `vault-session.ts` turns the passphrase into the vault key and keeps it.
5. Only the new state goes back, never the key. Errors go back as codes, and
   `messages.ts` has the text for each of them.

With the app lock on, the copy of the key in `device.json` is deleted. So the
lock is real: without the passphrase or recovery key, not even the app can open
the vault. Locking wipes the key and reloads the page, which removes everything
the page had in memory. Turning the lock on asks for the passphrase, so that you
do not lock yourself out with one you have forgotten. It also deletes the key
from older states of this vault that a restore has kept. A replaced vault of
another origin keeps its key, which may be the only way to open it, and the app
tells you so. It cannot reach copies elsewhere,
such as those of Time Machine.

The question before turning it on comes from the main process, not from the page.
It is the one step that could lock you out, so code in the page must not be able
to take it alone.

If `device.json` is missing or damaged, the app cannot know whether the lock was
on. It then counts as on, and you can turn it off after unlocking.

The page is replaced first, about a second after locking starts. A page that
hangs ignores a reload, so the main process ends its process (`replacePages` in
`window.ts`). The key is wiped when the task that is running has finished.

Tasks run one after the other, so that locking never wipes the key in the middle
of saving a note. Writing a backup or export is the exception, because it can
take long on a network drive and must not delay the lock:

- A backup contains only encrypted data, so it is finished after locking.
- An export needs the key for each note. It stops, deletes its files, and tells
  you.

The eye in a passphrase field shows what you typed. The passphrase is hidden
again when you submit it or switch to another window
(`passphrase-field.component.ts`).

To read this code: `src/preload/api.ts` first, then `vault-session.ts`,
`vault-api.ts`, `auto-lock.ts` and `main.ts`. The screens start with
`vault-app.component.ts` in `apps/codever-ui/src/vault`.

## How notes work

```
editor --saveDraft (while typing)--> drafts/<id>.json   encrypted
editor --saveNote  (Save)----------> notes/<id>.json    encrypted
                                          |
                    after opening the vault: decrypt all, once
                                          v
list <-----listNotes(search, tag)---- search.ts, only in memory
```

- **Search** needs readable text, and nothing readable may be on the disk. So
  `src/core/search.ts` keeps the text of all notes in memory, and locking drops
  it. The page gets only the titles and tags of the notes found.
- **Drafts** are saved 2 seconds after you stop typing, and at least every 5
  seconds. Before the vault locks or the app quits, the main process asks the
  page for the latest changes. It waits at most a second, because locking must
  not depend on the page. If saving them fails, or there is no answer in time,
  the app asks before it quits, and locks anyway but tells you.
- **The rules for a note**, such as at most 13 tags, are in
  `src/core/note-rules.ts`. The editor uses them to explain a problem, and the
  main process to refuse such a note, since it does not trust the page.
- **Copied text** goes through the main process, which clears the clipboard
  after 60 seconds, and when the vault locks or the app quits. Text copied with
  Cmd+C is not cleared, and neither is the history of a clipboard manager.
- **Images from the web** appear as links, since loading one would tell its
  server that you opened the note.
- **Links** open in the browser only after a real click or the Enter key. An
  address can carry text to a server, so code in the page must not open one. The
  main process sees every real click before the page does, and allows one link
  for each (`link-permission.ts`).
- **`<style>` in a note** is removed. Its rules would apply to the whole window,
  also to the buttons of the app. Whatever else a note tries to place over the
  app is cut off at the edge of the note (`styles.scss`).
- **No connections:** the main process refuses every request of the page.
  WebRTC, made for video calls, connects without a request, so all connections
  also go to a proxy address where nothing listens (`window.ts`).
- **Deleting** leaves a file without title and text, so that a later sync knows
  that the note is gone.

**How fast this is** with 2,000 notes of 3,000 characters on average, measured
with `npm run measure:notes` on 2026-12-28:

| | Apple M5 Pro | only its slow cores |
|---|---|---|
| Starting the app, empty vault | 0.4 s | 1.1 s |
| Starting the app, full vault | 0.7 s | 2.0 s |
| Search in the main process | 3 ms | 11 ms |
| Search until the list is shown | 15 to 50 ms | about 200 ms |

The slow cores are a rough idea of an older Mac; none was available to measure.
Starting takes longer with more notes because all of them are decrypted for the
search. The files had just been written, so macOS still had them in memory. The
first start after switching on the Mac takes longer.

To read this code: `notes.component.ts` in `apps/codever-ui/src/vault` connects
the list, the note and the editor. Then `note-editor.component.ts` and
`draft-saver.ts`, and here `draft-request.ts`, `copied-text.ts` and the notes
part of `vault-session.ts`.

## How backup, restore and export work

A **backup** is one file with a copy of `vault.json` and all notes, still
encrypted. It leaves out this Mac's copy of the key, which would be useless
elsewhere. That is why the first backup asks for a passphrase: without one,
only this Mac's Keychain could open the notes.

- The last line of the file is an encrypted list of all notes in it. Each note
  is protected on its own already, but only the list shows that one is missing
  or was replaced by an older version.
- Damaged notes are left out and counted. Such a backup never replaces an
  existing file, which may still have them, and does not count as the last
  backup. Unsaved changes are not included.
- A backup opens with the passphrase that was valid when it was made, even
  after you change it.

A **restore** changes nothing until you confirm it:

```
choose the file --> check every note --> confirm --> write a new folder
                                                          |
       vault.previous-<time>  <--rename--  vault  <--rename
```

- The old vault is only renamed, never deleted. To go back to it, quit the
  app, rename `vault` to something else and `vault.previous-<time>` to `vault`.
  With the app lock on, it needs the passphrase from before the restore.
- Renaming is one step for the file system, and writing many files is not. If
  the app stops in between, the next start finishes or removes the rest
  (`restore-folder.ts`).
- If a step fails, the old vault goes back to its place. If not even that
  works, the app closes the vault instead of writing with the wrong key.
- It also works from the screens of a locked or damaged vault.
- It writes about 300 notes per second, because each file is forced onto the
  disk before the old vault is moved.

The **export** writes readable files, so it warns first, and asks for the
passphrase while the app lock is on. If it fails, it deletes what it has
written. If you quit and this takes long, for example on a network drive, the
app asks whether to wait. File names are made from the titles in
`src/core/file-names.ts`, because a title such as `../../x` must not lead out of
the folder.

The page never learns or chooses a path. It asks for "a backup", and the main
process opens the file dialog.

To read this code: `src/core/backup.ts`, then the last part of
`vault-session.ts` and `restore-folder.ts`. The screens start with
`backup.component.ts` in `apps/codever-ui/src/vault`.

## Commands

Run `npm install` here and in `apps/codever-ui` first. From the repository
root, use `npm run install-desktop`, `npm run desktop` and
`npm run test-desktop`.

| Command | |
|---|---|
| `npm start` | builds and starts the development version |
| `npm run lint` | ESLint and type checks |
| `npm test` | unit tests |
| `npm run test:vault` | tests of the vault screens, run in `apps/codever-ui` |
| `npm run test:e2e` | Playwright tests of the test build |
| `npm run package` | packages the app for this Mac in `out/`, without a developer signature |
| `npm run test:package` | checks the packaged app, also against misuse by other programs |
| `npm run measure` | measures how long a passphrase takes on this Mac |
| `npm run measure:notes` | measures opening and searching with 2,000 notes |

On GitHub, `desktop.yml` in `.github/workflows` checks every pull request that
changes this app or `codever-ui`. It runs lint, unit tests, vault screens and
the build on Linux, and the tests of `src/core` on Windows, so that this part
stays ready for it.

The tests in the real app need a Mac, and GitHub often has none free. So run
`npm run test-desktop` before a pull request. Before a release, start
`desktop-macos.yml` by hand under "Actions" on GitHub. It runs everything except
the two `measure` commands, also the check of the packaged app.

## Good to know

- Development, test and packaged versions have their own names, vault folders
  and Keychain entries (`Codever Vault Dev`, `Codever Vault Test` and
  `Codever Vault`).
- `src/main/failing-disk.test.ts` replaces functions of Node to test what
  happens if the disk fails halfway. Add a case if you write files in a new
  way.
- `e2e/plaintext.spec.ts` uses the app and then searches everything it wrote
  for what was typed, and for the keys. If you add something that saves data,
  such as a new field, add it there too. `e2e/app-files.spec.ts` checks the
  search itself.
- "Check for Updates…" in the menu only opens the download page in the browser
  (`menu.ts`), since the app makes no network requests.
- Playwright starts Electron with a mock Keychain. Only `test:package` checks
  the real one.
- `test:package` starts the packaged app with its real vault folder, and
  creates an empty vault there if there is none.
- Turning on the app lock does not change older copies of `device.json`, such as
  in a Time Machine backup. Together with this Mac's Keychain, such a copy still
  opens the vault.
- Without a developer signature, macOS lets another program load its own code
  into the app when starting it (`DYLD_INSERT_LIBRARIES`), and so reach the
  Keychain entry. Only the hardened runtime of a signed build prevents that. Do
  not give an unsigned build to others for real notes.
- After packaging again, macOS may ask for access to the Keychain entry,
  because the app has no developer signature yet.
- Only one app per vault folder can run. A second start shows the first one.
- The packaged app quits if it is started with any command-line switch.
