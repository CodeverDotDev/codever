# Codever Vault (codever-desktop)

Desktop app for encrypted notes, built with Electron. It is in development:
so far it only starts, with an empty page. The plan is in
[`openspec/changes/add-desktop-encrypted-vault`](../../openspec/changes/add-desktop-encrypted-vault).

## Structure

- `src/core`: encryption, and later the note format and search. It must not
  import Electron or Node; lint checks this.
- `src/main`: main process with the window, security settings and Keychain.
- `src/preload`: what the vault screens can call, as `window.vault`.
- The vault screens are the Angular project `codever-vault` in
  `apps/codever-ui/src/vault`.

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

## Good to know

- Development, test and packaged versions have their own names, vault folders
  and Keychain entries (`Codever Vault Dev`, `Codever Vault Test` and
  `Codever Vault`).
- Playwright starts Electron with a mock Keychain. Only `test:package` checks
  the real one.
- After packaging again, macOS may ask for access to the Keychain entry,
  because the app has no developer signature yet.
- The packaged app quits if it is started with any command-line switch.
