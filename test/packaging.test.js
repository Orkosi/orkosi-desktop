'use strict';

/**
 * packaging.test.js — the Homebrew cask and the winget manifests (scripts/packaging.mjs): written from a release's
 * SHA256SUMS.txt, read back as Ruby and as YAML, and the committed files under packaging/ held to be the
 * generator's output and nothing else. Nothing is downloaded and nothing is published.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const YAML = require('yaml');

const root = path.resolve(__dirname, '..');
const packaging = path.join(root, 'packaging');
const hasRuby = spawnSync('ruby', ['--version'], { encoding: 'utf8' }).status === 0;

const sum = (seed) => seed.repeat(64).slice(0, 64);
/** A SHA256SUMS.txt of a release: the six archives, and the installers when asked for. */
const sumsText = (version, { installers = false } = {}) => {
  const names = [`mac-arm64.dmg`, `mac-x64.dmg`, `win-x64.zip`, `win-arm64.zip`, `linux-x64.tar.gz`, `linux-arm64.tar.gz`];
  if (installers)
    names.push('win-x64.exe', 'win-arm64.exe', 'linux-x64.AppImage', 'linux-arm64.AppImage', 'linux-x64.deb', 'linux-arm64.deb');
  return names
    .flatMap((end, i) => [`${sum(String(i + 1))}  Orkosi-${version}-${end}\n`, `${sum(String(i + 1))}  Orkosi-${end}\n`])
    .concat([`${sum('a')}  install.sh\n`, `${sum('b')}  install.ps1\n`])
    .join('');
};

test('the checksum file is read as shasum writes it, with or without the binary mark', async () => {
  const { parseSums } = await import('../scripts/packaging.mjs');
  const sums = parseSums(`${sum('1')}  Orkosi-1.2.3-mac-arm64.dmg\n${sum('2')} *Orkosi-1.2.3-mac-x64.dmg\n\nnot a line\n`);
  assert.deepEqual([...sums.keys()], ['Orkosi-1.2.3-mac-arm64.dmg', 'Orkosi-1.2.3-mac-x64.dmg']);
  assert.equal(sums.get('Orkosi-1.2.3-mac-x64.dmg'), sum('2'));
});

test('the Homebrew cask names the version, both disk images with their checksums, the app and what a removal takes away', async (t) => {
  const { caskOf, parseSums } = await import('../scripts/packaging.mjs');
  const cask = caskOf({ version: '1.2.3', sums: parseSums(sumsText('1.2.3')) });
  assert.match(cask, /^cask "orkosi" do$/m);
  assert.match(cask, /version "1\.2\.3"/);
  assert.match(cask, new RegExp(`sha256 arm: +"${sum('1')}",\\n +intel: "${sum('2')}"`));
  assert.match(
    cask,
    /url "https:\/\/github\.com\/Orkosi\/orkosi-desktop\/releases\/download\/v#\{version\}\/Orkosi-#\{version\}-mac-#\{arch\}\.dmg"/,
  );
  assert.match(cask, /arch arm: "arm64", intel: "x64"/);
  assert.match(cask, /^ {2}app "Orkosi\.app"$/m);
  assert.match(cask, /strategy :github_latest/);
  assert.ok(cask.includes('"~/Library/Application Support/Orkosi"'), 'the folder the packaged app keeps its settings in (app.setName)');
  assert.ok(!/[^\x20-\x7e\n]/.test(cask), 'plain characters only');
  // a release without a Mac file cannot have a cask
  assert.throws(
    () => caskOf({ version: '1.2.3', sums: parseSums(`${sum('1')}  Orkosi-1.2.3-win-x64.zip\n`) }),
    /does not name Orkosi-1\.2\.3-mac-arm64\.dmg/,
  );
  if (!hasRuby) return t.skip('no ruby on this computer');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-cask-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'orkosi.rb'), cask);
  const ruby = spawnSync('ruby', ['-c', path.join(dir, 'orkosi.rb')], { encoding: 'utf8' });
  assert.equal(ruby.status, 0, ruby.stderr);
});

