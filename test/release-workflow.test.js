'use strict';

/**
 * release-workflow.test.js — the release workflow (.github/workflows/release.yml) read as what it promises: a
 * version tag builds the files of every system on GitHub's runners, gathers them, requires every installer kind,
 * and puts them in a draft release with the names every link depends on. The runners themselves cannot run here;
 * what can be read is held.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

const root = path.resolve(__dirname, '..');
const file = path.join(root, '.github', 'workflows', 'release.yml');
const workflow = YAML.parse(fs.readFileSync(file, 'utf8'));
const runs = (job) => job.steps.map((s) => s.run || '').join('\n');

test('a version tag starts it, and it may write the release', () => {
  assert.deepEqual(workflow.on.push.tags, ['v*']);
  assert.equal(workflow.permissions.contents, 'write');
  assert.equal(workflow.concurrency['cancel-in-progress'], false, 'a release build is never cut short by another tag');
  assert.ok(!fs.existsSync(path.join(root, 'docs', 'ci', 'release.yml')), 'the workflow lives where GitHub reads it, not in docs/');
});

test('each system builds its own files from one copy: installers and the archive together', () => {
  const build = workflow.jobs.build;
  const matrix = build.strategy.matrix.include;
  assert.equal(build.strategy['fail-fast'], false);
  assert.deepEqual(
    matrix.map((m) => [m.system, m.archs, m.mode]),
    [
      ['mac', 'arm64 x64', ''],
      ['linux', 'x64 arm64', '--also-archive'],
      ['win', 'x64 arm64', '--also-archive'],
    ],
  );
  assert.match(matrix.find((m) => m.system === 'mac').os, /^macos-/);
  assert.match(matrix.find((m) => m.system === 'linux').os, /^ubuntu-/);
  assert.match(matrix.find((m) => m.system === 'win').os, /^windows-/);
  const text = runs(build);
  assert.match(text, /npm run dist -- \$\{\{ matrix\.system \}\} \$\{\{ matrix\.archs \}\} \$\{\{ matrix\.mode \}\}/);
  assert.match(text, /npm run lint/);
  assert.match(text, /npm test/);
  assert.match(text, /test "v\$version" = "\$GITHUB_REF_NAME"/, 'the tag must be the version of package.json');
  const upload = build.steps.find((s) => /upload-artifact/.test(s.uses || ''));
  assert.equal(upload.with.path, 'release/Orkosi-*');
  assert.equal(upload.with['if-no-files-found'], 'error');
  assert.equal(build.defaults.run.shell, 'bash', 'the same lines on the Windows runner');
});

test('the files are gathered, every installer kind is required, and the draft release gets the fixed names', () => {
  const release = workflow.jobs.release;
  assert.deepEqual(release.needs, ['build', 'native']);
  const native = workflow.jobs.native;
  assert.equal(native.needs, 'build');
  assert.deepEqual(
    native.strategy.matrix.include.map(({ system, arch }) => [system, arch]),
    [
      ['linux', 'x64'],
      ['linux', 'arm64'],
      ['win', 'x64'],
      ['win', 'arm64'],
    ],
  );
  assert.ok(runs(native).includes('sudo apt-get -o Acquire::Retries=3 install -y --no-install-recommends "./$file.deb"'));
  assert.ok(runs(native).includes('dpkg-query -W'));
  assert.ok(runs(native).includes('sudo dpkg --purge "$pkg"'));
  assert.match(runs(native), /APPIMAGE_EXTRACT_AND_RUN/);
  assert.match(runs(native), /Uninstall Orkosi.exe/);
  assert.equal(runs(native).match(/node --test test\/e2e\/files.e2e.mjs/g).length, 3);
  const download = release.steps.find((s) => /download-artifact/.test(s.uses || ''));
  assert.deepEqual([download.with.pattern, download.with.path, download.with['merge-multiple']], ['files-*', 'release', true]);
  const text = runs(release);
  assert.match(text, /npm run release:assets -- --complete/);
  assert.match(text, /node scripts\/packaging\.mjs --version "\$\{GITHUB_REF_NAME#v\}" --sums release\/SHA256SUMS\.txt/);
  assert.match(text, /gh release create "\$GITHUB_REF_NAME" --draft/, 'nothing is public before Rui read it');
  assert.equal(release.if, "github.event_name == 'push'");
  assert.equal(workflow.jobs.build.permissions.contents, 'read');
  assert.match(text, /sha256sum --check SHA256SUMS\.txt/);
  assert.match(text, /mapfile -t assets .*SHA256SUMS\.txt/);
  assert.match(text, /gh release upload "\$GITHUB_REF_NAME" "\$\{assets\[@\]\}" SHA256SUMS\.txt --clobber/);
  assert.match(text, /isDraft.* = true/);
  assert.match(text, /diff -u - "\$RUNNER_TEMP\/uploaded"/);
  const packaging = release.steps.find((s) => /upload-artifact/.test(s.uses || ''));
  assert.match(packaging.with.name, /^packaging-/);
  assert.match(packaging.with.path, /packaging\/homebrew/);
  assert.match(packaging.with.path, /packaging\/winget/);
  // the token of the run is what writes the release; no other secret is named
  const secrets = fs.readFileSync(file, 'utf8').match(/secrets\.\w+/g) || [];
  assert.deepEqual(secrets, []);
});

test('the pull-request workflow is a file of its own and is not changed by the release one', () => {
  const desktop = YAML.parse(fs.readFileSync(path.join(root, '.github', 'workflows', 'desktop.yml'), 'utf8'));
  assert.ok(desktop.on.pull_request !== undefined);
  assert.equal(desktop.on.push?.tags, undefined, 'a tag build belongs to release.yml alone');
});

test('the public apps run before replacement and the Intel Mac checks the publisher and notarization first', () => {
  const desktop = YAML.parse(fs.readFileSync(path.join(root, '.github', 'workflows', 'desktop.yml'), 'utf8'));
  const { steps } = desktop.jobs.installed;
  const verify = steps.findIndex((s) => s.run?.includes('codesign --verify'));
  const launch = steps.findIndex((s) => s.run?.includes('test/e2e/{files,onboarding,paired-computer,brief}.e2e.mjs'));
  const build = steps.findIndex((s) => s.run?.includes('npm run dist'));
  for (const script of ['install.sh', 'install.ps1']) {
    const install = steps.findIndex((s) => s.run?.includes('/latest/download/' + script));
    assert.ok(install >= 0 && install < verify);
    assert.match(steps[install].run, /ORKOSI_DESKTOP_APP=/);
  }
  assert.ok(verify < launch && launch < build);
  assert.equal(steps[verify].if, "runner.os == 'macOS'");
  for (const text of [
    'x86_64',
    "developerRequirement('T53453FU86')",
    'codesign --verify --deep --strict "$req" "$app"',
    'xcrun stapler validate "$app"',
    'spctl --assess --type execute',
  ]) {
    assert.ok(steps[verify].run.includes(text), text);
  }
  assert.equal(steps[launch].if, undefined);
  assert.match(steps[launch].run, /test -f "\$ORKOSI_DESKTOP_APP"/);
  assert.ok(steps.slice(build + 1).some((s) => s.run?.includes('test/e2e/{files,onboarding,paired-computer,brief}.e2e.mjs')));
});
