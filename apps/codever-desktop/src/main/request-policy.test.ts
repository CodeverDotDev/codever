import { expect, it } from 'vitest';
import { isAllowedRequest, isExternalLink } from './request-policy';

it.each([
  ['app://vault/index.html', 'mainFrame'],
  ['app://vault/main.js', 'script'],
  ['data:image/png;base64,AA', 'image'],
  ['blob:app://vault/1', 'image'],
])('allows %s as %s', (url, type) => {
  expect(isAllowedRequest(url, type)).toBe(true);
});

it.each([
  ['https://www.codever.dev/a.png', 'image'],
  ['http://localhost:3000/', 'xhr'],
  ['wss://example.com/', 'webSocket'],
  ['file:///etc/passwd', 'image'],
  ['app://vault.example.com/', 'image'],
  ['data:text/html,x', 'subFrame'],
  ['blob:app://vault/1', 'script'],
])('blocks %s as %s', (url, type) => {
  expect(isAllowedRequest(url, type)).toBe(false);
});

it('opens only web and email links in the system', () => {
  expect(isExternalLink('https://www.codever.dev')).toBe(true);
  expect(isExternalLink('http://example.com')).toBe(true);
  expect(isExternalLink('mailto:a@example.com')).toBe(true);
  for (const url of [
    'file:///Applications/Calculator.app',
    'smb://server/share',
    'javascript:alert(1)',
    'app://vault/index.html',
    'no url',
  ]) {
    expect(isExternalLink(url)).toBe(false);
  }
});
