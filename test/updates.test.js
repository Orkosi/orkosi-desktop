'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createUpdates, releaseOf, newer, FEED, REPO } = require('../src/main/updates');

const release = (tag, more = {}) => ({
  tag_name: tag,
  html_url: `${REPO}/releases/tag/${tag}`,
  assets: ['mac-arm64.dmg', 'mac-x64.dmg', 'win-x64.zip', 'linux-arm64.tar.gz'].map((end) => ({
    name: `Orkosi-${tag.slice(1)}-${end}`,
    browser_download_url: `${REPO}/releases/download/${tag}/Orkosi-${tag.slice(1)}-${end}`,
  })),
  ...more,
});
const HERE = { version: '0.13.0', platform: 'darwin', arch: 'arm64' };

test('a version is newer by its numbers, never by its letters', () => {
  assert.equal(newer('0.13.1', '0.13.0'), true);
  assert.equal(newer('v0.14.0', '0.13.9'), true);
  assert.equal(newer('1.0.0', '0.99.99'), true);
  assert.equal(newer('0.13.0', '0.13.0'), false);
  assert.equal(newer('0.9.0', '0.13.0'), false, 'numbers, not letters');
  assert.equal(newer('latest', '0.13.0'), false);
  assert.equal(newer('0.14.0-beta', '0.13.0'), false);
});

test('a release is told with the file for this computer, and only with addresses of the app’s own release page', () => {
  assert.equal(FEED, 'https://api.github.com/repos/Orkosi/orkosi-desktop/releases/latest');
  assert.deepEqual(releaseOf(release('v0.14.0'), HERE), {
    version: '0.14.0',
    page: `${REPO}/releases/tag/v0.14.0`,
    download: `${REPO}/releases/download/v0.14.0/Orkosi-0.14.0-mac-arm64.dmg`,
    file: 'Orkosi-0.14.0-mac-arm64.dmg',
    kind: 'installer',
    how: null,
    notes: '',
  });
  assert.equal(releaseOf(release('v0.14.0'), { ...HERE, platform: 'win32', arch: 'x64' }).file, 'Orkosi-0.14.0-win-x64.zip');
  // no file for this computer: the page of the release is what is opened
  assert.equal(releaseOf(release('v0.14.0'), { ...HERE, platform: 'win32', arch: 'arm64' }).download, null);
  // not newer, a draft, a version to try: nothing is said
  assert.equal(releaseOf(release('v0.13.0'), HERE), null);
  assert.equal(releaseOf(release('v0.14.0', { draft: true }), HERE), null);
  assert.equal(releaseOf(release('v0.14.0', { prerelease: true }), HERE), null);
  assert.equal(releaseOf({}, HERE), null);
  // an address that is not the app's own release page is never kept
  const odd = release('v0.14.0', { html_url: 'https://example.test/get' });
  odd.assets[0].browser_download_url = 'https://example.test/Orkosi-0.14.0-mac-arm64.dmg';
  assert.deepEqual(releaseOf(odd, HERE), {
    version: '0.14.0',
    page: `${REPO}/releases/tag/v0.14.0`,
    download: null,
    file: 'Orkosi-0.14.0-mac-arm64.dmg',
    kind: 'installer',
    how: null,
    notes: '',
  });
});

test('the release page is asked once a day, said once, and not at all when the person turned it off', async () => {
  let wanted = true;
  let answer = release('v0.13.0');
  const asked = [];
  const said = [];
  let every = null;
  const updates = createUpdates({
    get: async (url) => {
      asked.push(url);
      if (answer instanceof Error) throw answer;
      return answer;
    },
    ...HERE,
    wanted: () => wanted,
    emit: (now) => said.push(now),
    feed: 'https://feed.test/latest',
    timers: { set: (fn, ms) => ((every = ms), { unref() {} }), clear: () => {} },
  });
  updates.start();
  assert.equal(every, 24 * 60 * 60 * 1000);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(asked, ['https://feed.test/latest']);
  assert.deepEqual([updates.now(), said], [null, []]);

  answer = release('v0.13.1');
  assert.equal((await updates.check()).version, '0.13.1');
  await updates.check();
  assert.equal(said.length, 1, 'said once');
  // no network: what was known stays
  answer = new Error('offline');
  assert.equal((await updates.check()).version, '0.13.1');
  // turned off: nothing is asked and nothing is said
  wanted = false;
  const before = asked.length;
  assert.equal(await updates.check(), null);
  assert.equal(updates.now(), null);
  assert.equal(asked.length, before);
});

