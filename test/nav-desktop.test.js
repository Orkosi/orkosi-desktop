/**
 * nav-desktop.test.js — the pages the desktop app leaves out of the website's left bar: each one is a real page of
 * that bar and says why, nothing else is missing, and no screen or group is left behind for a page that is gone.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'src', 'renderer', 'src', 'orkosi');
const web = JSON.parse(fs.readFileSync(path.join(dir, 'nav.json'), 'utf8'));
const { leftOut } = JSON.parse(fs.readFileSync(path.join(dir, 'nav-desktop.json'), 'utf8'));
const fileOf = (id) => String(id).replace(/:/g, '-');
const screens = fs
  .readdirSync(path.join(dir, 'screens'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) => fs.readdirSync(path.join(dir, 'screens', d.name)).filter((f) => f.endsWith('.jsx') && !f.startsWith('_')))
  .map((f) => f.replace(/\.jsx$/, ''));

test('every page left out is a page of the website and says why', () => {
  const ids = new Set(web.pages.map((p) => p.id));
  assert.ok(leftOut.length > 0);
  for (const page of leftOut) {
    assert.ok(ids.has(page.id), `${page.id} is not a page of the website's bar any more: take it off the list`);
    assert.ok(String(page.reason || '').length >= 40, `${page.id} needs its reason in a sentence`);
  }
  assert.equal(new Set(leftOut.map((p) => p.id)).size, leftOut.length, 'no page is listed twice');
});

test('every page that stays has a screen, and a page left out has none', () => {
  const out = new Set(leftOut.map((p) => p.id));
  const stays = web.pages.filter((p) => !out.has(p.id));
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
  const out = new Set(leftOut.map((p) => p.id));
  const stays = web.pages.filter((p) => !out.has(p.id));
  const groups = web.groups.filter((g) => stays.some((p) => p.group === g.id));
  assert.equal(stays.length, web.pages.length - leftOut.length);
  assert.ok(!groups.some((g) => g.id === 'g-whitelabel'), 'the Whitelabel group goes with its only page');
  assert.ok(stays.some((p) => p.id === 'social') && stays.some((p) => p.id === 'seo') && stays.some((p) => p.id === 'ads'));
  // the five pages that make sense only on the website leave; their groups stay, each with its other pages
  for (const id of ['editor', 'assistant', 'brand-canvas', 'settings:referral', 'settings:danger-zone']) assert.ok(out.has(id), id);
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
  const out = new Set(leftOut.map((p) => p.id));
  const stays = web.pages.filter((p) => !out.has(p.id));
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
