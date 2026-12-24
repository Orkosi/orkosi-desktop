/**
 * web-check.mjs — `npm run web:check -- <path of the Orkosi repository> [--ref origin/dev]`: is the app in step with
 * the website? Runs the two checks one after the other and fails when either is behind:
 *
 *   scripts/sync-nav.mjs --check    the left bar and the icon set against the website's own files
 *   scripts/api-check.mjs           every route a screen asks against the service's inventory of routes
 *
 * Without --ref it reads origin/dev of that repository (after a fetch), which is where the website's work lands.
 */
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const repo = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--ref');
if (!repo) {
  console.error('Give the path of the Orkosi repository: npm run web:check -- ~/orkosi [--ref origin/dev]');
  process.exit(2);
}
const refAt = args.indexOf('--ref');
const ref = refAt >= 0 ? args[refAt + 1] : 'origin/dev';
if (refAt < 0) {
  try {
    execFileSync('git', ['-C', path.resolve(repo), 'fetch', '--quiet', 'origin', 'dev'], { stdio: 'ignore' });
  } catch {
    console.log('(origin/dev could not be fetched just now: read as it was last fetched)');
  }
}
let behind = false;
for (const [script, more] of [
  ['sync-nav.mjs', ['--check']],
  ['api-check.mjs', []],
]) {
  const run = spawnSync(process.execPath, [path.join(here, script), repo, '--ref', ref, ...more], { stdio: 'inherit' });
  if (run.status !== 0) behind = true;
}
process.exit(behind ? 1 : 0);
