/**
 * dist.mjs — builds the installers: `npm run dist -- <mac|linux|win> [arm64|x64 ...] [--low-disk] [--archive]`.
 *
 * The terminal's native module (node-pty) comes as one small package per system and processor. npm installs only
 * the one of the computer it runs on, so for every installer this script fetches the package of ITS system, keeps
 * the others out, and packages. One computer can then build every installer.
 *
 * A build is done in stages so it fits a nearly full disk (about 300 MB unpacked, 120 MB packed, per installer):
 *   1. the app is put together unpacked;
 *   2. on a Mac it is sealed with a local (ad-hoc) signature, here and not by electron-builder;
 *   3. each installer is made from that one unpacked copy, which is removed at the end.
 * `--low-disk` also removes the downloaded Electron archive as soon as it is unpacked, and after every installer
 * runs the command in ORKOSI_DIST_EACH with the file as "$1" (for example: upload it, then delete it).
 * `--archive` makes no installer: the unpacked app is packed as it is (.tar.gz for Linux, .zip for Windows and Mac),
 * which needs no second copy of the app on disk. An installer needs about 700 MB free, an archive about 450 MB;
 * the script stops before a step that would fill the disk.
 * `--also-archive` makes the installers AND the archive from the same unpacked copy: what a runner of
 * .github/workflows/release.yml does for its own system, so a release's archive and installer hold the same files.
 *
 * Every file is named Orkosi-<version>-<mac|win|linux>-<arm64|x64>.<ext>. electron-builder writes the Linux
 * processor the Debian way (amd64) or the AppImage way (x86_64); those are renamed to the one word the other files
 * and scripts/release-assets.mjs use.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { builderArgs, developerRequirement, macSigning, says } from './mac-signing.mjs';
import { requireFreshOutput, signingArgs, verifyWindowsSignature } from './release-signing.mjs';
import { normalName } from './release-assets.mjs';

const root = path.resolve(import.meta.dirname, '..');
const release = path.join(root, 'release');
const scope = path.join(root, 'node_modules', '@lydell');
const version = JSON.parse(fs.readFileSync(path.join(scope, 'node-pty', 'package.json'), 'utf8')).version;
const SYSTEMS = { mac: 'darwin', linux: 'linux', win: 'win32' };
// (the Mac zip is what a signed copy downloads to update itself: scripts/update-feed.mjs names it in latest-mac.yml)
const TARGETS = { mac: ['dmg', 'zip'], linux: ['AppImage', 'deb'], win: ['nsis'] };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts });

// Windows npm and npx are shell shims, not executables. Use the local CLI entry points
// with this Node runtime and the system archiver, even under a Git Bash runner.
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
const builder = path.join(root, 'node_modules/electron-builder/cli.js');
const args = process.argv.slice(2);
const lowDisk = args.includes('--low-disk');
const archive = args.includes('--archive');
const alsoArchive = args.includes('--also-archive');
const appVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

/** Stops before a step that would fill the disk (other work on this computer needs room too). */
function needFree(mb, step) {
  const stat = fs.statfsSync(root);
  const free = Math.floor((stat.bavail * stat.bsize) / 1048576);
  if (free < mb) throw new Error(`${step} needs about ${mb} MB free and this disk has ${free} MB.`);
}
const [system, ...asked] = args.filter((a) => !a.startsWith('--'));
if (!SYSTEMS[system]) {
  console.error('usage: npm run dist -- <mac|linux|win> [arm64|x64 ...] [--low-disk] [--archive | --also-archive]');
  process.exit(2);
}
const archs = asked.length ? asked : system === 'win' ? ['x64'] : ['arm64', 'x64'];

