/**
 * Command-line switches the app was started with. Release builds accept none:
 * Chromium and Node have switches, such as --remote-debugging-port, that let
 * another program run code inside the app, which the Keychain trusts.
 */
export function findSwitches(argv: readonly string[]): string[] {
  return argv.slice(1).filter((argument) => argument.startsWith('-'));
}
