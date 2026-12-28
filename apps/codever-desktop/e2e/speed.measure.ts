import { readFile, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { prepareEncryption } from '../src/core/encryption';
import {
  createUuid,
  openWithPassphrase,
  parseVaultHeader,
} from '../src/core/keys';
import type { NoteBody } from '../src/core/note';
import { encryptNote } from '../src/core/note-record';
import type { VaultWindow } from './vault-test';
import { expect, launch, openPage, test } from './vault-test';

/*
 * Measures how fast a full vault is: `npm run measure:notes`
 *
 * Not one of the normal tests, because the times depend on the computer and on
 * what else it is doing.
 */
const NOTES = 2000;
const SEARCH_LIMIT_MS = 200;
const RUNS = 3;

const PASSPHRASE = 'a long passphrase';
const WORDS =
  'account bank code document family garden house insurance key letter money number office password question recovery server travel über value'.split(
    ' '
  );

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Text of about this length. Every note gets a different one. */
function createText(seed: number, length: number): string {
  let text = '';
  for (let i = seed; text.length < length; i += 1 + (seed % 7)) {
    text += `${WORDS[i % WORDS.length]}${i % 10 ? ' ' : '.\n'}`;
  }
  return text;
}

/** Fills a vault with files like those the app writes, only much faster. */
async function fillVault(folder: string): Promise<void> {
  const vault = path.join(folder, 'vault');
  const header = parseVaultHeader(
    await readFile(path.join(vault, 'vault.json'), 'utf8')
  );
  await prepareEncryption();
  const vaultKey = openWithPassphrase(header, PASSPHRASE);
  for (let i = 0; i < NOTES; i++) {
    const id = createUuid();
    const date = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
    const body: NoteBody = {
      // Up to 6,000 characters, 3,000 on average.
      content: `${createText(i, (i * 37) % 6000)} single${i}end`,
      contentType: 'markdown',
    };
    const record = encryptNote(
      vaultKey,
      header.vaultId,
      { id, revision: 1 },
      {
        meta: {
          title: `Note ${i}`,
          tags: [`tag${i % 40}`, i % 2 ? 'odd' : 'even'],
          createdAt: date,
          updatedAt: date,
        },
        body,
      }
    );
    await writeFile(
      path.join(vault, 'notes', `${id}.json`),
      JSON.stringify(record, null, 2)
    );
  }
}

const setPassphrase = (page: Page) =>
  page.evaluate(async (passphrase) => {
    const { vault } = window as unknown as VaultWindow;
    const setup = await vault.beginSetup(passphrase);
    if (setup.ok) {
      const { recoveryKey, requestedGroup } = setup.value;
      await vault.confirmRecoveryKey(
        recoveryKey.split('-')[requestedGroup - 1]
      );
    }
  }, PASSPHRASE);

/**
 * The time from starting the app until the list of notes is there. On a real
 * start, macOS may add a little for checking the app.
 */
async function measureOpening(folder: string, notes: number): Promise<number> {
  const start = performance.now();
  const app = await launch(folder);
  const page = await openPage(app);
  await page.getByLabel('Search all notes').waitFor();
  const time = performance.now() - start;
  await expect(page.locator('[data-notes] button')).toHaveCount(notes);
  await app.close();
  return time;
}

/**
 * Types a search, and measures inside the page: "answer" is the main process
 * alone, and "shown" is from the key press until the list has changed and the
 * window was drawn again.
 */
const measureSearch = (page: Page, text: string, expected: number) =>
  page.evaluate(
    async ([text, expected]) => {
      const { vault } = window as unknown as VaultWindow;
      const input =
        document.querySelector<HTMLInputElement>('input[type=search]')!;
      const shown = () =>
        document.querySelectorAll('[data-notes] button').length;
      const nextFrame = () =>
        new Promise((done) => requestAnimationFrame(done));

      let start = performance.now();
      await vault.listNotes({ text });
      const answer = performance.now() - start;

      start = performance.now();
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      while (shown() !== expected) {
        if (performance.now() - start > 10_000) {
          throw new Error(`"${text}": ${shown()} notes, not ${expected}`);
        }
        await nextFrame();
      }
      // The callback runs before drawing, so the next one is after it.
      await nextFrame();
      return { answer, shown: performance.now() - start };
    },
    [text, expected] as const
  );

test('a vault with many notes is fast', async ({ app, page, folder }) => {
  test.setTimeout(120_000);
  await setPassphrase(page);
  await app.close();
  const empty: number[] = [];
  const full: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    empty.push(await measureOpening(folder, 0));
  }
  await fillVault(folder);
  for (let run = 0; run < RUNS; run++) {
    full.push(await measureOpening(folder, NOTES));
  }
  console.log(`${cpus()[0].model}, ${NOTES} notes`);
  console.log(`opening, empty vault: ${Math.round(median(empty))} ms`);
  console.log(`opening, full vault: ${Math.round(median(full))} ms`);

  const again = await launch(folder);
  const list = await openPage(again);
  await list.getByLabel('Search all notes').waitFor();
  const searches: [string, number][] = [
    ['single1234end', 1],
    ['notfoundanywhere', 0],
    ['', NOTES],
    ['UBER single7end', 1],
    ['odd', NOTES / 2],
    ['no', NOTES],
  ];
  const slow: string[] = [];
  for (const [text, expected] of searches) {
    const times = [];
    for (let run = 0; run < RUNS; run++) {
      times.push(await measureSearch(list, text, expected));
      // Another result, so that the next run has to change the list again.
      await measureSearch(list, 'tag7', NOTES / 40);
    }
    const answer = median(times.map((time) => time.answer));
    const shown = median(times.map((time) => time.shown));
    console.log(
      `search "${text}", ${expected} found: ` +
        `answer ${Math.round(answer)} ms, shown ${Math.round(shown)} ms`
    );
    if (answer > SEARCH_LIMIT_MS) {
      slow.push(text);
    }
  }
  const memory = await again.evaluate(({ app }) =>
    app
      .getAppMetrics()
      .map(({ type, memory }) => `${type} ${memory.workingSetSize >> 10} MB`)
  );
  console.log(`memory: ${memory.join(', ')}`);
  await again.close();
  expect(slow).toEqual([]);
});
