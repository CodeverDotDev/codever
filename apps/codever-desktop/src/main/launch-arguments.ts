/**
 * Command-line switches the app was started with. Release builds accept none:
 * Chromium and Node have switches, such as --remote-debugging-port, that let
 * another program run code inside the app, which the Keychain trusts.
 *
 * argv[0] is the path of the app itself, so it is skipped.
 */
export function findSwitches(argv: readonly string[]): string[] {
  return argv.slice(1).filter((argument) => argument.startsWith('-'));
}
