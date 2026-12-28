import type { MenuItemConstructorOptions } from 'electron';
import { Menu, shell } from 'electron';
import { variant } from './variant';

const DOWNLOAD_PAGE = 'https://github.com/CodeverDotDev/codever/releases';

/**
 * The menu bar. A "role" is a ready-made menu or item with its usual text and
 * shortcut. Without the edit menu, not even Cmd+C and Cmd+V would work on macOS.
 */
export function createMenu(): Menu {
  // The same items as in the role "appMenu", which cannot be extended.
  const appMenu: MenuItemConstructorOptions[] = [
    { role: 'about' },
    {
      id: 'check-for-updates',
      label: 'Check for Updates…',
      // The app makes no network requests, so it cannot look for a new version
      // itself. The user compares the versions in the browser.
      click: () => void shell.openExternal(DOWNLOAD_PAGE),
    },
    { type: 'separator' },
    { role: 'services' },
    { type: 'separator' },
    { role: 'hide' },
    { role: 'hideOthers' },
    { role: 'unhide' },
    { type: 'separator' },
    { role: 'quit' },
  ];
  return Menu.buildFromTemplate([
    // macOS shows the name of the app instead of this label.
    { label: 'Codever Vault', submenu: appMenu },
    { role: 'editMenu' },
    // Contains the developer tools.
    ...(variant === 'release' ? [] : [{ role: 'viewMenu' as const }]),
    { role: 'windowMenu' },
  ]);
}
