import { chmod, readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import type { VaultWindow } from './vault-test';
import { expect, restarted, test } from './vault-test';

const PASSPHRASE = 'a long passphrase';

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

async function createNote(
  page: Page,
  title: string,
  content: string
): Promise<void> {
  await button(page, 'New note').click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Content (Markdown)').fill(content);
  await button(page, 'Save').click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

const draftFiles = (folder: string) =>
  readdir(path.join(folder, 'vault/drafts'));

test('notes are written, found, changed and deleted', async ({
  page,
  folder,
}) => {
  await createNote(page, 'Bank', 'Ask for **Anna**');
  await expect(page.locator('strong')).toHaveText('Anna');
  await button(page, '← All notes').click();
  await createNote(page, 'Garden', 'Water the *tomatoes*');
  await button(page, '← All notes').click();

  const list = page.locator('[data-notes] button');
  await expect(list).toHaveCount(2);
  await page.getByLabel('Search all notes').fill('anna');
  await expect(list).toHaveCount(1);
  await list.click();
  await button(page, 'Edit').click();
  await page.getByLabel('Content (Markdown)').fill('Ask for Berta');
  await button(page, 'Save').click();
  await expect(page.getByText('Ask for Berta')).toBeVisible();

  await button(page, 'Delete…').click();
  await button(page, 'Delete note').click();
  await page.getByLabel('Search all notes').fill('');
  await expect(list).toHaveCount(1);
  const notes = path.join(folder, 'vault/notes');
  const records = await Promise.all(
    (
      await readdir(notes)
    ).map(async (name) =>
      JSON.parse(await readFile(path.join(notes, name), 'utf8'))
    )
  );
  const deleted = records.filter((record) => record.deleted);
  expect(deleted).toHaveLength(1);
  expect(Object.keys(deleted[0]).sort()).toEqual([
    'deleted',
    'formatVersion',
    'id',
    'revision',
  ]);
});

test('remote content is not loaded, and links open in the system', async ({
  page,
  openedLinks,
}) => {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? '');
    response.end('ok');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await createNote(
      page,
      'Remote',
      [
        `![pixel](${origin}/image.png)`,
        `<img src="${origin}/html.png" srcset="${origin}/large.png 2x">`,
        `<video src="${origin}/video.mp4" autoplay></video>`,
        `<div style="background: url(${origin}/background.png)">styled</div>`,
        `<style>body { background: url(${origin}/style.png) }</style>`,
        `[site](${origin}/site)`,
      ].join('\n\n')
    );
    await page.waitForTimeout(500);
    await expect(page.locator('.vault-note img')).toHaveCount(0);
    await page.getByRole('link', { name: `${origin}/image.png` }).click();
    await page.getByRole('link', { name: 'site', exact: true }).click();
    await expect
      .poll(openedLinks)
      .toEqual([`${origin}/image.png`, `${origin}/site`]);
    await expect(page.getByRole('heading', { name: 'Remote' })).toBeVisible();
    expect(requests).toEqual([]);
  } finally {
    server.close();
  }
});

test('changes are recovered after the app was killed', async ({
  app,
  page,
  folder,
}) => {
  await createNote(page, 'Bank', 'Saved text');
  await button(page, 'Edit').click();
  await page.getByLabel('Content (Markdown)').fill('Unsaved text');
  await expect.poll(() => draftFiles(folder)).toHaveLength(1);
  const [name] = await draftFiles(folder);
  expect(
    await readFile(path.join(folder, 'vault/drafts', name), 'utf8')
  ).not.toContain('Unsaved');
  const closed = app.waitForEvent('close');
  // Like a crash: the app gets no chance to do anything.
  app.process().kill('SIGKILL');
  await closed;

  await restarted(folder, async (again) => {
    await expect(again.locator('[data-draft]')).toContainText('Bank');
    await button(again, 'Continue editing').click();
    await expect(again.getByLabel('Content (Markdown)')).toHaveValue(
      'Unsaved text'
    );
    await button(again, 'Save').click();
    await expect(again.getByText('Unsaved text')).toBeVisible();
    expect(await draftFiles(folder)).toEqual([]);
  });
});

