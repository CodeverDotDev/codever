import { expect, it } from 'vitest';
import { resolveAppFile } from './app-protocol';

const ROOT = '/app/renderer';

it('maps app URLs to files of the app', () => {
  expect(resolveAppFile(ROOT, 'app://vault/index.html')).toBe(
    '/app/renderer/index.html'
  );
  expect(resolveAppFile(ROOT, 'app://vault/media/a%20b.woff2?x=1')).toBe(
    '/app/renderer/media/a b.woff2'
  );
  // The URL parser resolves this one, so it stays below the root.
  expect(resolveAppFile(ROOT, 'app://vault/%2e%2e/main.cjs')).toBe(
    '/app/renderer/main.cjs'
  );
});

it.each([
  'app://vault/',
  'app://vault/..%2f..%2fetc/passwd',
  'app://vault/..%2frenderer-other/index.html',
  'app://vault/index.html%00.png',
  'app://vault/%',
  'app://other/index.html',
  'file:///app/renderer/index.html',
  'no url',
])('refuses %s', (url) => {
  expect(resolveAppFile(ROOT, url)).toBeNull();
});
