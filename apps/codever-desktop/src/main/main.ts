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
import type {
  IpcMainEvent,
  IpcMainInvokeEvent,
  OpenDialogOptions,
} from 'electron';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  powerMonitor,
  protocol,
  shell,
} from 'electron';
import { checkEncryption } from '../core/encryption';
import { APP_ORIGIN } from './app-protocol';
import { writeFileAtomically } from './atomic-file';
import { AutoLock } from './auto-lock';
import { CopiedText } from './copied-text';
import { DraftRequest } from './draft-request';
import { checkKeyStore, systemKeyStore } from './key-store';
import { findSwitches } from './launch-arguments';
import { createMenu } from './menu';
import { appName, variant } from './variant';
import type { SystemActions } from './vault-api';
import { createVaultCalls } from './vault-api';
import { VaultSession } from './vault-session';
import { openWindow, prepareSession, replacePages } from './window';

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

const copiedText = new CopiedText(clipboard);

// Messages usually go from the page to this process. This is the one case where
// this process starts: send() reaches the preload script, which answers with
// "vault:draftsSaved".
const draftRequest = new DraftRequest(() => {
  const [window] = BrowserWindow.getAllWindows();
  window?.webContents.send('vault:saveDrafts');
  return !!window;
});

const NOT_SAVED = {
  failed: 'Your latest changes could not be saved.',
  'no-answer': 'Your latest changes may not be saved.',
};

const session = new VaultSession({
  folder: path.join(app.getPath('userData'), 'vault'),
  keyStore: systemKeyStore,
  onChange: (state) => autoLock.update(state),
  saveDrafts: () => draftRequest.send(),
  onDraftLost: (answer) => {
    // Says nothing about the note, because the vault is locked now.
    void dialog.showMessageBox({
      type: 'warning',
      message: NOT_SAVED[answer],
      detail:
        answer === 'failed'
          ? 'The vault locked while they could not be written to the disk. Check that there is free disk space.'
          : 'The vault locked before the app knew whether they were saved. After unlocking, check the note you were editing.',
    });
  },
  onExportStopped: () => {
    void dialog.showMessageBox({
      type: 'info',
      message: 'The export was stopped because the vault locked.',
      detail: 'The files it had already written were deleted.',
    });
  },
  onLock: (answer) => {
    void copiedText.clear();
    replacePages({ hanging: answer === 'no-answer' });
  },
});
const autoLock = new AutoLock(() => void session.lock());

const system: SystemActions = {
  copy: (text) => copiedText.copy(text),
  chooseFile: async (defaultPath) => {
    const [window] = BrowserWindow.getAllWindows();
    const result = await dialog.showSaveDialog(window, { defaultPath });
    return result.canceled ? undefined : result.filePath;
  },
  writeFile: writeFileAtomically,
  chooseExistingFile: () => choose({ properties: ['openFile'] }),
  chooseFolder: () =>
    choose({
      properties: ['openDirectory', 'createDirectory'],
      // The page has warned already. But if code in the page asks for an
      // export, this dialog is all the user sees.
      message:
        'Export all notes as readable files. They are not encrypted, and anyone who can open this folder can read them.',
      buttonLabel: 'Export',
    }),
  showInFolder: (file) => shell.showItemInFolder(file),
  confirmAppLock: async (otherVaults) => {
    const [window] = BrowserWindow.getAllWindows();
    const { response } = await dialog.showMessageBox(window, {
      type: 'question',
      message: 'Turn on the app lock?',
      detail:
        'The vault will then open only with your passphrase or recovery key. If you lose both, your notes are lost.' +
        (otherVaults > 0
          ? '\n\nA restore has kept an older vault that is not a copy of this one. It still opens without a passphrase. If you no longer need it, delete it: the Backup screen shows where it is.'
          : ''),
      buttons: ['Cancel', 'Turn on'],
      defaultId: 0,
      cancelId: 0,
    });
    return response === 1;
  },
};

/** The system's own dialog. It belongs to macOS, so the page cannot see it. */
async function choose(options: OpenDialogOptions): Promise<string | undefined> {
  const [window] = BrowserWindow.getAllWindows();
  const result = await dialog.showOpenDialog(window, options);
  return result.canceled ? undefined : result.filePaths[0];
}

// The sender of a message is checked because any page loaded in one of our
// windows could send them.
const isFromVault = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
  !!event.senderFrame?.url.startsWith(`${APP_ORIGIN}/`);

// Answers ipcRenderer.invoke('vault:...') from the preload script, like the
// endpoints of a small API.
for (const [name, call] of createVaultCalls(session, system)) {
  ipcMain.handle(`vault:${name}`, (event, ...args: unknown[]) => {
    if (!isFromVault(event)) {
      throw new Error('Unknown sender');
    }
    return call(...args);
  });
}
// The counterpart of ipcRenderer.send(), a message without an answer.
ipcMain.on('vault:draftsSaved', (event, saved: unknown) => {
  if (isFromVault(event)) {
    draftRequest.answered(saved === true);
  }
});

