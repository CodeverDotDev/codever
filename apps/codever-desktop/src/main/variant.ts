/**
 * - release: what users get, with all protections
 * - test: for Playwright, which needs the debugging options that release
 *   builds refuse
 * - dev: for `npm start`, with developer tools
 */
export type Variant = 'release' | 'test' | 'dev';

/**
 * Not a real variable: scripts/build.mjs replaces it with the text when
 * bundling. Nobody can change it when starting the app, as would be possible
 * with an environment variable.
 */
declare const __VARIANT__: Variant;

export const variant: Variant = __VARIANT__;

/**
 * The name decides the vault folder and the Keychain entry. Development and
 * test builds have their own, so they never touch a real vault.
 */
export const appName = {
  release: 'Codever Vault',
  test: 'Codever Vault Test',
  dev: 'Codever Vault Dev',
}[variant];
