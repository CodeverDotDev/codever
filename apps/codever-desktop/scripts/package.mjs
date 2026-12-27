// Packages build/release as a macOS app in out/, for this computer's processor.
// The app is not signed with a developer identity.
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

// Electron's debugging options would let another program run its own code as
// this app, which the Keychain trusts. scripts/check-package.mjs tests this.
await flipFuses(app, {
  version: FuseVersion.V1,
  strictlyRequireAllFuses: true,
  resetAdHocDarwinSignature: true,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  [FuseV1Options.WasmTrapHandlers]: true,
});
console.log(`Packaged ${path.relative(root, app)}`);
