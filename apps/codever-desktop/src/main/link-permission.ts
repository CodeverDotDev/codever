import type { InputEvent } from 'electron';

/** Much longer than a page needs to react to a click. */
const VALID_FOR_MS = 1000;

/**
 * Decides whether a link may leave the app. Only the user may open one.
 *
 * A link looks harmless, but its address can carry text to a server, such as
 * https://example.com/?note=... If a note ever managed to run code in the page,
 * the code could send notes away like this, without any network request of ours.
 *
 * The page cannot be asked whether there was a click, since such code could
 * lie. But a real click comes from the system: it reaches the main process
 * first, which then passes it on to the page. A click() called by code exists
 * only inside the page, so nothing arrives here.
 *
 * Every click is good for one link. Code could still wait for the next click of
 * the user, but it would open a visible browser window each time.
 */
export class LinkPermission {
  private lastClick = -Infinity;

  /** Must be called for every "input-event" of the page. */
  inputReceived(input: InputEvent): void {
    if (isClick(input)) {
      // Counts only forward, unlike Date.now().
      this.lastClick = performance.now();
    }
  }

  /** Returns whether a link may open now, and uses up the click. */
  use(): boolean {
    const allowed = performance.now() - this.lastClick <= VALID_FOR_MS;
    this.lastClick = -Infinity;
    return allowed;
  }
}

/** Links open with the left or middle mouse button, or with Enter. */
function isClick(input: InputEvent): boolean {
  // Electron's types do not mention that these fields are there as well.
  const { type, button, key } = input as InputEvent & {
    button?: string;
    key?: string;
  };
  return (
    (type === 'mouseUp' && (button === 'left' || button === 'middle')) ||
    ((type === 'keyDown' || type === 'rawKeyDown') && key === 'Enter')
  );
}
