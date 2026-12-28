import type { InputEvent } from 'electron';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LinkPermission } from './link-permission';

let links: LinkPermission;
const input = (event: object) => links.inputReceived(event as InputEvent);

beforeEach(() => {
  vi.useFakeTimers();
  links = new LinkPermission();
});
afterEach(() => vi.useRealTimers());

it('refuses links without any input', () => {
  expect(links.use()).toBe(false);
});

it.each([
  { type: 'mouseUp', button: 'left' },
  { type: 'mouseUp', button: 'middle' },
  { type: 'keyDown', key: 'Enter' },
  { type: 'rawKeyDown', key: 'Enter' },
])('allows one link after %o', (event) => {
  input(event);
  expect(links.use()).toBe(true);
  expect(links.use()).toBe(false);
});

it.each([
  { type: 'mouseMove' },
  { type: 'mouseDown', button: 'left' },
  { type: 'mouseUp', button: 'right' },
  { type: 'keyDown', key: 'x' },
  { type: 'keyUp', key: 'Enter' },
])('refuses links after %o', (event) => {
  input(event);
  expect(links.use()).toBe(false);
});

it('forgets a click after a second', () => {
  input({ type: 'mouseUp', button: 'left' });
  vi.advanceTimersByTime(1000);
  expect(links.use()).toBe(true);
  input({ type: 'mouseUp', button: 'left' });
  vi.advanceTimersByTime(1001);
  expect(links.use()).toBe(false);
});
