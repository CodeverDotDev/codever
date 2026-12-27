import path from 'node:path';
import { app, ipcMain, Menu, protocol } from 'electron';
import { checkEncryption } from '../core/encryption';
import type { VaultStatus } from '../preload/api';
import { APP_ORIGIN } from './app-protocol';
import { checkKeyStore } from './key-store';
import { findSwitches } from './launch-arguments';
import { appName, variant } from './variant';
import { openWindow, prepareSession } from './window';

// Must stay the first thing the app does, before any key can be read.
if (variant === 'release' && findSwitches(process.argv).length > 0) {
  console.error('[vault] refused: started with command-line switches');
  process.exit(1);
}

app.setName(appName);
app.setPath(
  'userData',
  (variant === 'test' && process.env.CODEVER_VAULT_TEST_DIR) ||
    path.join(app.getPath('appData'), appName)
);
app.enableSandbox();

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true } },
]);

let status: Promise<VaultStatus> | undefined;

function getStatus(): Promise<VaultStatus> {
  status ??= Promise.all([checkEncryption(), checkKeyStore()]).then(
    ([encryption, keyStore]) => ({ encryption, keyStore })
  );
  return status;
}

ipcMain.handle('vault:status', (event) => {
  if (!event.senderFrame?.url.startsWith(`${APP_ORIGIN}/`)) {
    throw new Error('Unknown sender');
  }
  return getStatus();
});

app.on('window-all-closed', () => app.quit());

void app.whenReady().then(async () => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      ...(variant === 'release' ? [] : [{ role: 'viewMenu' as const }]),
      { role: 'windowMenu' },
    ])
  );
  prepareSession();
  await openWindow();
  const { encryption, keyStore } = await getStatus();
  // Read by scripts/check-package.mjs.
  console.log(`[vault] ready encryption=${encryption} keyStore=${keyStore}`);
});