test('changes typed just before quitting or closing are kept', async ({
  app,
  page,
  folder,
}) => {
  await button(page, 'New note').click();
  await page.getByLabel('Title', { exact: true }).fill('Typed before quit');
  await app.close();

  await restarted(folder, async (again, secondApp) => {
    await expect(again.locator('[data-draft]')).toContainText(
      'Typed before quit'
    );
    await button(again, 'Continue editing').click();
    await again
      .getByLabel('Title', { exact: true })
      .fill('Typed before closing');
    const closed = secondApp.waitForEvent('close');
    await secondApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].close()
    );
    await closed;
  });

  await restarted(folder, async (again) => {
    await expect(again.locator('[data-draft]')).toContainText(
      'Typed before closing'
    );
  });
});

/**
 * Answers system dialogs with their first button, since a test cannot click in
 * them. Returns a function for the messages shown so far.
 */
async function answerDialogs(
  app: ElectronApplication
): Promise<() => Promise<string[]>> {
  await app.evaluate(({ dialog }) => {
    const shown: string[] = [];
    Object.assign(globalThis, { shownDialogs: shown });
    dialog.showMessageBox = (async (...args: unknown[]) => {
      shown.push((args.at(-1) as { message: string }).message);
      return { response: 0, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  });
  return () =>
    app.evaluate(
      () => (globalThis as unknown as { shownDialogs: string[] }).shownDialogs
    );
}

/** The page then never says whether it has saved its changes. */
const stopAnswering = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as VaultWindow).vault.onSaveDrafts(() => undefined);
  });

test('quitting asks first if changes cannot be saved', async ({
  app,
  page,
  folder,
}) => {
  const shownDialogs = await answerDialogs(app);
  const quit = () => app.evaluate(({ app }) => app.quit());
  const drafts = path.join(folder, 'vault/drafts');
  await button(page, 'New note').click();
  // Nothing can be created in the folder, as on a full disk.
  await chmod(drafts, 0o500);
  try {
    await page.getByLabel('Title', { exact: true }).fill('Not lost');
    await quit();
    await expect
      .poll(shownDialogs)
      .toEqual(['Your latest changes could not be saved.']);
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(
      'Not lost'
    );
  } finally {
    await chmod(drafts, 0o700);
  }
  const closed = app.waitForEvent('close');
  await quit().catch(() => undefined);
  await closed;
  expect(await draftFiles(folder)).toHaveLength(1);
});

test('quitting asks first if it is not known whether changes are saved', async ({
  app,
  page,
}) => {
  const shownDialogs = await answerDialogs(app);
  await button(page, 'New note').click();
  await page.getByLabel('Title', { exact: true }).fill('Still there');
  await stopAnswering(page);
  await app.evaluate(({ app }) => app.quit());
  await expect
    .poll(shownDialogs)
    .toEqual(['Your latest changes may not be saved.']);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(
    'Still there'
  );
  // "Quit anyway", so that the test can end.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({
      response: 1,
      checkboxChecked: false,
    })) as typeof dialog.showMessageBox;
  });
});

/** Turns on the app lock without the screens, which have their own test. */
const turnOnAppLock = (page: Page) =>
  page.evaluate(async (passphrase) => {
    const { vault } = window as unknown as VaultWindow;
    const setup = await vault.beginSetup(passphrase);
    if (setup.ok) {
      const { recoveryKey, requestedGroup } = setup.value;
      await vault.confirmRecoveryKey(
        recoveryKey.split('-')[requestedGroup - 1]
      );
    }
    return (await vault.turnOnAppLock(passphrase)).ok;
  }, PASSPHRASE);

