import { builtinModules } from 'node:module';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const nodeModules = builtinModules.filter((name) => !name.startsWith('_'));
const coreMessage =
  'The core module must not depend on Electron or Node. Pass what it needs in from the main process.';

export default tseslint.config(
  { ignores: ['build/', 'out/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['scripts/**/*.mjs', '*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        fetch: 'readonly',
        performance: 'readonly',
        URL: 'readonly',
      },
    },
  },
  // Keeps src/core free of Electron and Node, so that it can be tested without
  // Electron and reused in another app. test/core-boundary.test.ts checks it.
  {
    files: ['src/core/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [...nodeModules, 'electron'].map((name) => ({
            name,
            message: coreMessage,
          })),
          patterns: [
            { group: ['node:*', 'electron/*'], message: coreMessage },
            { group: ['**/main/**', '**/preload/**'], message: coreMessage },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['process', 'Buffer', 'require', 'module', '__dirname'].map(
          (name) => ({ name, message: coreMessage })
        ),
      ],
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: coreMessage },
      ],
    },
  }
);
