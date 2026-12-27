# Codever Vault (codever-desktop)

Desktop app for encrypted notes, built with Electron. It is in development:
so far it starts with an empty page, and the code for keys, encryption and
vault files exists but is not connected to it yet. The plan is in
[`openspec/changes/add-desktop-encrypted-vault`](../../openspec/changes/add-desktop-encrypted-vault).

## Structure

- `src/core`: encryption, keys and the note format, and later search. It must
  not import Electron or Node; lint checks this.
- `src/main`: main process with the window, security settings, Keychain and
  vault files.
- `docs/vault-format.md`: what is in the vault files, with a sample vault.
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

## Commands

Run `npm install` here and in `apps/codever-ui` first. From the repository
root, use `npm run install-desktop`, `npm run desktop` and
`npm run test-desktop`.

| Command | |
|---|---|
| `npm start` | builds and starts the development version |
| `npm run lint` | ESLint and type checks |
| `npm test` | unit tests |
| `npm run test:e2e` | Playwright tests of the test build |
| `npm run package` | packages the app for this Mac in `out/`, without a developer signature |
| `npm run test:package` | checks the packaged app, also against misuse by other programs |
| `npm run measure` | measures how long a passphrase takes on this Mac |

## Good to know

- Development, test and packaged versions have their own names, vault folders
  and Keychain entries (`Codever Vault Dev`, `Codever Vault Test` and
  `Codever Vault`).
- Playwright starts Electron with a mock Keychain. Only `test:package` checks
  the real one.
- After packaging again, macOS may ask for access to the Keychain entry,
  because the app has no developer signature yet.
- Only one app per vault folder can run. A second start shows the first one.
- The packaged app quits if it is started with any command-line switch.
