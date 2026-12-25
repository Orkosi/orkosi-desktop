/**
 * nav-desktop.test.js — what the desktop app changes in the website's left bar. A page left out is a real page of
 * that bar and says why; a page merged into another names a page that stays and says why; nothing else is missing,
 * and no screen or group is left behind for a page that is gone.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'src', 'renderer', 'src', 'orkosi');
const web = JSON.parse(fs.readFileSync(path.join(dir, 'nav.json'), 'utf8'));
const { leftOut, merged = [], labels = {} } = JSON.parse(fs.readFileSync(path.join(dir, 'nav-desktop.json'), 'utf8'));
/** The pages that are no row of the app's bar: left out, or shown inside another page. */
const gone = new Set([...leftOut.map((p) => p.id), ...merged.map((p) => p.id)]);
const fileOf = (id) => String(id).replace(/:/g, '-');
const screens = fs
  .readdirSync(path.join(dir, 'screens'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) => fs.readdirSync(path.join(dir, 'screens', d.name)).filter((f) => f.endsWith('.jsx') && !f.startsWith('_')))
  .map((f) => f.replace(/\.jsx$/, ''));

test('desktop omits no page of the website', () => {
  const ids = new Set(web.pages.map((p) => p.id));
  assert.deepEqual(leftOut, []);
  for (const page of leftOut) {
    assert.ok(ids.has(page.id), `${page.id} is not a page of the website's bar any more: take it off the list`);
    assert.ok(String(page.reason || '').length >= 40, `${page.id} needs its reason in a sentence`);
  }
  assert.equal(new Set(leftOut.map((p) => p.id)).size, leftOut.length, 'no page is listed twice');
});

test('a merged page is a page of the website, leads to a page that stays and says why', () => {
  const ids = new Set(web.pages.map((p) => p.id));
  const out = new Set(leftOut.map((p) => p.id));
  const mergedIds = new Set(merged.map((p) => p.id));
  for (const page of merged) {
    assert.ok(ids.has(page.id), `${page.id} is not a page of the website's bar any more: take it off the list`);
    assert.ok(!out.has(page.id), `${page.id} is left out and merged at once`);
    assert.ok(ids.has(page.into) && !gone.has(page.into), `${page.id} leads to ${page.into}, which is no page of the app's bar`);
    assert.ok(String(page.reason || '').length >= 40, `${page.id} needs its reason in a sentence`);
    if (page.tab !== undefined) assert.match(String(page.tab), /^[a-z0-9-]+$/, `${page.id}: a tab is written as its id`);
  }
  assert.equal(mergedIds.size, merged.length, 'no page is merged twice');
  for (const id of Object.keys(labels)) {
    assert.ok(ids.has(id) && !gone.has(id), `${id} has a new name and is no page of the app's bar`);
    assert.ok(String(labels[id]).trim().length > 0, `${id} needs its name`);
  }
});

