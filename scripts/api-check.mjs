/**
 * api-check.mjs — every route of Orkosi's service a screen of the app asks, held against the service's own inventory.
 *
 *   node scripts/api-check.mjs <path of the Orkosi repository> [--ref origin/dev]
 *
 * The routes the screens ask are the stand-in's (test/e2e/api/*.mjs): an end-to-end run fails when a screen asks one
 * the stand-in lacks, so its table is the whole list. Each is looked up in docs/api/ROUTES.md of the repository (at
 * its checkout, or at the branch given). Exit 1 names the routes the service no longer answers: the screens that ask
 * them are broken for real people, whatever the stand-in says. A step of every release (docs/RELEASE.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseRoutes, answeredBy, callOf } from './api-match.mjs';

const args = process.argv.slice(2);
const refAt = args.indexOf('--ref');
const ref = refAt >= 0 ? args[refAt + 1] : null;
const given = args.find((a, i) => !a.startsWith('--') && i !== refAt + 1);
const repo = path.resolve(given || '');
const here = path.dirname(fileURLToPath(import.meta.url));

/** A file of the website's repository: at the branch given, or as it lies in the folder. */
const webFile = (name) => {
  try {
    if (ref) return execFileSync('git', ['-C', repo, 'show', `${ref}:${name}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return fs.readFileSync(path.join(repo, name), 'utf8');
  } catch {
    return null;
  }
};
const inventory = given ? webFile('docs/api/ROUTES.md') : null;
if (!inventory) {
  console.error('Give the path of the Orkosi repository: node scripts/api-check.mjs ~/orkosi [--ref origin/dev]');
  process.exit(2);
}
const routes = parseRoutes(inventory);

const dir = path.join(here, '..', 'test', 'e2e', 'api');
const asked = [];
for (const file of fs.readdirSync(dir).sort()) {
  if (!file.endsWith('.mjs') || file === 'index.mjs') continue;
  const mod = await import(pathToFileURL(path.join(dir, file)).href);
  for (const key of Object.keys(mod.routes || {})) asked.push({ key, file });
}

const unlisted = JSON.parse(fs.readFileSync(path.join(here, 'api-unlisted.json'), 'utf8')).routes;
const gone = [];
const stale = [];
let excused = 0;
for (const { key, file } of asked) {
  if (answeredBy(routes, callOf(key))) continue;
  const known = unlisted.find((u) => u.route === key);
  const proved =
    known &&
    (known.stands_for
      ? known.stands_for.every((route) => answeredBy(routes, callOf(route)))
      : (webFile(known.file) || '').includes(known.find));
  if (proved) excused += 1;
  else gone.push(`${key}  (stand-in: test/e2e/api/${file})`);
}
// a line of the exceptions that is no longer needed, or that names a route no screen asks, is taken off the list
for (const u of unlisted) {
  if (!asked.some((a) => a.key === u.route)) stale.push(`${u.route}: no screen asks it any more`);
  else if (!u.stands_for && answeredBy(routes, callOf(u.route))) stale.push(`${u.route}: the inventory lists it now`);
}

const where = ref ? `at ${ref}` : 'in the folder given';
if (!gone.length && !stale.length) {
  console.log(
    `IN STEP: the service ${where} answers all ${asked.length} routes the screens ask (${excused} of them written another way in its inventory, each proved: scripts/api-unlisted.json).`,
  );
  process.exit(0);
}
if (gone.length) {
  console.log(`BEHIND: the service ${where} no longer answers ${gone.length} of the ${asked.length} routes the screens ask:`);
  for (const line of gone) console.log(`  - ${line}`);
}
if (stale.length) {
  console.log('scripts/api-unlisted.json holds lines it no longer needs:');
  for (const line of stale) console.log(`  - ${line}`);
}
process.exit(1);