test('what Settings is told: the last look and whether it worked, the notes, the install line, the notice put away', async () => {
  const { notesOf, installLineOf, COULD_NOT } = require('../src/main/updates');
  assert.equal(installLineOf('darwin'), `curl -fsSL ${REPO}/releases/latest/download/install.sh | sh`);
  assert.equal(installLineOf('linux'), `curl -fsSL ${REPO}/releases/latest/download/install.sh | sh`);
  assert.equal(installLineOf('win32'), `irm ${REPO}/releases/latest/download/install.ps1 | iex`);
  assert.equal(
    notesOf('## What is new\r\n\r\n- **Faster** builds\n- A [link](https://x.test)\n\n\n\n`code`'),
    'What is new\n\n• Faster builds\n• A link\n\ncode',
  );
  assert.equal(notesOf(null), '');
  assert.equal(notesOf('x'.repeat(5000)).length, 4000);
  assert.equal(releaseOf(release('v0.14.0', { body: '# Notes\n- one' }), HERE).notes, 'Notes\n• one');

  let kept = {};
  let answer = release('v0.13.0');
  let clock = 1000;
  const updates = createUpdates({
    get: async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    },
    ...HERE,
    wanted: () => true,
    emit: () => {},
    feed: 'https://feed.test/latest',
    timers: { set: () => ({ unref() {} }), clear: () => {} },
    remember: { get: () => kept, set: (next) => (kept = next) },
    now: () => clock,
  });
  // not looked yet
  assert.deepEqual(
    [updates.state().lookedAt, updates.state().lookedOk, updates.state().problem, updates.state().found, updates.state().dismissed],
    [null, null, null, null, null],
  );
  assert.equal(updates.state().version, '0.13.0');
  assert.equal(updates.state().page, `${REPO}/releases/latest`);
  // a look that worked and found nothing newer
  await updates.check();
  assert.deepEqual(
    [updates.state().lookedAt, updates.state().lookedOk, updates.state().problem, updates.state().found],
    [1000, true, null, null],
  );
  assert.deepEqual(kept, { lookedAt: 1000, lookedOk: true });
  // offline: said in plain words, no code; what was known before stays
  clock = 2000;
  answer = Object.assign(new Error('fetch failed'), { code: 'ENOTFOUND' });
  await updates.check();
  assert.deepEqual([updates.state().lookedAt, updates.state().lookedOk, updates.state().problem], [2000, false, COULD_NOT]);
  assert.equal(updates.state().problem.includes('ENOTFOUND'), false);
  // a newer one, two looks at once are one read, and its notice put away for that version only
  clock = 3000;
  let reads = 0;
  answer = release('v0.14.0', { body: 'Better.' });
  const counted = createUpdates({
    get: async () => (reads++, answer),
    ...HERE,
    wanted: () => true,
    emit: () => {},
    remember: { get: () => kept, set: (next) => (kept = next) },
    now: () => clock,
  });
  await Promise.all([counted.check(), counted.check()]);
  assert.equal(reads, 1);
  assert.equal(counted.state().checking, false);
  assert.equal(counted.state().found.version, '0.14.0');
  assert.equal(counted.state().found.notes, 'Better.');
  counted.dismiss('0.14.0');
  assert.equal(counted.state().dismissed, '0.14.0');
  counted.dismiss('not a version');
  assert.equal(counted.state().dismissed, '0.14.0');
  // a new run reads what was kept
  const again = createUpdates({
    get: async () => answer,
    ...HERE,
    wanted: () => true,
    emit: () => {},
    remember: { get: () => kept, set: () => {} },
  });
  assert.deepEqual([again.state().lookedAt, again.state().lookedOk, again.state().dismissed], [3000, true, '0.14.0']);
});
