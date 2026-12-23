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