// Emitted for every key press, click and mouse movement in a window.
app.on('web-contents-created', (_event, contents) =>
  contents.on('input-event', () => autoLock.inputReceived())
);

// Quitting ends the process and frees its memory anyway. Wiping the key first
// means that it is not left in freed memory. Before that, the page saves its
// latest changes as a draft, and tasks that are still running finish. The time
// limit is for a question of macOS about the Keychain that nobody answers.
const QUIT_AFTER_MS = 2000;
const ASK_AGAIN_MS = 10_000;
let closing = false;
let closed = false;
function closeVaultFirst(event: { preventDefault(): void }): void {
  if (closed) {
    return;
  }
  event.preventDefault();
  if (closing) {
    return;
  }
  closing = true;
  void closeVault().then((done) => {
    closing = false;
    if (done) {
      closed = true;
      // Not directly: Electron may still be handling this event, and ignores
      // another quit() until that is over.
      setImmediate(() => app.quit());
    }
  });
}

/** Returns false if the user wants to go back to changes that are not saved. */
async function closeVault(): Promise<boolean> {
  const answer = await session.saveDrafts();
  // Without an answer, saving may still succeed or fail. By the time that is
  // known, the app would be gone, so the user has to decide now.
  if (answer !== 'saved' && !(await confirmLosingChanges(answer))) {
    return false;
  }
  const cleanedUp = Promise.all([session.close(), copiedText.clear()]);
  const timeLimit = new Promise((done) => setTimeout(done, QUIT_AFTER_MS));
  await Promise.race([cleanedUp, timeLimit]).catch(() => undefined);
  await waitForExport(cleanedUp);
  return true;
}

/**
 * An export that has to stop deletes its readable files. On a slow network
 * drive, this can take longer than the time limit, and quitting would leave
 * them behind. So here the user decides.
 */
async function waitForExport(cleanedUp: Promise<unknown>): Promise<void> {
  // Closes the dialog as soon as the files are gone.
  const finished = new AbortController();
  const done = cleanedUp
    .catch(() => undefined)
    .finally(() => finished.abort());
  while (session.isExporting()) {
    const [window] = BrowserWindow.getAllWindows();
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: 'The export is still being stopped.',
      detail:
        'The app is deleting the readable files it has already written. If you quit now, some of them may stay in the folder you chose.',
      buttons: ['Wait', 'Quit anyway'],
      defaultId: 0,
      cancelId: 0,
      signal: finished.signal,
    });
    if (response === 1) {
      return;
    }
    // Asks again after a while. A disconnected drive may never answer.
    const pause = new Promise((next) => setTimeout(next, ASK_AGAIN_MS));
    await Promise.race([done, pause]);
  }
}

async function confirmLosingChanges(
  answer: 'failed' | 'no-answer'
): Promise<boolean> {
  const [window] = BrowserWindow.getAllWindows();
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    message: NOT_SAVED[answer],
    detail:
      answer === 'failed'
        ? 'If you quit now, they are lost. Go back to copy them, or free some disk space and try again.'
        : 'Saving takes longer than usual. If you quit now, they could be lost. Go back and try again in a moment.',
    buttons: ['Go back', 'Quit anyway'],
    // Enter and Escape must not lose anything.
    defaultId: 0,
    cancelId: 0,
  });
  return response === 1;
}
// Quitting first closes the windows and then emits "will-quit". The page is
// needed for its changes, so the vault has to close before its window does.
// "will-quit" is for quitting while there is no window.
app.on('browser-window-created', (_event, window) =>
  window.on('close', closeVaultFirst)
);
app.on('will-quit', closeVaultFirst);

// By default, Mac apps keep running without windows. The vault should not stay
// open unnoticed, so it quits.
app.on('window-all-closed', () => app.quit());

// "Ready" means that Electron has started. Windows, sessions and safeStorage
// can only be used from here on.
void app.whenReady().then(async () => {
  Menu.setApplicationMenu(createMenu());
  // powerMonitor reports what the computer does. Both do nothing while the app
  // lock is off.
  powerMonitor.on('suspend', () => void session.lock());
  powerMonitor.on('lock-screen', () => void session.lock());

  // Without preventDefault(), macOS may end the app before it has saved
  // anything. Electron's types do not mention that there is an event.
  powerMonitor.on('shutdown', ((event: Event) => {
    event.preventDefault();
    app.quit();
  }) as () => void);

  await prepareSession();
  // Not awaited, so that the window can say what is happening: macOS may ask
  // the user for access to the Keychain first. The page's first question,
  // getState, waits until this is done.
  const started = session.start();
  await openWindow();
  const { kind } = await started;
  const encryption = await checkEncryption();
  // A locked vault does not need the Keychain, and using it can make macOS ask
  // the user for access.
  const keyStore = kind === 'locked' ? 'unused' : await checkKeyStore();
  // Read by scripts/check-package.mjs.
  console.log(
    `[vault] ready encryption=${encryption} keyStore=${keyStore} vault=${kind}`
  );
});
