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
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  powerMonitor,
  protocol,
} from 'electron';
import { checkEncryption } from '../core/encryption';
import { APP_ORIGIN } from './app-protocol';
import { writeFileAtomically } from './atomic-file';
import { AutoLock } from './auto-lock';
import { checkKeyStore, systemKeyStore } from './key-store';
import { findSwitches } from './launch-arguments';
import { appName, variant } from './variant';
import type { SystemActions } from './vault-api';
import { createVaultCalls } from './vault-api';
import { VaultSession } from './vault-session';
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

const session = new VaultSession({
  folder: path.join(app.getPath('userData'), 'vault'),
  keyStore: systemKeyStore,
  onChange: (state) => autoLock.update(state),
  // Reloading throws away the whole page with everything it has in memory.
  // Hiding the notes would leave them there. The new page asks for the state
  // and shows the unlock screen.
  onLock: () =>
    BrowserWindow.getAllWindows().forEach((window) =>
      window.webContents.reload()
    ),
});
const autoLock = new AutoLock(() => void session.lock());

const system: SystemActions = {
  // Clearing it again after a while comes with the copyable fields.
  copy: (text) => clipboard.writeText(text),
  chooseFile: async (defaultPath) => {
    const [window] = BrowserWindow.getAllWindows();
    const result = await dialog.showSaveDialog(window, { defaultPath });
    return result.canceled ? undefined : result.filePath;
  },
  writeFile: writeFileAtomically,
};

// Answers ipcRenderer.invoke('vault:...') from the preload script, like the
// endpoints of a small API. The sender is checked because any page loaded in
// one of our windows could send these messages.
for (const [name, call] of createVaultCalls(session, system)) {
  ipcMain.handle(`vault:${name}`, (event, ...args: unknown[]) => {
    if (!event.senderFrame?.url.startsWith(`${APP_ORIGIN}/`)) {
      throw new Error('Unknown sender');
    }
    return call(...args);
  });
}

// Emitted for every key press, click and mouse movement in a window.
app.on('web-contents-created', (_event, contents) =>
  contents.on('input-event', () => autoLock.inputReceived())
);

// Quitting ends the process and frees its memory anyway. Wiping the key first
// means that it is not left in freed memory. Tasks that are still running,
// such as saving a note, finish before that. The time limit is for a question
// of macOS about the Keychain that nobody answers.
const QUIT_AFTER_MS = 2000;
let closed = false;
app.on('will-quit', (event) => {
  if (!closed) {
    event.preventDefault();
    const timeLimit = new Promise((done) => setTimeout(done, QUIT_AFTER_MS));
    void Promise.race([session.close(), timeLimit]).finally(() => {
      closed = true;
      // Not directly: Electron may still be handling this event, and ignores
      // another quit() until that is over.
      setImmediate(() => app.quit());
    });
  }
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
  // powerMonitor reports what the computer does. Both do nothing while the app
  // lock is off.
  powerMonitor.on('suspend', () => void session.lock());
  powerMonitor.on('lock-screen', () => void session.lock());

  prepareSession();
  // Not awaited, so that the window can say what is happening: macOS may ask
  // the user for access to the Keychain first. The page's first question,
  // getState, waits until this is done.
  const started = session.start();
  await openWindow();
  const { kind } = await started;
  const encryption = await checkEncryption();
  const keyStore = await checkKeyStore();
  // Read by scripts/check-package.mjs.
  console.log(
    `[vault] ready encryption=${encryption} keyStore=${keyStore} vault=${kind}`
  );
});
