import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from './vault-test';

const APP_URL = 'app://vault/index.html';

test('test builds have their own name and folder', async ({ app, page }) => {
  await expect(page).toHaveTitle('Codever Vault');
  const { name, folder } = await app.evaluate(({ app: electronApp }) => ({
    name: electronApp.getName(),
    folder: electronApp.getPath('userData'),
  }));
  expect(name).toBe('Codever Vault Test');
  expect(folder).toContain('codever-vault-');
});

test('the page has no access to Node or Electron', async ({ page }) => {
  const types = await page.evaluate(() =>
    ['require', 'process', 'module', 'Buffer', 'global', 'ipcRenderer'].map(
      (name) => typeof (globalThis as Record<string, unknown>)[name]
    )
  );
  expect(new Set(types)).toEqual(new Set(['undefined']));
  expect(
    await page.evaluate(() =>
      Object.keys((window as unknown as { vault: object }).vault)
    )
  ).toEqual([
    'getState',
    'retry',
    'unlock',
    'lock',
    'beginSetup',
    'beginRecoveryKey',
    'confirmRecoveryKey',
    'cancelRecoveryKey',
    'copyRecoveryKey',
    'saveRecoveryKey',
    'changePassphrase',
    'turnOnAppLock',
    'turnOffAppLock',
    'setLockPeriod',
    'listNotes',
    'getNote',
    'saveNote',
    'deleteNote',
    'saveDraft',
    'listDrafts',
    'getDraft',
    'discardDraft',
    'copyText',
    'getBackupInfo',
    'dismissBackupReminder',
    'createBackup',
    'chooseBackup',
    'checkBackup',
    'restoreBackup',
    'cancelRestore',
    'showPreviousVaults',
    'exportNotes',
    'onSaveDrafts',
  ]);
});

test('no request leaves the app', async ({ app, page }) => {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? '');
    response.end('ok');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;

  try {
    // Proves that a request would be noticed.
    await fetch(`${origin}/reachable`);
    expect(requests).toEqual(['/reachable']);

    await page.evaluate(async (base) => {
      await fetch(`${base}/fetch`).catch(() => undefined);
      navigator.sendBeacon(`${base}/beacon`);
      try {
        new WebSocket(`${base.replace('http', 'ws')}/socket`);
      } catch {
        // Refused by the Content Security Policy.
      }
      const add = (tag: string, attributes: Record<string, string>) => {
        const element = document.createElement(tag);
        Object.entries(attributes).forEach(([name, value]) =>
          element.setAttribute(name, value)
        );
        document.body.append(element);
      };
      add('img', { src: `${base}/image` });
      add('script', { src: `${base}/script` });
      add('iframe', { src: `${base}/frame` });
      add('link', { rel: 'stylesheet', href: `${base}/style` });
      add('link', { rel: 'preconnect', href: base });
      add('video', { src: `${base}/video` });
      await new Promise((done) => setTimeout(done, 1000));
    }, origin);

    // The session refuses requests as well, without the page's policy.
    const viaSession = await app.evaluate(
      ({ session }, url) =>
        session
          .fromPartition('vault')
          .fetch(url)
          .then(
            () => 'loaded',
            (error: Error) => error.message
          ),
      `${origin}/session`
    );
    expect(viaSession).toContain('ERR_BLOCKED_BY_CLIENT');
    expect(requests).toEqual(['/reachable']);
  } finally {
    server.close();
  }
});

test('navigation is blocked', async ({ page, openedLinks }) => {
  for (const url of [
    'http://127.0.0.1:9/away',
    'file:///etc/hosts',
    'data:text/html,away',
  ]) {
    await page.evaluate((target) => {
      window.location.href = target;
    }, url);
    await page.waitForTimeout(200);
    expect(page.url()).toBe(APP_URL);
  }
  // Locators would wait for the cancelled navigation to finish.
  expect(
    await page.evaluate(() => document.querySelector('h1')?.textContent)
  ).toBe('Codever Vault');
  // Nobody clicked, so nothing is handed to the system either.
  expect(await openedLinks()).toEqual([]);
});

test('new windows are blocked', async ({ app, page, openedLinks }) => {
  const results = await page.evaluate(() =>
    ['https://example.com/', 'file:///etc/hosts', 'about:blank'].map(
      (url) => window.open(url) === null
    )
  );
  expect(results).toEqual([true, true, true]);
  await page.waitForTimeout(200);
  expect(app.windows()).toHaveLength(1);
  expect(await openedLinks()).toEqual([]);
});

test('a clicked link opens in the system', async ({ page, openedLinks }) => {
  await page.evaluate(() => {
    document.body.innerHTML +=
      '<a href="https://www.codever.dev/" target="_blank">link</a>';
  });
  const link = page.getByRole('link', { name: 'link' });
  // Code can click as well, but only a real click comes through the system.
  await link.evaluate((element: HTMLElement) => element.click());
  await page.waitForTimeout(200);
  expect(await openedLinks()).toEqual([]);

  await link.click();
  await expect.poll(openedLinks).toEqual(['https://www.codever.dev/']);
  // The click does not open a second address.
  await page.evaluate(() => void window.open('https://example.com/?note=1'));
  await page.waitForTimeout(200);
  expect(await openedLinks()).toHaveLength(1);

  await link.focus();
  await page.keyboard.press('Enter');
  await expect.poll(openedLinks).toHaveLength(2);
  expect(page.url()).toBe(APP_URL);
});

test('a clicked link to a file or program does nothing', async ({
  page,
  openedLinks,
}) => {
  await page.evaluate(() => {
    document.body.innerHTML +=
      '<a href="file:///etc/hosts" target="_blank">file</a>' +
      '<a href="smb://127.0.0.1/share">share</a>';
  });
  for (const name of ['file', 'share']) {
    await page.getByRole('link', { name }).click({ noWaitAfter: true });
    await page.waitForTimeout(200);
  }
  expect(await openedLinks()).toEqual([]);
  expect(page.url()).toBe(APP_URL);
});

test('the menu opens the download page in the browser', async ({
  app,
  page,
  openedLinks,
}) => {
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()!.getMenuItemById('check-for-updates')!.click()
  );
  expect(await openedLinks()).toEqual([
    'https://github.com/CodeverDotDev/codever/releases',
  ]);
  expect(page.url()).toBe(APP_URL);
});

test('inline scripts and permissions are refused', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.body.append(script);
    document.body.insertAdjacentHTML(
      'beforeend',
      '<img src="data:x" onerror="window.injected = true">'
    );
    await new Promise((done) => setTimeout(done, 200));
    return {
      injected: 'injected' in window,
      camera: await navigator.mediaDevices
        .getUserMedia({ video: true })
        .then(() => 'granted')
        .catch((error: Error) => error.name),
      notifications: await Notification.requestPermission(),
    };
  });
  expect(result).toEqual({
    injected: false,
    camera: 'NotAllowedError',
    notifications: 'denied',
  });
});
