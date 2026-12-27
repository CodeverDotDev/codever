// Packages build/release as a macOS app in out/, for this computer's processor.
// The app is not signed with a developer identity.
//
// A packaged Electron app is a copy of Electron itself, with our name and our
// files in Contents/Resources/app.asar. "asar" is an archive format, similar to
// a zip file without compression.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import { packager } from '@electron/packager';

const root = path.resolve(import.meta.dirname, '..');
const { version: electronVersion } = JSON.parse(
  await readFile(path.join(root, 'node_modules/electron/package.json'), 'utf8')
);

const [folder] = await packager({
  dir: path.join(root, 'build/release'),
  out: path.join(root, 'out'),
  name: 'Codever Vault',
  appBundleId: 'dev.codever.vault',
  appCategoryType: 'public.app-category.productivity',
  platform: 'darwin',
  arch: process.arch,
  electronVersion,
  asar: true,
  prune: false,
  overwrite: true,
  quiet: true,
});
const app = path.join(folder, 'Codever Vault.app');

// Fuses are switches inside the Electron program file. They are set once when
// packaging and cannot be changed when starting the app.
//
// Electron's debugging options would let another program run its own code as
// this app, which the Keychain trusts. scripts/check-package.mjs tests this.
await flipFuses(app, {
  version: FuseVersion.V1,
  strictlyRequireAllFuses: true,
  // Changing the file breaks its signature, and Apple silicon starts only
  // signed programs. "Ad hoc" is a signature without an identity.
  resetAdHocDarwinSignature: true,
  // ELECTRON_RUN_AS_NODE would turn the app into a plain Node.js.
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
  // NODE_OPTIONS could load another script into the app at start.
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  // --inspect and the signal SIGUSR1 would open a debugger.
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  // Refuse a changed app.asar, and any app code outside of it.
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
  // Not needed, since pages come from app:// and not from file://.
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  [FuseV1Options.WasmTrapHandlers]: true,
});
console.log(`Packaged ${path.relative(root, app)}`);