const suspend = (app: ElectronApplication) =>
  app.evaluate(({ powerMonitor }) => {
    // Both come together when a Mac goes to sleep.
    powerMonitor.emit('suspend');
    powerMonitor.emit('lock-screen');
  });

test('changes typed just before locking are kept, and copies cleared', async ({
  app,
  page,
}) => {
  // Not the real clipboard, which belongs to whoever runs the tests.
  await app.evaluate(({ clipboard }) => {
    const fake = { text: '' };
    Object.assign(globalThis, { fakeClipboard: fake });
    clipboard.writeText = async (text) => void (fake.text = text);
    clipboard.readText = async () => fake.text;
    clipboard.clear = () => void (fake.text = '');
  });
  const copied = () =>
    app.evaluate(
      () =>
        (globalThis as unknown as { fakeClipboard: { text: string } })
          .fakeClipboard.text
    );
  expect(await turnOnAppLock(page)).toBe(true);

  await createNote(page, 'Bank', '```\nsecret code\n```');
  await page.locator('pre').hover();
  await page.getByTitle('Copy code').click();
  await expect.poll(copied).toBe('secret code');
  await button(page, 'Edit').click();
  await page.getByLabel('Content (Markdown)').fill('Typed before sleep');
  await suspend(app);
  await expect(page.getByText('The vault is locked.')).toBeVisible();
  await expect.poll(copied).toBe('');
  await expect(page.getByText('Bank')).toHaveCount(0);

  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await button(page, 'Unlock').click();
  await button(page, 'Continue editing').click();
  await expect(page.getByLabel('Content (Markdown)')).toHaveValue(
    'Typed before sleep'
  );
});

test('locking removes a note from the screen although the page hangs', async ({
  app,
  page,
}) => {
  expect(await turnOnAppLock(page)).toBe(true);
  await createNote(page, 'Bank', 'Still on the screen');
  const shownDialogs = await answerDialogs(app);
  await page.evaluate(() => {
    setTimeout(() => {
      for (;;);
    });
  });
  await suspend(app);
  // Playwright does not follow a page to its new process, so this asks Electron.
  // While the page hangs, there is no answer at all.
  const shownText = () =>
    app.evaluate(({ BrowserWindow }) => {
      const { webContents } = BrowserWindow.getAllWindows()[0];
      const text = webContents
        .executeJavaScript('document.body.innerText')
        // Fails if the page is replaced in this moment.
        .catch(() => 'hangs');
      const wait = new Promise((done) => setTimeout(() => done('hangs'), 300));
      return Promise.race([text, wait]);
    });
  await expect.poll(shownText).toContain('The vault is locked.');
  expect(await shownText()).not.toContain('Bank');
  expect(await shownDialogs()).toEqual([
    'Your latest changes may not be saved.',
  ]);
});

test('a note cannot cover the app around it', async ({ page, openedLinks }) => {
  const cover = 'position:fixed;inset:0;z-index:9999';
  await createNote(
    page,
    'Cover',
    `<a href="https://example.com/" style="${cover}">style</a>\n\n` +
      '<a href="https://example.com/" class="position-fixed top-0 vw-100 vh-100">class</a>\n\n' +
      `<div style="${cover};background:white">Enter your passphrase</div>`
  );
  // A click hits what is on top. Playwright fails if that is something else.
  await button(page, 'Edit').click({ timeout: 3000 });
  await expect(page.getByLabel('Content (Markdown)')).toBeVisible();
  expect(await openedLinks()).toEqual([]);
});

test('a file is imported', async ({ page }) => {
  const choosing = page.waitForEvent('filechooser');
  await button(page, 'Import a file').click();
  await (
    await choosing
  ).setFiles({
    name: 'model.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Forecast $x^2$'),
  });
  await expect(page.getByText('is unchanged and still readable')).toBeVisible();
  await button(page, 'Save').click();
  await expect(page.getByRole('heading', { name: 'Forecast' })).toBeVisible();
  await expect(page.locator('.katex')).toHaveCount(1);
});