test('the winget manifests describe the one-click installer when the release has it, else the archive as a portable program', async () => {
  const { wingetOf, wingetKind, parseSums, WINGET_ID } = await import('../scripts/packaging.mjs');
  assert.equal(WINGET_ID, 'Orkosi.Orkosi');
  const required = (doc, type) => {
    assert.equal(doc.PackageIdentifier, 'Orkosi.Orkosi');
    assert.equal(doc.PackageVersion, '1.2.3');
    assert.equal(doc.ManifestType, type);
    assert.equal(doc.ManifestVersion, '1.6.0');
  };

  // today's release: the archives only
  const archives = parseSums(sumsText('1.2.3'));
  assert.equal(wingetKind(archives, '1.2.3'), 'zip');
  const fromZip = wingetOf({ version: '1.2.3', sums: archives });
  assert.deepEqual(Object.keys(fromZip).sort(), ['Orkosi.Orkosi.installer.yaml', 'Orkosi.Orkosi.locale.en-US.yaml', 'Orkosi.Orkosi.yaml']);
  const zipInstaller = YAML.parse(fromZip['Orkosi.Orkosi.installer.yaml']);
  required(zipInstaller, 'installer');
  assert.equal(zipInstaller.InstallerType, 'zip');
  assert.equal(zipInstaller.NestedInstallerType, 'portable');
  assert.equal(zipInstaller.Installers.length, 2);
  assert.deepEqual(
    zipInstaller.Installers.map((i) => [i.Architecture, i.InstallerUrl, i.InstallerSha256]),
    [
      ['x64', 'https://github.com/Orkosi/orkosi-desktop/releases/download/v1.2.3/Orkosi-1.2.3-win-x64.zip', sum('3').toUpperCase()],
      ['arm64', 'https://github.com/Orkosi/orkosi-desktop/releases/download/v1.2.3/Orkosi-1.2.3-win-arm64.zip', sum('4').toUpperCase()],
    ],
  );
  assert.deepEqual(zipInstaller.Installers[0].NestedInstallerFiles, [
    { RelativeFilePath: 'Orkosi-1.2.3-win-x64\\Orkosi.exe', PortableCommandAlias: 'orkosi' },
  ]);

  // a release the runners built: the one-click installer, for this person only, silent with /S
  const withInstallers = parseSums(sumsText('1.2.3', { installers: true }));
  assert.equal(wingetKind(withInstallers, '1.2.3'), 'exe');
  const fromExe = wingetOf({ version: '1.2.3', sums: withInstallers });
  const exeInstaller = YAML.parse(fromExe['Orkosi.Orkosi.installer.yaml']);
  required(exeInstaller, 'installer');
  assert.equal(exeInstaller.InstallerType, 'nullsoft');
  assert.equal(exeInstaller.Scope, 'user');
  assert.deepEqual(exeInstaller.InstallerSwitches, { Silent: '/S', SilentWithProgress: '/S' });
  assert.deepEqual(
    exeInstaller.Installers.map((i) => [i.Architecture, i.InstallerUrl.split('/').pop(), i.InstallerSha256]),
    [
      ['x64', 'Orkosi-1.2.3-win-x64.exe', sum('7').toUpperCase()],
      ['arm64', 'Orkosi-1.2.3-win-arm64.exe', sum('8').toUpperCase()],
    ],
  );
  assert.equal(exeInstaller.Installers[0].NestedInstallerFiles, undefined);

  const locale = YAML.parse(fromExe['Orkosi.Orkosi.locale.en-US.yaml']);
  required(locale, 'defaultLocale');
  assert.equal(locale.PackageLocale, 'en-US');
  assert.equal(locale.Publisher, 'Orkosi');
  assert.equal(locale.PackageName, 'Orkosi');
  assert.equal(locale.License, 'MIT');
  assert.equal(locale.ReleaseNotesUrl, 'https://github.com/Orkosi/orkosi-desktop/releases/tag/v1.2.3');
  assert.ok(locale.ShortDescription.length <= 256);
  const version = YAML.parse(fromExe['Orkosi.Orkosi.yaml']);
  required(version, 'version');
  assert.equal(version.DefaultLocale, 'en-US');

  // no Windows file at all: no manifest
  assert.throws(
    () => wingetOf({ version: '1.2.3', sums: parseSums(`${sum('1')}  Orkosi-1.2.3-mac-arm64.dmg\n`) }),
    /names no Windows file/,
  );
});

