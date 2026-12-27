export type Variant = 'release' | 'test' | 'dev';

/** Set by scripts/build.mjs when bundling. */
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
