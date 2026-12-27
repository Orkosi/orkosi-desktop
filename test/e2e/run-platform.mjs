// One process per file. A leaked desktop child can keep a reporter open even after the test has ended.
// Count a timeout as a failure, keep the TAP from that file, then continue with the rest of the shard.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [, , part = '1', total = '1'] = process.argv;
const suites = fs
  .readdirSync(import.meta.dirname)
  .filter((file) => file.endsWith('.e2e.mjs'))
  .sort();
const selected = suites.filter((_, n) => n % Number(total) === Number(part) - 1);
if (!selected.length) throw new Error('Empty test shard');
fs.mkdirSync('e2e-results', { recursive: true });
console.log(`Starting ${selected.length} of ${suites.length} suites, shard ${part}/${total}`);
const failed = [];
for (const file of selected) {
  console.log(`::group::${file}`);
  const result = spawnSync(
    process.execPath,
    [
      '--test',
      '--require',
      './test/setup.cjs',
      '--test-timeout=300000',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=tap',
      '--test-reporter-destination=e2e-results/' + file + '.tap',
      path.join(import.meta.dirname, file),
    ],
    { stdio: 'inherit', timeout: 330000, killSignal: 'SIGKILL' },
  );
  console.log('::endgroup::');
  if (result.status !== 0) {
    failed.push(file);
    console.error(`::error::${file} failed: ${result.error || result.signal || result.status}`);
  }
}
console.log(`${selected.length - failed.length}/${selected.length} suites passed`);
if (failed.length) {
  console.error(failed.join('\n'));
  process.exitCode = 1;
}
