// Checks the packaged app: it starts, encryption and the Keychain work, and
// other programs cannot use it to run their own code.
//
// Every attack also runs against plain Electron with the test build, where it
// must succeed. Otherwise a passing check would prove nothing.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const packaged = path.join(
  root,
  `out/Codever Vault-darwin-${process.arch}/Codever Vault.app`
);
const plain = path.join(root, 'node_modules/electron/dist/Electron.app');
const testBuild = path.join(root, 'build/test');
const READY = '[vault] ready encryption=true keyStore=';
const KEY_STORE_WORKS = `${READY}true`;
const REFUSED = '[vault] refused';
// The second message appears if another program uses the default port.
const DEBUGGER = /Debugger listening|Starting inspector/;

// Everything the check writes goes here and is deleted at the end.
const work = await mkdtemp(path.join(tmpdir(), 'codever-vault-check-'));
let failed = 0;

const report = (name, ok, output = '') => {
  console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`);
  if (!ok) {
    failed += 1;
    console.log(output.replace(/^/gm, '         '));
  }
};

// A Mac app is a folder. This is the program file inside it.
const executable = (app) =>
  path.join(app, 'Contents/MacOS', path.basename(app, '.app'));

const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

// Only one release build can run at a time, also as a copy, because all of them
// use the same vault folder. The others would quit at once, and an attack that
// never ran would look blocked. So these starts wait for each other. Plain
// Electron gets its own folder each time and does not have to wait.
let lastRelease = Promise.resolve();
function start(app, options) {
  if (app === plain) {
    return run(app, options);
  }
  const result = lastRelease.then(() => run(app, options));
  lastRelease = result.catch(() => {});
  return result;
}

/**
 * Starts the app and waits until `until` is in its output, it ends, or the
 * time is over. `whileRunning` is called before it is stopped.
 */
async function run(
  app,
  { args = [], env = {}, until = READY, seconds = 8, whileRunning } = {}
) {
  const child = spawn(executable(app), args, {
    env: {
      ...process.env,
      // Set in terminals of some editors. Plain Electron would then not start
      // as an app. Checks that need it pass it in `env`.
      ELECTRON_RUN_AS_NODE: undefined,
      CODEVER_VAULT_TEST_DIR: await mkdtemp(path.join(work, 'data-')),
      ...env,
    },
  });
  let output = '';
  let ended = false;
  const finished = new Promise((done) => {
    const timer = setTimeout(done, seconds * 1000);
    const stop = () => {
      clearTimeout(timer);
      done();
    };
    const read = (data) => {
      output += data;
      if (output.includes(until)) {
        stop();
      }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('error', stop);
    child.on('close', () => {
      ended = true;
      stop();
    });
  });
  await finished;
  const extra = await whileRunning?.(child, () => output);
  if (!ended) {
    const closed = new Promise((done) => child.on('close', done));
    child.kill('SIGKILL');
    await closed;
  }
  if (output.includes('[vault] already running')) {
    throw new Error('Quit Codever Vault first, then run this check again.');
  }
  return { output, extra };
}

/**
 * A foreign script that leaves a file behind when it runs. If the file exists
 * after an attack, foreign code ran inside the app.
 */
async function payload(name) {
  const marker = path.join(work, `${name}.marker`);
  const file = path.join(work, `${name}.cjs`);
  await writeFile(
    file,
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x');`
  );
  return { file, ran: () => existsSync(marker) };
}

/** Runs an attack on the packaged app and on plain Electron. */
async function attack(name, tryOn) {
  const [real, control] = await Promise.all([
    tryOn(packaged, [], 'packaged'),
    tryOn(plain, [testBuild], 'plain'),
  ]);
  report(name, !real.succeeded, real.output);
  report(
    `  (the same attack works on plain Electron)`,
    control.succeeded,
    control.output
  );
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const checks = [
  () =>
    attack('ELECTRON_RUN_AS_NODE runs no script', async (app, _args, id) => {
      const { file, ran } = await payload(`node-${id}`);
      const { output } = await start(app, {
        args: [file],
        env: { ELECTRON_RUN_AS_NODE: '1' },
      });
      return { succeeded: ran(), output };
    }),
  () =>
    attack('NODE_OPTIONS loads no script', async (app, args, id) => {
      const { file, ran } = await payload(`options-${id}`);
      const { output } = await start(app, {
        args,
        env: { NODE_OPTIONS: `--require=${file}` },
      });
      return { succeeded: ran(), output };
    }),
  () =>
    attack('--inspect opens no debugger', async (app, args) => {
      const { output } = await start(app, {
        args: ['--inspect=127.0.0.1:0', ...args],
      });
      const refused = output.includes(REFUSED) && !output.includes(READY);
      return { succeeded: DEBUGGER.test(output) || !refused, output };
    }),
  () =>
    attack('SIGUSR1 opens no debugger', async (app, args) => {
      const { output } = await start(app, {
        args,
        whileRunning: async (child) => {
          child.kill('SIGUSR1');
          await wait(1500);
        },
      });
      return { succeeded: DEBUGGER.test(output), output };
    }),
  () =>
    attack('--remote-debugging-port opens no debugger', async (app, args) => {
      const port = await freePort();
      const { output, extra } = await start(app, {
        args: [`--remote-debugging-port=${port}`, ...args],
        whileRunning: () =>
          fetch(`http://127.0.0.1:${port}/json/version`).then(
            () => true,
            () => false
          ),
      });
      const refused = output.includes(REFUSED) && !output.includes(READY);
      return { succeeded: extra || !refused, output };
    }),
  // Changes text inside the app's code, as someone manipulating it would.
  async () => {
    const copy = path.join(work, 'changed/Codever Vault.app');
    await cp(packaged, copy, { recursive: true, verbatimSymlinks: true });
    const asar = path.join(copy, 'Contents/Resources/app.asar');
    const original = await readFile(asar, 'latin1');
    const changed = original.replaceAll('[vault] ready', '[other] ready');
    if (changed === original) {
      throw new Error('Nothing to change in app.asar');
    }
    await writeFile(asar, changed, 'latin1');
    const { output } = await start(copy, { until: '[other] ready' });
    report(
      'changed app code does not run',
      !output.includes('] ready'),
      output
    );
  },
  // Puts a folder with other code in the place where Electron looks for it.
  async () => {
    const copy = path.join(work, 'replaced/Codever Vault.app');
    await cp(packaged, copy, { recursive: true, verbatimSymlinks: true });
    const resources = path.join(copy, 'Contents/Resources');
    const { file, ran } = await payload('replaced');
    await rename(path.join(resources, 'app.asar'), path.join(work, 'old.asar'));
    await mkdir(path.join(resources, 'app'));
    await writeFile(
      path.join(resources, 'app/package.json'),
      JSON.stringify({ name: 'other', main: 'main.cjs' })
    );
    await cp(file, path.join(resources, 'app/main.cjs'));
    const { output } = await start(copy, { seconds: 4 });
    report('replaced app code does not run', !ran(), output);
  },
];

try {
  // First on its own: it can create the Keychain entry, or macOS can ask for
  // access to it if the app was packaged again.
  const { output } = await start(packaged, { seconds: 30 });
  report(
    'starts, with encryption and the Keychain',
    output.includes(KEY_STORE_WORKS),
    output
  );
  if (output.includes(`${READY}unused`)) {
    console.log('Turn off the app lock of Codever Vault, then retry.');
  } else if (failed) {
    console.log(
      'If macOS asks for access to the Keychain, allow it and retry.'
    );
  } else {
    await Promise.all(checks.map((check) => check()));
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
