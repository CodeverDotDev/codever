import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

const eslint = new ESLint({ cwd: new URL('..', import.meta.url).pathname });

async function lintCore(code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, {
    filePath: 'src/core/example.ts',
  });
  return result.messages.map(({ ruleId }) => ruleId);
}

it.each([
  ["import 'electron';", 'no-restricted-imports'],
  ["import 'fs';", 'no-restricted-imports'],
  ["import 'node:fs/promises';", 'no-restricted-imports'],
  ["import '../main/window';", 'no-restricted-imports'],
  ["void import('electron');", 'no-restricted-syntax'],
  ['export const a = process.env;', 'no-restricted-globals'],
  ['export const a = Buffer.from([]);', 'no-restricted-globals'],
])('lint refuses %s in the core module', async (code, rule) => {
  expect(await lintCore(code)).toEqual([rule]);
});

it('lint accepts libsodium in the core module', async () => {
  expect(await lintCore("import 'libsodium-wrappers-sumo';")).toEqual([]);
});
