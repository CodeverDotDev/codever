/**
 * True for a left click without a modifier key. Clicks with Ctrl/Cmd, Shift or
 * Alt are left to the browser, which opens the link in a new tab or window.
 */
export const isPlainPrimaryClick = (event: MouseEvent): boolean =>
  event.button === 0 &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.shiftKey &&
  !event.altKey;
