import { contextBridge, ipcRenderer } from 'electron';
import type { VaultApi } from './api';

const api: VaultApi = {
  getStatus: () => ipcRenderer.invoke('vault:status'),
};

contextBridge.exposeInMainWorld('vault', api);
