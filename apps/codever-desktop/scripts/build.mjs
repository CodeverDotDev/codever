// Bundles the app into build/<variant>: `node scripts/build.mjs dev|test|release`
//
// The result is a complete Electron app folder:
//   package.json   its "main" tells Electron which file to start
//   main.cjs       the main process
//   preload.cjs    the preload script
//   renderer/      the built Angular project codever-vault
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const variant = process.argv[2];
if (!['dev', 'test', 'release'].includes(variant)) {
  throw new Error('Usage: node scripts/build.mjs dev|test|release');
}

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'build', variant);
const renderer = path.join(root, '../codever-ui/dist-vault/browser');
const { version, description, license } = JSON.parse(
  await readFile(path.join(root, 'package.json'), 'utf8')
);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

// esbuild puts each entry point and everything it imports, such as libsodium,
// into one file, so the app needs no node_modules. "electron" stays outside
// because Electron provides it at runtime. Both files are CommonJS (.cjs),
// which sandboxed preload scripts require.
await build({
  entryPoints: {
    main: path.join(root, 'src/main/main.ts'),
    preload: path.join(root, 'src/preload/preload.ts'),
  },
  outdir: out,
  outExtension: { '.js': '.cjs' },
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
  external: ['electron'],
  define: { __VARIANT__: JSON.stringify(variant) },
  minifySyntax: variant === 'release',
});
await cp(renderer, path.join(out, 'renderer'), { recursive: true });
await writeFile(
  path.join(out, 'package.json'),
  JSON.stringify(
    {
      name: 'codever-vault',
      productName: 'Codever Vault',
      version,
      description,
      license,
      author: 'Codever',
      main: 'main.cjs',
    },
    null,
    2
  )
);
console.log(`Built ${path.relative(root, out)}`);
