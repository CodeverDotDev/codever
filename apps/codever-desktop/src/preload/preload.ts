/*
 * The preload script runs in the renderer process, before the page. It may use
 * a few Electron functions, and the page may not. So it is the place to offer
 * the page a small, fixed list of functions.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { VaultApi } from './api';

// Each function sends one specific message. Never expose ipcRenderer itself:
// the page could then send any message to the main process.
const api: VaultApi = {
  getStatus: () => ipcRenderer.invoke('vault:status'),
};

// Makes the functions available to Angular as window.vault. contextBridge
// copies values between the two worlds, so the page gets no access to Electron.
contextBridge.exposeInMainWorld('vault', api);
