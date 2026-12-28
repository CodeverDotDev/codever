import path from 'node:path';
import { BrowserWindow, session, shell } from 'electron';
import type { Session, WebContents } from 'electron';
import { handleAppProtocol, START_URL } from './app-protocol';
import { LinkPermission } from './link-permission';
import { isAllowedRequest, isExternalLink } from './request-policy';
import { variant } from './variant';

// A session is like a browser profile: cookies, cache, permissions and network
// rules. The vault has its own. Without the "persist:" prefix in its name,
// Electron keeps it in memory only and writes nothing to disk.
const PARTITION = 'vault';

/**
 * Closes what a browser profile normally allows. These rules hold for
 * everything in the session, whatever a page tries.
 */
function protectSession(vaultSession: Session): void {
  // Chromium's spell checker can download dictionaries.
  vaultSession.setSpellCheckerEnabled(false);
  // Pages can ask for the camera, location, notifications and so on. There are
  // two handlers because Chromium asks ("request") and looks up ("check").
  vaultSession.setPermissionRequestHandler((_contents, _permission, decide) =>
    decide(false)
  );
  vaultSession.setPermissionCheckHandler(() => false);
  vaultSession.setDevicePermissionHandler(() => false);
  // Called before every request of a page, so nothing leaves the app even if
  // the Content Security Policy in app-protocol.ts had a gap.
  vaultSession.webRequest.onBeforeRequest((details, decide) =>
    decide({ cancel: !isAllowedRequest(details.url, details.resourceType) })
  );
}

/**
 * Hands a link to the default browser or mail app. shell.openExternal can also
 * start programs through other kinds of URLs, so only known ones get through,
 * and only right after a click of the user (link-permission.ts).
 */
function openInSystem(url: string, links: LinkPermission): void {
  if (isExternalLink(url) && links.use()) {
    void shell.openExternal(url);
  }
}

/**
 * Keeps a window on the app's own page. "WebContents" is the page inside a
 * window: BrowserWindow is the frame, webContents what it shows.
 *
 * If a foreign page were loaded here, it would get window.vault from the
 * preload script. That is why all navigation is blocked.
 */
function protectContents(contents: WebContents): void {
  const links = new LinkPermission();
  contents.on('input-event', (_event, input) => links.inputReceived(input));
  // WebRTC (video calls) uses UDP and bypasses the request rules above.
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  // For window.open() and links with target="_blank".
  contents.setWindowOpenHandler(({ url }) => {
    openInSystem(url, links);
    return { action: 'deny' };
  });
  // For links without a target and changes of window.location, in the page and
  // in frames. Cancelling here means that "will-navigate" is not emitted.
  contents.on('will-frame-navigate', (event) => {
    event.preventDefault();
    if (event.isMainFrame) {
      openInSystem(event.url, links);
    }
  });
  // A redirect is a server sending the page elsewhere, and a <webview> is a
  // foreign page embedded in ours. The vault needs neither.
  contents.on('will-redirect', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

/** Sets up the vault's session. Must run before the first window opens. */
export function prepareSession(): void {
  const vaultSession = session.fromPartition(PARTITION);
  protectSession(vaultSession);
  handleAppProtocol(vaultSession.protocol, path.join(__dirname, 'renderer'));
}

/** Opens the window and shows it once the page has loaded. */
export async function openWindow(): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 480,
    minHeight: 400,
    // Shown after loading, which avoids a white flash.
    show: false,
    webPreferences: {
      partition: PARTITION,
      // Runs before the page and is its only connection to this process.
      preload: path.join(__dirname, 'preload.cjs'),
      // The next three are Electron's defaults. They are written out because
      // the vault depends on them:
      // - sandbox: the operating system restricts the renderer process
      // - contextIsolation: page and preload script do not share JavaScript
      //   objects, so the page cannot tamper with the preload script
      // - nodeIntegration: the page gets no require() and no Node modules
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