/** Exactly one platform package of node-pty in node_modules: the one of the installer being built. */
function onlyPty(platform, arch) {
  const wanted = `node-pty-${platform}-${arch}`;
  for (const name of fs.readdirSync(scope)) {
    if (name.startsWith('node-pty-') && name !== wanted) fs.rmSync(path.join(scope, name), { recursive: true, force: true });
  }
  const dir = path.join(scope, wanted);
  if (fs.existsSync(dir)) return;
  const tgz = execFileSync(
    process.execPath,
    [
      process.env.npm_execpath ||
        path.resolve(
          path.dirname(process.execPath),
          process.platform === 'win32' ? 'node_modules/npm/bin/npm-cli.js' : '../lib/node_modules/npm/bin/npm-cli.js',
        ),
      'pack',
      `@lydell/${wanted}@${version}`,
      '--silent',
    ],
    { cwd: scope, encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .pop();
  fs.mkdirSync(dir);
  execFileSync(tar, ['-xzf', path.join(scope, tgz), '-C', dir, '--strip-components=1']);
  fs.rmSync(path.join(scope, tgz));
  // debug symbols of the Windows build are ten times the size of the module and never loaded
  for (const file of fs.readdirSync(dir, { recursive: true })) if (String(file).endsWith('.pdb')) fs.rmSync(path.join(dir, String(file)));
}

/** Where electron-builder leaves the unpacked app of one system and processor. */
function unpackedDir(arch) {
  if (system === 'mac') return path.join(release, arch === 'arm64' ? 'mac-arm64' : 'mac');
  return path.join(release, arch === 'x64' ? `${system}-unpacked` : `${system}-${arch}-unpacked`);
}

/** The Electron archives electron-builder downloaded (a cache: the next build downloads what it needs). */
function dropElectronArchives() {
  const cache =
    process.env.ELECTRON_CACHE ||
    (process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Caches', 'electron')
      : process.platform === 'win32'
        ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'electron', 'Cache')
        : path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'electron'));
  if (!fs.existsSync(cache)) return;
  for (const file of fs.readdirSync(cache, { recursive: true })) {
    if (/electron-v[\d.]+-(darwin|linux|win32)-\w+\.zip$/.test(String(file))) fs.rmSync(path.join(cache, String(file)), { force: true });
  }
}

const files = () => (fs.existsSync(release) ? fs.readdirSync(release).filter((n) => fs.statSync(path.join(release, n)).isFile()) : []);

// the Mac build: with the Developer ID of this computer, and Apple's check, when they are there (mac-signing.mjs)
const signing = system === 'mac' ? macSigning() : { identity: null, profile: '', notary: false };
const extraSigning = signingArgs(system, signing);
const signArgs = [...builderArgs(signing.identity, signing.notary), ...extraSigning];
function checkWindowsSignature(file) {
  if (system !== 'win' || !extraSigning.length) return;
  verifyWindowsSignature(file);
}
const signed = Boolean(signing.identity || extraSigning.length);
if (signed) requireFreshOutput(files(), appVersion, system, archs);
// electron-builder gives unrelated Apple environment credentials precedence over the checked Keychain profile.
const signEnv = { ...process.env };
if (signing.notary) {
  for (const key of ['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER', 'APPLE_KEYCHAIN'])
    delete signEnv[key];
  signEnv.APPLE_KEYCHAIN_PROFILE = signing.profile;
}
const verifyMac = (file) =>
  run('codesign', ['--verify', '--deep', '--strict', ...(signing.identity ? [developerRequirement(signing.identity.team)] : []), file]);
if (system === 'mac') console.log(says(signing));

