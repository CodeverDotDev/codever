import type { VaultApi } from '../../../codever-desktop/src/preload/api';
import { unwrap } from './vault.service';

/**
 * Lets the main process do the copying. It clears the clipboard after a while,
 * which the page could no longer do after locking.
 *
 * The copy buttons are shared with the web app and call the browser's
 * `navigator.clipboard`. The vault's session refuses that, so this replaces it
 * with an object that has the one function they use.
 */
export function copyThroughMainProcess(api: Pick<VaultApi, 'copyText'>): void {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (text: string) => unwrap(api.copyText(text)) },
  });
}
