import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CopiedText } from './copied-text';

let content: string;
let copied: CopiedText;

beforeEach(() => {
  vi.useFakeTimers();
  content = '';
  copied = new CopiedText({
    readText: async () => content,
    writeText: async (text) => void (content = text),
    clear: () => (content = ''),
  });
});
afterEach(() => vi.useRealTimers());

it('clears the clipboard after 60 seconds', async () => {
  await copied.copy('secret');
  await vi.advanceTimersByTimeAsync(59_999);
  expect(content).toBe('secret');
  await vi.advanceTimersByTimeAsync(1);
  expect(content).toBe('');
});

it('keeps what was copied since', async () => {
  await copied.copy('secret');
  content = 'other';
  await vi.advanceTimersByTimeAsync(60_000);
  expect(content).toBe('other');
  await copied.clear();
  expect(content).toBe('other');
});

it('starts again with every copy', async () => {
  await copied.copy('first');
  await vi.advanceTimersByTimeAsync(40_000);
  await copied.copy('second');
  await vi.advanceTimersByTimeAsync(40_000);
  expect(content).toBe('second');
  await vi.advanceTimersByTimeAsync(20_000);
  expect(content).toBe('');
});

it('can be cleared at once, for locking and quitting', async () => {
  await copied.copy('secret');
  await copied.clear();
  expect(content).toBe('');
  // Something the user copied outside the app, with the same text.
  content = 'secret';
  await vi.advanceTimersByTimeAsync(60_000);
  expect(content).toBe('secret');
});

it('also clears a copy that is still being written', async () => {
  let finish = () => {};
  const slow = new Promise<void>((done) => (finish = done));
  copied = new CopiedText({
    readText: async () => content,
    writeText: async (text) => {
      await slow;
      content = text;
    },
    clear: () => (content = ''),
  });
  const copying = copied.copy('secret');
  const clearing = copied.clear();
  // Enough time for a clear() that does not wait to finish too early.
  await vi.advanceTimersByTimeAsync(1);
  finish();
  await Promise.all([copying, clearing]);
  expect(content).toBe('');
});

it('does not clear a copy made while it is clearing', async () => {
  await copied.copy('first');
  const clearing = copied.clear();
  await copied.copy('first');
  await clearing;
  expect(content).toBe('first');
});
