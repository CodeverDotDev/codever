/*
 * Serves the Angular files of the vault at app://vault/.
 *
 * Electron could also load them from disk with file:// or from a local web
 * server. file:// pages have more rights than they need and no real origin,
 * and other programs could reach a server. With our own scheme we decide which
 * files exist and can send security headers, as nginx does for the web app.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Protocol } from 'electron';

export const APP_ORIGIN = 'app://vault';
export const START_URL = `${APP_ORIGIN}/index.html`;

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Tells Chromium what the page may load and run. Everything is forbidden
// ('none') unless it is listed, and 'self' is app://vault. Scripts inside the
// HTML do not run, so a script hidden in a note would have no effect.
// Styles need 'unsafe-inline' for Angular component styles and KaTeX.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Maps an app URL to a file below `root`, or null if it is not one. Without
 * the check, "app://vault/..%2f..%2f" could reach any file on the computer
 * (path traversal).
 */
export function resolveAppFile(root: string, url: string): string | null {
  let pathname: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'app:' || parsed.host !== 'vault') {
      return null;
    }
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  const file = path.resolve(root, `.${pathname}`);
  const isBelowRoot = file.startsWith(path.resolve(root) + path.sep);
  return isBelowRoot && !pathname.includes('\0') ? file : null;
}

/**
 * Answers requests for app:// URLs, like a small static web server inside the
 * app. No network is involved.
 */
export function handleAppProtocol(protocol: Protocol, root: string): void {
  protocol.handle('app', async (request) => {
    const file =
      request.method === 'GET' ? resolveAppFile(root, request.url) : null;
    const contentType = file && CONTENT_TYPES[path.extname(file)];
    if (!file || !contentType) {
      return new Response('Not found', { status: 404 });
    }
    try {
      return new Response(new Uint8Array(await readFile(file)), {
        headers: {
          'Content-Type': contentType,
          'Content-Security-Policy': CONTENT_SECURITY_POLICY,
          'X-Content-Type-Options': 'nosniff',
          'X-DNS-Prefetch-Control': 'off',
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}
