/*
 * The preload script runs in the renderer process, before the page. It may use
 * a few Electron functions, and the page may not. So it is the place to offer
 * the page a small, fixed list of functions.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { VaultApi } from './api';

// Each function sends one specific message. Never expose ipcRenderer itself:
// the page could then send any message to the main process. That is also why
// the names are written out here instead of accepting any name from the page.
//
// The arguments are not checked here but in the main process
// (src/main/vault-api.ts), because this script runs in the page's process.
let saveDrafts: Parameters<VaultApi['onSaveDrafts']>[0] | undefined;

const api: VaultApi = {
  getState: () => ipcRenderer.invoke('vault:getState'),
  retry: () => ipcRenderer.invoke('vault:retry'),
  unlock: (credential) => ipcRenderer.invoke('vault:unlock', credential),
  lock: () => ipcRenderer.invoke('vault:lock'),

  beginSetup: (passphrase) =>
    ipcRenderer.invoke('vault:beginSetup', passphrase),
  beginRecoveryKey: (current) =>
    ipcRenderer.invoke('vault:beginRecoveryKey', current),
  confirmRecoveryKey: (group) =>
    ipcRenderer.invoke('vault:confirmRecoveryKey', group),
  cancelRecoveryKey: () => ipcRenderer.invoke('vault:cancelRecoveryKey'),
  copyRecoveryKey: () => ipcRenderer.invoke('vault:copyRecoveryKey'),
  saveRecoveryKey: () => ipcRenderer.invoke('vault:saveRecoveryKey'),

  changePassphrase: (passphrase, current) =>
    ipcRenderer.invoke('vault:changePassphrase', passphrase, current),
  turnOnAppLock: (passphrase) =>
    ipcRenderer.invoke('vault:turnOnAppLock', passphrase),
  turnOffAppLock: (passphrase) =>
    ipcRenderer.invoke('vault:turnOffAppLock', passphrase),
  setLockPeriod: (minutes) =>
    ipcRenderer.invoke('vault:setLockPeriod', minutes),

  listNotes: (filter) => ipcRenderer.invoke('vault:listNotes', filter),
  getNote: (id) => ipcRenderer.invoke('vault:getNote', id),
  saveNote: (note) => ipcRenderer.invoke('vault:saveNote', note),
  deleteNote: (id) => ipcRenderer.invoke('vault:deleteNote', id),

  saveDraft: (note) => ipcRenderer.invoke('vault:saveDraft', note),
  listDrafts: () => ipcRenderer.invoke('vault:listDrafts'),
  getDraft: (id) => ipcRenderer.invoke('vault:getDraft', id),
  discardDraft: (id) => ipcRenderer.invoke('vault:discardDraft', id),

  copyText: (text) => ipcRenderer.invoke('vault:copyText', text),

  getBackupInfo: () => ipcRenderer.invoke('vault:getBackupInfo'),
  dismissBackupReminder: () =>
    ipcRenderer.invoke('vault:dismissBackupReminder'),
  createBackup: () => ipcRenderer.invoke('vault:createBackup'),
  chooseBackup: () => ipcRenderer.invoke('vault:chooseBackup'),
  checkBackup: (credential) =>
    ipcRenderer.invoke('vault:checkBackup', credential),
  restoreBackup: () => ipcRenderer.invoke('vault:restoreBackup'),
  cancelRestore: () => ipcRenderer.invoke('vault:cancelRestore'),
  showPreviousVaults: () => ipcRenderer.invoke('vault:showPreviousVaults'),
  exportNotes: (passphrase) =>
    ipcRenderer.invoke('vault:exportNotes', passphrase),

  onSaveDrafts: (save) => {
    saveDrafts = save;
  },
};

// The main process asks, and this answers when the page is done. Without an
// answer, for example from a page that hangs, it goes on after a second. The
// answer says whether saving worked, so that quitting can warn the user first.
ipcRenderer.on('vault:saveDrafts', () => {
  const answer = (saved: boolean) =>
    ipcRenderer.send('vault:draftsSaved', saved);
  if (saveDrafts) {
    saveDrafts(answer);
  } else {
    // The page has not started yet, so there are no changes.
    answer(true);
  }
});

// Makes the functions available to Angular as window.vault. contextBridge
// copies values between the two worlds, so the page gets no access to Electron.
contextBridge.exposeInMainWorld('vault', api);
