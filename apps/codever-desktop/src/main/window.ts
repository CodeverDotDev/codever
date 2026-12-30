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
 * A proxy is a server that passes on all connections of a browser. Nothing can
 * listen on port 0, so every connection ends here, on this computer.
 *
 * onBeforeRequest below sees only requests for a URL. WebRTC, made for video
 * calls, connects without one, and code in the page could send notes that way.
 * "<-loopback>" includes addresses of this computer, which skip a proxy
 * otherwise. app:// does not use the network and works as before.
 */
const NO_NETWORK = {
  mode: 'fixed_servers',
  proxyRules: 'http://127.0.0.1:0',
  proxyBypassRules: '<-loopback>',
} as const;

/**
 * Closes what a browser profile normally allows. These rules hold for
 * everything in the session, whatever a page tries.
 */
async function protectSession(vaultSession: Session): Promise<void> {
  await vaultSession.setProxy(NO_NETWORK);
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
  // Files are saved only by the main process. Code in the page could otherwise
  // start a download, which writes readable text to the disk.
  vaultSession.on('will-download', (event) => event.preventDefault());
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
  // UDP does not go through a proxy. With this, WebRTC has to use NO_NETWORK.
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
export async function prepareSession(): Promise<void> {
  const vaultSession = session.fromPartition(PARTITION);
  await protectSession(vaultSession);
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

/**
 * Throws away the page of every window with everything it has in memory, and
 * loads a new one, which shows the unlock screen. Hiding the notes would leave
 * them in memory.
 *
 * A page that hangs, for example over a note that is hard to display, would
 * also ignore a reload and keep showing its note. Its process has to be ended
 * first. That works from outside, because each page has a process of its own.
 */
export function replacePages({ hanging }: { hanging: boolean }): void {
  for (const { webContents } of BrowserWindow.getAllWindows()) {
    if (hanging && !webContents.isCrashed()) {
      webContents.once('render-process-gone', () => webContents.reload());
      webContents.forcefullyCrashRenderer();
    } else {
      webContents.reload();
    }
  }
}
