import { spawn } from 'node:child_process';
import { expect, test, TEST_BUILD } from './vault-test';

test('a second start shows the running app instead', async ({ app, page }) => {
  await expect(page).toHaveTitle('Codever Vault');
  const { program, folder } = await app.evaluate(({ app: electronApp }) => ({
    program: process.execPath,
    folder: electronApp.getPath('userData'),
  }));
  // Minimizing is animated on macOS, so wait until it is finished.
  await app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    return new Promise<void>((done) => {
      window.once('minimize', () => done());
      window.minimize();
    });
  });

  // Playwright cannot start this one, since it quits immediately.
  const second = spawn(program, [TEST_BUILD], {
    env: {
      ...process.env,
      // Set in terminals of some editors, and would start Node instead.
      ELECTRON_RUN_AS_NODE: undefined,
      CODEVER_VAULT_TEST_DIR: folder,
    },
  });
  let output = '';
  second.stderr.on('data', (data) => (output += data));
  const exitCode = await new Promise((done) => second.on('close', done));

  expect(exitCode).toBe(0);
  expect(output).toContain('[vault] already running');
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((window) => window.isMinimized())
      )
    )
    .toEqual([false]);
});
