import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ChunkLoadErrorHandler } from './chunk-load-error.handler';

const chunkError = new TypeError(
  'Failed to fetch dynamically imported module: https://www.codever.dev/chunk-BWyaE9rS.js'
);

describe('ChunkLoadErrorHandler', () => {
  const reload = vi.fn();
  let handler: ChunkLoadErrorHandler;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reload.mockClear();
    sessionStorage.clear();
    // Only the handler is created, so a document with just a location is enough.
    handler = TestBed.configureTestingModule({
      providers: [
        ChunkLoadErrorHandler,
        { provide: DOCUMENT, useValue: { location: { reload } } },
      ],
    }).inject(ChunkLoadErrorHandler);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it.each([
    chunkError,
    new TypeError('error loading dynamically imported module: /chunk-a.js'),
    new TypeError('Importing a module script failed.'),
    new TypeError("'text/html' is not a valid JavaScript MIME type."),
    new Error('Loading chunk 619 failed.'),
  ])('reloads the page for: $message', (error) => {
    handler.handleError(error);

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('only logs other errors', () => {
    const error = new TypeError('Failed to fetch');

    handler.handleError(error);

    expect(reload).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(error);
  });

  it('does not loop when the chunk is still missing after the reload', () => {
    handler.handleError(chunkError);
    handler.handleError(new Error('unrelated'));
    handler.handleError(chunkError);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(chunkError);
  });

  it('reloads again for a later deployment in the same tab', () => {
    handler.handleError(chunkError);
    vi.advanceTimersByTime(60 * 60 * 1000);
    handler.handleError(chunkError);

    expect(reload).toHaveBeenCalledTimes(2);
  });
});
