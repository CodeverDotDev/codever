import path from 'node:path';
import { BrowserWindow, session, shell } from 'electron';
import type { Session, WebContents } from 'electron';
import { handleAppProtocol, START_URL } from './app-protocol';
import { isAllowedRequest, isExternalLink } from './request-policy';
import { variant } from './variant';

// Without the "persist:" prefix nothing of this session is written to disk.
const PARTITION = 'vault';

function protectSession(vaultSession: Session): void {
  vaultSession.setSpellCheckerEnabled(false);
  vaultSession.setPermissionRequestHandler((_contents, _permission, decide) =>
    decide(false)
  );
  vaultSession.setPermissionCheckHandler(() => false);
  vaultSession.setDevicePermissionHandler(() => false);
  vaultSession.webRequest.onBeforeRequest((details, decide) =>
    decide({ cancel: !isAllowedRequest(details.url, details.resourceType) })
  );
}

function openInSystem(url: string): void {
  if (isExternalLink(url)) {
    void shell.openExternal(url);
  }
}

function protectContents(contents: WebContents): void {
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  contents.setWindowOpenHandler(({ url }) => {
    openInSystem(url);
    return { action: 'deny' };
  });
  // Also covers the main frame: cancelling here means that "will-navigate" is
  // not emitted.
  contents.on('will-frame-navigate', (event) => {
    event.preventDefault();
    if (event.isMainFrame) {
      openInSystem(event.url);
    }
  });
  contents.on('will-redirect', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

export function prepareSession(): void {
  const vaultSession = session.fromPartition(PARTITION);
  protectSession(vaultSession);
  handleAppProtocol(vaultSession.protocol, path.join(__dirname, 'renderer'));
}

export async function openWindow(): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 480,
    minHeight: 400,
    show: false,
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      devTools: variant !== 'release',
    },
  });
  protectContents(window.webContents);
  await window.loadURL(START_URL);
  window.show();
  return window;
}