test('the committed cask and manifests are the generator’s output for the release they name, and not edited by hand', async () => {
  const { filesOf, parseSums } = await import('../scripts/packaging.mjs');
  const cask = fs.readFileSync(path.join(packaging, 'homebrew', 'Casks', 'orkosi.rb'), 'utf8');
  const version = /^ {2}version "(\d+\.\d+\.\d+)"$/m.exec(cask)?.[1];
  assert.ok(version, 'the cask names its version');
  const sumsText = fs.readFileSync(path.join(packaging, 'SHA256SUMS.txt'), 'utf8');
  const sums = parseSums(sumsText);
  assert.ok(sums.has(`Orkosi-${version}-mac-arm64.dmg`), 'the kept checksums are those of the release the cask names');
  const files = filesOf({ version, sums, sumsText });
  for (const [name, text] of Object.entries(files)) {
    assert.equal(
      fs.readFileSync(path.join(packaging, name), 'utf8'),
      text,
      `packaging/${name} differs from the generator: run node scripts/packaging.mjs`,
    );
  }
  const manifests = fs.readdirSync(path.join(packaging, 'winget', 'manifests', 'o', 'Orkosi', 'Orkosi'));
  assert.deepEqual(manifests, [version], 'one version of manifests is kept: the one the cask names');
  // the files are for a published version: never ahead of the one in package.json
  const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const n = (v) => v.split('.').map(Number);
  const after = (a, b) =>
    n(a).findIndex((x, i) => x !== n(b)[i]) !== -1 &&
    n(a)[n(a).findIndex((x, i) => x !== n(b)[i])] > n(b)[n(a).findIndex((x, i) => x !== n(b)[i])];
  assert.equal(after(version, current), false, `${version} is not after ${current}`);
  // the generated files are never hand-edited: the check says so too
  const check = spawnSync(process.execPath, [path.join(root, 'scripts', 'packaging.mjs'), '--check', '--version', version], {
    encoding: 'utf8',
  });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /holds the generated files/);
});

test('a second release replaces only the previous generated manifests and checks reject leftover versions', (t) => {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-packaging-')));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const cli = path.join(temp, 'scripts', 'packaging.mjs');
  fs.mkdirSync(path.dirname(cli));
  fs.copyFileSync(path.join(root, 'scripts', 'packaging.mjs'), cli);
  const generate = (version, ...args) => {
    const file = path.join(temp, 'sums.txt');
    fs.writeFileSync(file, sumsText(version, { installers: version === '1.2.4' }));
    return spawnSync(process.execPath, [cli, '--version', version, '--sums', file, ...args], { encoding: 'utf8' });
  };
  const versions = path.join(temp, 'packaging', 'winget', 'manifests', 'o', 'Orkosi', 'Orkosi');
  assert.equal(generate('1.2.3').status, 0);
  const notes = path.join(versions, '1.2.3', 'notes.txt');
  fs.writeFileSync(notes, 'local');
  assert.notEqual(generate('1.2.4').status, 0);
  assert.equal(fs.readFileSync(notes, 'utf8'), 'local');
  fs.unlinkSync(notes);
  const manifest = path.join(versions, '1.2.3', 'Orkosi.Orkosi.yaml');
  const original = fs.readFileSync(manifest, 'utf8');
  fs.appendFileSync(manifest, '# edited');
  assert.notEqual(generate('1.2.4').status, 0);
  assert.equal(fs.readFileSync(manifest, 'utf8'), original + '# edited');
  fs.writeFileSync(manifest, original);
  assert.equal(generate('1.2.3', '--check').status, 0);
  assert.equal(generate('1.2.4').status, 0);
  assert.deepEqual(fs.readdirSync(versions), ['1.2.4']);
  assert.equal(generate('1.2.4', '--check').status, 0);
  fs.mkdirSync(path.join(versions, '1.2.3'));
  assert.notEqual(generate('1.2.4', '--check').status, 0);
  assert.ok(fs.existsSync(path.join(versions, '1.2.3')), 'the check writes nothing');
});