run(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build']);
// the dictation helper goes beside the app on a Mac (electron-builder.yml copies native/speech-mac/out; the folder
// has to be there on every system, empty where no helper is built)
fs.mkdirSync(path.join(root, 'native', 'speech-mac', 'out'), { recursive: true });
if (system === 'mac') run(process.execPath, ['scripts/speech-mac.mjs']);
for (const arch of archs) {
  onlyPty(SYSTEMS[system], arch);
  // 1. the unpacked app, with publisher signing if configured
  needFree(450, 'Putting the app together');
  run(process.execPath, [builder, `--${system}`, `--${arch}`, '--dir', '--publish', 'never', ...signArgs], { env: signEnv });
  if (lowDisk) dropElectronArchives();
  const unpacked = unpackedDir(arch);
  const app =
    system === 'mac'
      ? path.join(
          unpacked,
          fs.readdirSync(unpacked).find((n) => n.endsWith('.app')),
        )
      : unpacked;
  if (system === 'win') checkWindowsSignature(path.join(unpacked, 'Orkosi.exe'));
  // 2. the local seal, when there is no Developer ID: Apple silicon runs nothing without one, and a broken one
  //    stops the app from opening. With a Developer ID electron-builder signed the app in step 1 (and Apple checked it).
  if (system === 'mac') {
    if (process.platform !== 'darwin') throw new Error('The Mac installer is built on a Mac (its seal is made by macOS).');
    if (!signing.identity) run('codesign', ['--force', '--deep', '--sign', '-', app]);
    verifyMac(app);
    if (signing.notary) {
      run('xcrun', ['stapler', 'validate', app]);
      run('spctl', ['--assess', '--type', 'execute', '--verbose', app]);
    }
  }
  const each = (full) => lowDisk && process.env.ORKOSI_DIST_EACH && run('sh', ['-c', process.env.ORKOSI_DIST_EACH, 'dist-each', full]);
  // 3a. the app as it is, in one archive
  // The Mac target list already creates the update ZIP. Never build it twice with --also-archive.
  if (archive || (alsoArchive && system !== 'mac')) {
    needFree(180, 'Packing the archive');
    const name = `Orkosi-${appVersion}-${system}-${arch}`;
    if (system === 'mac') {
      // ditto keeps the links and the seal of an app bundle
      run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, path.join(release, `${name}.zip`)]);
      each(path.join(release, `${name}.zip`));
    } else {
      const named = path.join(release, name);
      fs.renameSync(unpacked, named);
      const out = system === 'linux' ? `${name}.tar.gz` : `${name}.zip`;
      // (packed on a Mac, tar would write the Mac's own file notes into the archive, and every Linux tar then
      // warns about each one while unpacking: COPYFILE_DISABLE and --no-xattrs keep them out)
      if (system === 'linux')
        run(tar, ['--no-xattrs', '-czf', out, name], { cwd: release, env: { ...process.env, COPYFILE_DISABLE: '1' } });
      // (a Windows computer has no `zip`; its own tar writes a zip when the name ends in .zip)
      else if (process.platform === 'win32') run(tar, ['-a', '-cf', out, name], { cwd: release });
      else run('zip', ['-r', '-q', '-X', out, name], { cwd: release });
      fs.renameSync(named, unpacked);
      each(path.join(release, out));
    }
  }
  // 3b. every installer from that one copy
  for (const target of archive ? [] : TARGETS[system]) {
    needFree(450, `The ${target} installer`);
    const before = new Set(files());
    const expected = `Orkosi-${appVersion}-${system}-${arch}.${target === 'nsis' ? 'exe' : target}`;
    let verified = false;
    run(process.execPath, [
      builder,
      `--${system}`,
      target,
      `--${arch}`,
      '--prepackaged',
      app,
      '--publish',
      'never',
      // (the app is signed already: only the installer is made here)
      ...(signing.identity ? signArgs.map((a) => (a.startsWith('-c.mac.notarize=') ? '-c.mac.notarize=false' : a)) : signArgs),
    ]);
    for (const made of files()) {
      if (before.has(made)) continue;
      let name = made;
      let full = path.join(release, name);
      if (/\.(blockmap|yml|yaml)$/.test(name)) {
        fs.rmSync(full);
        continue;
      }
      // one name scheme for every file of a release (release-assets.mjs reads these names)
      if (normalName(name) !== name) {
        name = normalName(name);
        fs.renameSync(full, path.join(release, name));
        full = path.join(release, name);
      }
      if (name.endsWith('.exe')) checkWindowsSignature(full);
      // the disk image itself is signed and checked too, and carries Apple's answer: it opens with no network
      if (system === 'mac' && name.endsWith('.dmg') && signing.identity) {
        run('codesign', ['--force', '--timestamp', '--sign', signing.identity.name, full]);
        verifyMac(full);
        if (signing.notary) {
          run('xcrun', ['notarytool', 'submit', full, '--keychain-profile', signing.profile, '--wait']);
          run('xcrun', ['stapler', 'staple', full]);
          run('xcrun', ['stapler', 'validate', full]);
          run('spctl', ['--assess', '--type', 'open', '--context', 'context:primary-signature', '--verbose', full]);
        }
      }
      if (name === expected) verified = true;
      each(full);
    }
    if (signed && !verified) throw new Error(`Missing newly built file: ${expected}`);
  }
  fs.rmSync(unpacked, { recursive: true, force: true });
}
// leave node_modules as npm made it: the package of this computer
onlyPty(process.platform, process.arch);
console.log(files().join('\n'));
