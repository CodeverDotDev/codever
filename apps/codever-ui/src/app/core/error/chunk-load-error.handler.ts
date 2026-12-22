import { DOCUMENT, ErrorHandler, Injectable, inject } from '@angular/core';

/**
 * Global error handler that recovers from lazy chunks that fail to load.
 *
 * This happens when the browser is still running an older version of the app
 * (old `main-*.js`) that references lazy-loaded chunks by their old
 * content-hash file names. After a new deployment those files no longer exist on
 * the server, so navigating to a lazy-loaded route (notes, search, ...) fails and
 * the navigation appears to "stall".
 *
 * When we detect such an error we force a full page reload so the browser
 * fetches the fresh `index.html` together with the up-to-date chunk file names.
 * The time of the last reload is kept in `sessionStorage` to prevent a reload
 * loop when the chunk is still missing afterwards. It expires, so a tab that
 * stays open recovers from later deployments too.
 */
@Injectable()
export class ChunkLoadErrorHandler implements ErrorHandler {
  private static readonly RELOADED_AT_KEY = 'codever-chunk-reloaded-at';
  private static readonly RELOAD_PAUSE_MS = 60 * 1000;

  /**
   * The build uses native `import()`, whose error message differs per browser.
   * The webpack messages are kept in case the bundler changes again.
   */
  private static readonly CHUNK_ERROR_PATTERNS = [
    /Failed to fetch dynamically imported module/i, // Chrome, Edge
    /error loading dynamically imported module/i, // Firefox
    /Importing a module script failed/i, // Safari
    /is not a valid JavaScript MIME type/i, // Safari, HTML served for a chunk
    /ChunkLoadError/i,
    /Loading (CSS )?chunk [\w-]+ failed/i,
  ];

  private readonly document = inject(DOCUMENT);

  handleError(error: unknown): void {
    if (
      ChunkLoadErrorHandler.isChunkLoadError(error) &&
      !this.reloadedRecently()
    ) {
      sessionStorage.setItem(
        ChunkLoadErrorHandler.RELOADED_AT_KEY,
        String(Date.now())
      );
      this.document.location.reload();
      return;
    }

    // Fall back to the default behaviour for every other error.
    console.error(error);
  }

  private reloadedRecently(): boolean {
    const reloadedAt = Number(
      sessionStorage.getItem(ChunkLoadErrorHandler.RELOADED_AT_KEY)
    );
    return Date.now() - reloadedAt < ChunkLoadErrorHandler.RELOAD_PAUSE_MS;
  }

  private static isChunkLoadError(error: unknown): boolean {
    const message =
      error instanceof Error
        ? `${error.name} ${error.message}`
        : String((error as { message?: string })?.message ?? error ?? '');

    return ChunkLoadErrorHandler.CHUNK_ERROR_PATTERNS.some((pattern) =>
      pattern.test(message)
    );
  }
}
