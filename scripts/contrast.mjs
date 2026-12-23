// contrast.mjs — `npm run contrast`: the whole end-to-end suite walks the app once in the light look and once in
// the dark one while test/e2e/contrast.mjs reads every screen it visits; what a person could not read (text under
// 4.5 to 1, large text and icons under 3 to 1, an icon on a filled button under 4.5 to 1) is listed here, and the
// run fails when there is any. Part of a release (docs/RELEASE.md).
//
//   npm run contrast                 both looks, every suite
//   npm run contrast -- build chat   only the suites whose file name holds one of the words
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const words = process.argv.slice(2);
const suites = fs
  .readdirSync(path.join(root, 'test', 'e2e'))
  .filter((name) => name.endsWith('.e2e.mjs') && (!words.length || words.some((w) => name.includes(w))))
  .map((name) => path.join('test', 'e2e', name));
if (!suites.length) {
  console.error('No suite of test/e2e matches.');
  process.exit(2);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-contrast-'));
const findings = [];
let failed = false;
for (const look of ['light', 'dark']) {
  const file = path.join(dir, `${look}.jsonl`);
  console.log(`\nThe ${look} look: ${suites.length} suite${suites.length === 1 ? '' : 's'}`);
  const run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...suites], {
    cwd: root,
    env: { ...process.env, SCHEME: look, CONTRAST: file },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const lines = `${run.stdout || ''}`.split('\n');
  console.log(lines.filter((line) => /^ℹ (tests|pass|fail) /.test(line)).join('  '));
  if (run.status !== 0) {
    failed = true;
    console.log(lines.filter((line) => /^✖/.test(line)).join('\n'));
  }
  if (fs.existsSync(file)) for (const line of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) findings.push(JSON.parse(line));
}
fs.rmSync(dir, { recursive: true, force: true });

// one line a place: the same words in the same place and colours are one finding, whichever suite met it
const places = new Map();
for (const f of findings) {
  const key = `${f.look}|${f.kind}|${f.where}|${f.colour}|${f.ground}`;
  if (!places.has(key)) places.set(key, f);
}
const list = [...places.values()].sort((a, b) => a.look.localeCompare(b.look) || a.ratio - b.ratio);
for (const f of list)
  console.log(
    `${f.look.padEnd(5)} ${f.kind.padEnd(11)} ${f.colour} on ${f.ground} = ${String(f.ratio).padEnd(4)} (needs ${f.need})  "${f.words}"  ${f.where}  [${f.run}]`,
  );
console.log(
  list.length
    ? `\n${list.length} place${list.length === 1 ? '' : 's'} a person cannot read.`
    : '\nEvery screen the suite visits can be read, in both looks.',
);
if (failed) console.log('A suite failed: its screens were not all visited.');
process.exit(list.length || failed ? 1 : 0);
