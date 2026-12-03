/**
 * Saves `content` as a file named `fileName` through a temporary object URL.
 */
export function downloadText(
  content: string,
  type: string,
  fileName: string
): void {
  const blob = new Blob([content], { type });
  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick so the download has started in every browser.
  setTimeout(() => window.URL.revokeObjectURL(blobUrl));
}

/** Replaces characters that are unsafe in file names and trims the result. */
export function safeFileName(name: string | null | undefined): string {
  const printable = Array.from(name || '')
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('');
  return printable
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Download name for a note: its source file name when set, otherwise its
 * title, always ending in one of `extensions` (the first one is added).
 */
export function noteDownloadFileName(
  note: { sourceFileName?: string | null; title?: string },
  extensions: string[],
  fallbackName: string
): string {
  const fromSource = safeFileName(note.sourceFileName);
  if (fromSource) {
    const extension = extensions.find((candidate) =>
      fromSource.toLowerCase().endsWith(candidate)
    );
    if (!extension) {
      return fromSource + extensions[0];
    }
    // A bare extension such as ".md" is not a usable name
    if (fromSource.length > extension.length) {
      return fromSource;
    }
  }
  return (safeFileName(note.title) || fallbackName) + extensions[0];
}
