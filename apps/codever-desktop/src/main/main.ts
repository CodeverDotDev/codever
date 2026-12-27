/*
 * Entry point of the main process.
 *
 * Electron runs an app in several processes. There is one main process, this
 * one: a Node.js program that starts first, can use files and the Keychain,
 * and opens windows. Every window shows its page in a renderer process, which
 * is a Chromium tab. The two only talk through messages ("IPC").
 *
 * For the vault this split is a security boundary: keys stay here, and the
 * renderer, which will display note content, gets only what it needs.
 */
import path from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, protocol } from 'electron';
import { checkEncryption } from '../core/encryption';
import type { VaultStatus } from '../preload/api';
import { APP_ORIGIN } from './app-protocol';
import { checkKeyStore } from './key-store';
import { findSwitches } from './launch-arguments';
import { appName, variant } from './variant';
import { openWindow, prepareSession } from './window';

// Must stay the first thing the app does, before any key can be read. Module
// code like this runs before Electron is "ready", so no window exists yet.
if (variant === 'release' && findSwitches(process.argv).length > 0) {
  console.error('[vault] refused: started with command-line switches');
  process.exit(1);
}

// The name also decides which Keychain entry safeStorage uses. "userData" is
// the folder where an Electron app keeps its files, on macOS
// ~/Library/Application Support/<name>. Both must be set before "ready".
app.setName(appName);
app.setPath(
  'userData',
  (variant === 'test' && process.env.CODEVER_VAULT_TEST_DIR) ||
    path.join(app.getPath('appData'), appName)
);

// Two running apps could overwrite each other's changes, so only one may use
// the vault folder. Electron keeps the lock in "userData", so the development
// and test builds do not block the real app. The system frees it if the app
// crashes. macOS itself starts an app only once from the Finder, but not from
// a terminal or if there are two copies of it.
if (!app.requestSingleInstanceLock()) {
  console.error('[vault] already running');
  process.exit(0);
}
// Runs in the first app when someone starts a second one: shows its window,
// since that is what the user wanted to see.
app.on('second-instance', () => {
  const [window] = BrowserWindow.getAllWindows();
  if (window?.isMinimized()) {
    window.restore();
  }
  window?.focus();
});

// Runs every renderer in Chromium's sandbox. Even if someone took over a page,
// the operating system would keep that process away from files and programs.
app.enableSandbox();

// Makes app:// behave like https:// in the page, with a real origin and
// relative URLs. Only possible before "ready". What the scheme returns is
// defined in app-protocol.ts.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true } },
]);

let status: Promise<VaultStatus> | undefined;

/** Runs the checks once and keeps the result for later calls. */
function getStatus(): Promise<VaultStatus> {
  status ??= Promise.all([checkEncryption(), checkKeyStore()]).then(
    ([encryption, keyStore]) => ({ encryption, keyStore })
  );
  return status;
}

// Answers ipcRenderer.invoke('vault:status') from the preload script, like a
// small API endpoint. The sender is checked because any page loaded in one of
// our windows could send this message.
ipcMain.handle('vault:status', (event) => {
  if (!event.senderFrame?.url.startsWith(`${APP_ORIGIN}/`)) {
    throw new Error('Unknown sender');
  }
  return getStatus();
});

// By default, Mac apps keep running without windows. The vault should not stay
// open unnoticed, so it quits.
app.on('window-all-closed', () => app.quit());

// "Ready" means that Electron has started. Windows, sessions and safeStorage
// can only be used from here on.
void app.whenReady().then(async () => {
  // A "role" is a ready-made menu with its usual shortcuts. Without the edit
  // menu, not even Cmd+C and Cmd+V would work on macOS. The view menu contains
  // the developer tools, so release builds leave it out.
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
