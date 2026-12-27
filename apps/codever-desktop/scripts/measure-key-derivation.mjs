// Measures how long turning a passphrase into a key takes on this Mac:
// `npm run measure`, or for its slow cores `npm run measure -- --slow-cores`
//
// The time is a trade-off. Whoever steals the vault files has to spend it, and
// the memory, for every passphrase they try. The user spends it once per
// unlock. The result decides KDF_DEFAULT in src/core/keys.ts.
import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import sodium from 'libsodium-wrappers-sumo';

const slowCores = process.argv.includes('--slow-cores');
if (slowCores && !process.env.MEASURE_CHILD) {
  // taskpolicy is part of macOS. Its background class keeps the program on the
  // efficiency cores, which gives an idea of an older computer.
  const { status } = spawnSync(
    'taskpolicy',
    ['-c', 'background', process.execPath, ...process.argv.slice(1)],
    { stdio: 'inherit', env: { ...process.env, MEASURE_CHILD: '1' } }
  );
  process.exit(status ?? 1);
}

await sodium.ready;
console.log(`${cpus()[0].model}${slowCores ? ', slow cores' : ''}`);

const salt = sodium.randombytes_buf(sodium.crypto_pwhash_SALTBYTES);
for (const [memoryMiB, passes] of [
  [128, 3],
  [256, 3],
  [512, 3],
]) {
  const times = [];
  for (let run = 0; run < 3; run++) {
    const start = performance.now();
    sodium.crypto_pwhash(
      32,
      'correct horse battery staple',
      salt,
      passes,
      memoryMiB * 1024 * 1024,
      sodium.crypto_pwhash_ALG_ARGON2ID13
    );
    times.push(performance.now() - start);
  }
  const median = times.sort((a, b) => a - b)[1];
  console.log(`${memoryMiB} MiB, ${passes} passes: ${Math.round(median)} ms`);
}