test('the app follows a merged page to the page that holds it', async () => {
  // (nav.js is the renderer's own module: read as text, its rule is small enough to hold here)
  const text = fs.readFileSync(path.join(dir, 'nav.js'), 'utf8');
  assert.match(text, /export function placeOf\(/);
  assert.match(text, /export const FINDABLE = /);
  const app = fs.readFileSync(path.join(dir, '..', 'App.jsx'), 'utf8');
  assert.match(app, /placeOf\(asked, given\)/, "the app's own navigation asks where a page id leads");
});

test('every page that stays has a screen, and a page left out or merged has none of its own', () => {
  const stays = web.pages.filter((p) => !gone.has(p.id));
  assert.deepEqual(
    merged.filter((p) => screens.includes(fileOf(p.id))).map((p) => p.id),
    [],
    'a merged page that still has a screen file of its own (its parts belong in files of the page that holds it)',
  );
  assert.deepEqual(
    stays.filter((p) => !screens.includes(fileOf(p.id))).map((p) => p.id),
    [],
    'a page of the bar without a screen',
  );
  assert.deepEqual(
    leftOut.filter((p) => screens.includes(fileOf(p.id))).map((p) => p.id),
    [],
    'a page left out that still has a screen file',
  );
});

test('what is left of the bar: the sections and groups that still hold a page', () => {
  const stays = web.pages.filter((p) => !gone.has(p.id));
  const groups = web.groups.filter((g) => stays.some((p) => p.group === g.id));
  assert.equal(stays.length, web.pages.length - leftOut.length - merged.length);
  assert.deepEqual(
    groups.map((g) => g.id),
    web.groups.map((g) => g.id),
  );
  assert.ok(stays.some((p) => p.id === 'social') && stays.some((p) => p.id === 'seo') && stays.some((p) => p.id === 'ads'));
  for (const id of [
    'editor',
    'assistant',
    'brand-canvas',
    'settings:referral',
    'settings:danger-zone',
    'settings:white-label',
    'free-tools',
  ])
    assert.ok(
      stays.some((p) => p.id === id),
      id,
    );
  for (const id of ['g-editor', 'g-creative', 'g-settings'])
    assert.ok(
      groups.some((g) => g.id === id),
      `${id} stays`,
    );
  for (const id of ['code', 'preview', 'brand-create', 'settings:profile', 'products'])
    assert.ok(
      stays.some((p) => p.id === id),
      id,
    );
});

test('the README says how big the bar is', () => {
  const stays = web.pages.filter((p) => !gone.has(p.id));
  const groups = web.groups.filter((g) => stays.some((p) => p.group === g.id));
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const said = [...readme.matchAll(/\((\d+) groups, (\d+) pages\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(said.length >= 1, 'the README names the bar as (N groups, M pages)');
  for (const [g, p] of said) assert.deepEqual([g, p], [groups.length, stays.length], 'the README count is the bar');
});

test('no screen keeps a door to a page that left', () => {
  const dir = path.join(__dirname, '..', 'src', 'renderer', 'src');
  const files = [];
  const walk = (at) => {
    for (const d of fs.readdirSync(at, { withFileTypes: true }))
      if (d.isDirectory()) walk(path.join(at, d.name));
      else if (/\.(jsx?|mjs)$/.test(d.name)) files.push(path.join(at, d.name));
  };
  walk(dir);
  const doors = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const page of leftOut) {
      const re = new RegExp(`go\\(\\s*['"]${page.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`);
      if (re.test(text)) doors.push(`${path.relative(dir, file)} → ${page.id}`);
    }
  }
  assert.deepEqual(doors, [], 'a go() to a page the app left out');
});

test('all web destinations preserve the active app, merged tabs and workspace role', async () => {
  const source = fs
    .readFileSync(path.join(dir, 'nav.js'), 'utf8')
    .replace("import data from './nav.json';", 'const data=' + JSON.stringify(web) + ';')
    .replace("import desktop from './nav-desktop.json';", 'const desktop=' + JSON.stringify({ leftOut, merged, labels }) + ';');
  const nav = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  assert.equal(nav.FINDABLE.length, web.pages.length);
  const product = { appId: 'selected' };
  for (const page of web.pages) {
    const at = nav.placeOf(page.id);
    const target = nav.pageOf(at.page);
    assert.ok(target, page.id);
    const route = page.path.startsWith('/') ? page.path : '/app/selected' + (page.path ? '/' + page.path : '');
    assert.equal(nav.webDestination(target, at.params, product, 'owner'), route, page.id);
    if (!page.roles?.includes('viewer')) assert.equal(nav.webDestination(target, at.params, product, 'viewer'), null, page.id);
  }
  assert.equal(nav.webDestination(nav.pageOf('team'), {}, null, 'owner'), '/app/team');
  assert.equal(nav.webDestination(nav.pageOf('editor'), {}, null, 'owner'), null);
  assert.equal(nav.webDestination(nav.pageOf('tasks'), {}, null, 'owner'), '/app/tasks');
});
