'use strict';

/**
 * update-feed.test.js — the feed files a release carries for the app to update itself (scripts/update-feed.mjs),
 * and their place among the files of a release (scripts/release-assets.mjs): one feed per system whose
 * self-updating build is there, each file with its size and sha512, and every feed in SHA256SUMS.txt.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('which feeds a release gets: one per system whose self-updating build is there', async () => {
  const { planFeeds, FEEDS } = await import('../scripts/update-feed.mjs');
  assert.deepEqual(
    FEEDS.map((f) => f.name),
    ['latest-mac.yml', 'latest.yml', 'latest-linux.yml', 'latest-linux-arm64.yml'],
  );
  // a release of archives only (the one-command install): no feed at all, the app keeps offering the download
  assert.deepEqual(planFeeds(['Orkosi-1.2.3-mac-arm64.dmg', 'Orkosi-1.2.3-win-x64.zip', 'Orkosi-1.2.3-linux-x64.tar.gz'], '1.2.3'), []);
  // the Mac zips, the Windows installer, the Linux AppImages
  assert.deepEqual(
    planFeeds(
      [
        'Orkosi-1.2.3-mac-arm64.zip',
        'Orkosi-1.2.3-mac-x64.zip',
        'Orkosi-1.2.3-mac-arm64.dmg',
        'Orkosi-1.2.3-win-x64.exe',
        'Orkosi-1.2.3-linux-arm64.AppImage',
        'Orkosi-9.9.9-linux-x64.AppImage', // another version: not this release's
      ],
      '1.2.3',
    ),
    [
      { name: 'latest-mac.yml', files: ['Orkosi-1.2.3-mac-arm64.zip', 'Orkosi-1.2.3-mac-x64.zip'] },
      { name: 'latest.yml', files: ['Orkosi-1.2.3-win-x64.exe'] },
      { name: 'latest-linux-arm64.yml', files: ['Orkosi-1.2.3-linux-arm64.AppImage'] },
    ],
  );
});

test('a feed file names its files with their size and sha512 (base64), in the form electron-updater reads', async () => {
  const { feedText, sha512Of, writeFeeds } = await import('../scripts/update-feed.mjs');
  const at = new Date('2026-12-26T10:00:00.000Z');
  assert.equal(
    feedText('1.2.3', [{ url: 'Orkosi-1.2.3-mac-arm64.zip', sha512: 'AAA=', size: 3 }], at),
    [
      'version: 1.2.3',
      'files:',
      '  - url: Orkosi-1.2.3-mac-arm64.zip',
      '    sha512: AAA=',
      '    size: 3',
      'path: Orkosi-1.2.3-mac-arm64.zip',
      'sha512: AAA=',
      'releaseDate: 2026-12-26T10:00:00.000Z',
      '',
    ].join('\n'),
  );
  assert.throws(() => feedText('1.2.3', [], at), /at least one file/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-feed-test-'));
  try {
    const bytes = Buffer.from('a stand-in of the Mac zip, three megabytes in life');
    fs.writeFileSync(path.join(dir, 'Orkosi-1.2.3-mac-arm64.zip'), bytes);
    fs.writeFileSync(path.join(dir, 'Orkosi-1.2.3-mac-x64.zip'), Buffer.from('the Intel one'));
    fs.writeFileSync(path.join(dir, 'Orkosi-1.2.3-win-x64.zip'), Buffer.from('an archive, not an installer'));
    assert.equal(sha512Of(path.join(dir, 'Orkosi-1.2.3-mac-arm64.zip')), createHash('sha512').update(bytes).digest('base64'));
    assert.deepEqual(writeFeeds(dir, '1.2.3', at), ['latest-mac.yml']);
    const YAML = (await import('yaml')).default;
    const feed = YAML.parse(fs.readFileSync(path.join(dir, 'latest-mac.yml'), 'utf8'));
    assert.equal(feed.version, '1.2.3');
    assert.deepEqual(
      feed.files.map((f) => [f.url, f.size]),
      [
        ['Orkosi-1.2.3-mac-arm64.zip', bytes.length],
        ['Orkosi-1.2.3-mac-x64.zip', 13],
      ],
    );
    assert.equal(feed.files[0].sha512, createHash('sha512').update(bytes).digest('base64'));
    assert.equal(feed.path, 'Orkosi-1.2.3-mac-arm64.zip');
    assert.equal(feed.sha512, feed.files[0].sha512);
    assert.equal(new Date(feed.releaseDate).toISOString(), at.toISOString());
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the release step writes the feeds beside the installers and lists them in SHA256SUMS.txt', async () => {
  const { prepare } = await import('../scripts/release-assets.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-feed-release-test-'));
  try {
    for (const name of ['Orkosi-1.2.3-mac-arm64.dmg', 'Orkosi-1.2.3-mac-arm64.zip', 'Orkosi-1.2.3-linux-x64.AppImage'])
      fs.writeFileSync(path.join(dir, name), `the file ${name}`);
    const names = prepare({
      release: dir,
      version: '1.2.3',
      scripts: path.join(root, 'scripts'),
      icon: path.join(root, 'build', 'icon.png'),
      allowMissing: true,
    });
    assert.deepEqual(names.slice(-3), ['latest-mac.yml', 'latest-linux.yml', 'SHA256SUMS.txt']);
    const sums = fs.readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8');
    assert.match(sums, /^[0-9a-f]{64} {2}latest-mac\.yml$/m);
    assert.match(sums, /^[0-9a-f]{64} {2}latest-linux\.yml$/m);
    assert.match(sums, /^[0-9a-f]{64} {2}Orkosi-1\.2\.3-mac-arm64\.zip$/m);
    assert.doesNotMatch(sums, /latest\.yml/, 'no Windows installer: no Windows feed');
    assert.match(fs.readFileSync(path.join(dir, 'latest-linux.yml'), 'utf8'), /^path: Orkosi-1\.2\.3-linux-x64\.AppImage$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
