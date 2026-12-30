import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DraftRequest } from './draft-request';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('waits for the answer of the page', async () => {
  const request = new DraftRequest(() => true);
  const done = vi.fn();
  const waiting = request.send().then(done);
  await vi.advanceTimersByTimeAsync(500);
  expect(done).not.toHaveBeenCalled();
  request.answered(true);
  await waiting;
  expect(done).toHaveBeenCalledWith('saved');
  expect(vi.getTimerCount()).toBe(0);

  const failing = request.send();
  request.answered(false);
  expect(await failing).toBe('failed');
});

it('goes on after a second without an answer', async () => {
  const request = new DraftRequest(() => true);
  const done = vi.fn();
  void request.send().then(done);
  await vi.advanceTimersByTimeAsync(999);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledWith('no-answer');
});

it('does not wait without a page', async () => {
  // And nothing can be lost, so nobody has to be asked before quitting.
  expect(await new DraftRequest(() => false).send()).toBe('saved');
  expect(vi.getTimerCount()).toBe(0);
});

it('asks once for calls at the same time, and again later', async () => {
  const ask = vi.fn(() => true);
  const request = new DraftRequest(ask);
  const both = Promise.all([request.send(), request.send()]);
  expect(ask).toHaveBeenCalledTimes(1);
  request.answered(true);
  await both;
  void request.send();
  expect(ask).toHaveBeenCalledTimes(2);
});
