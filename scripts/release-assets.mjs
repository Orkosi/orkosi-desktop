/**
 * release-assets.mjs — what a release holds beside the installers `npm run dist` made: `npm run release:assets`.
 *
 * A link on a website or in a script cannot know the version, so every installer is in the release twice: under its
 * name with the version (`Orkosi-0.13.2-mac-arm64.dmg`, what a person reads on the release page) and under a name
 * that never changes (`Orkosi-mac-arm64.dmg`). GitHub answers
 * `…/releases/latest/download/Orkosi-mac-arm64.dmg` with the newest one: that address is what the download page of
 * orkosi.com, the README and the install scripts use.
 *
 * In `release/` this makes, for the version in package.json:
 *   - the copy of every installer under its fixed name (a clone on a disk that can: no second 130 MB);
 *   - `install.sh` and `install.ps1` (scripts/), the one-command installs;
 *   - `Orkosi-icon.png` (build/icon.png), the picture of the Linux menu entry install.sh writes;
 *   - `latest-mac.yml`, `latest.yml`, `latest-linux*.yml` (update-feed.mjs): what the app reads to update itself,
 *     one per system whose self-updating build is there (the Mac zips, the Windows .exe, the Linux AppImage);
 *   - `SHA256SUMS.txt` over all of them, which the install scripts check a download against.
 * It then prints the command that uploads them. It uploads nothing itself.
 *
 * Two kinds of file are in a release. The six ARCHIVES (`TARGETS`: the Mac disk images, the Windows zips, the
 * Linux tarballs) are what every link depends on and are always required. The INSTALLERS (the Windows `.exe`, the
 * Linux `.AppImage` and `.deb`) can only be made on GitHub's runners (.github/workflows/release.yml): a release
 * built there passes `--complete`, which requires them too; one built on a Mac leaves them out and says so.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FEEDS, planFeeds, writeFeeds } from './update-feed.mjs';

const root = path.resolve(import.meta.dirname, '..');

/** The six computers a release is built for, with the kind of file each gets. Every link depends on these. */
export const TARGETS = Object.freeze([
  Object.freeze({ id: 'mac-arm64', ext: 'dmg' }),
  Object.freeze({ id: 'mac-x64', ext: 'dmg' }),
  Object.freeze({ id: 'win-x64', ext: 'zip' }),
  Object.freeze({ id: 'win-arm64', ext: 'zip' }),
  Object.freeze({ id: 'linux-x64', ext: 'tar.gz' }),
  Object.freeze({ id: 'linux-arm64', ext: 'tar.gz' }),
]);

/** The installers GitHub's runners add beside the archives: one-click for Windows, AppImage and deb for Linux. */
export const INSTALLERS = Object.freeze([
  Object.freeze({ id: 'win-x64', ext: 'exe' }),
  Object.freeze({ id: 'win-arm64', ext: 'exe' }),
  Object.freeze({ id: 'linux-x64', ext: 'AppImage' }),
  Object.freeze({ id: 'linux-arm64', ext: 'AppImage' }),
  Object.freeze({ id: 'linux-x64', ext: 'deb' }),
  Object.freeze({ id: 'linux-arm64', ext: 'deb' }),
]);

/** Every file a complete release holds, the archives first. */
export const ALL = Object.freeze([...TARGETS, ...INSTALLERS]);

/**
 * The one name scheme, Orkosi-<version>-<system>-<arm64|x64>.<ext>: a Linux processor electron-builder wrote the
 * Debian way (amd64), the AppImage way (x86_64) or the kernel's way (aarch64), said as every other file says it.
 */
export const normalName = (name) =>
  String(name)
    .replace(/-linux-(x86_64|amd64)\./, '-linux-x64.')
    .replace(/-linux-aarch64\./, '-linux-arm64.');

/** The name with the version, and the name that never changes, of one computer's file. */
export const namesOf = (target, version) => ({
  versioned: `Orkosi-${version}-${target.id}.${target.ext}`,
  fixed: `Orkosi-${target.id}.${target.ext}`,
});

/**
 * What to do with the files that are there: which fixed-name copies to make and which required files are missing.
 * @param {string[]} present  the file names in release/
 * @param {string} version
 * @param {{ complete?: boolean }} [opts]  `complete`: the installers are required too (a release built by the runners)
 * @returns {{ copies: { from: string, to: string }[], missing: string[], absent: string[] }}
 *   `missing`: required files that are not there; `absent`: installers that are not there and were not required
 */
export function plan(present, version, { complete = false } = {}) {
  const have = new Set(present);
  const copies = [];
  const missing = [];
  const absent = [];
  for (const target of ALL) {
    const { versioned, fixed } = namesOf(target, version);
    const required = complete || TARGETS.includes(target);
    if (have.has(versioned)) copies.push({ from: versioned, to: fixed });
    else if (required) missing.push(versioned);
    else absent.push(versioned);
  }
  return { copies, missing, absent };
}

/** One line of SHA256SUMS.txt per file, in the form `shasum -a 256` writes and `shasum -c` reads. */
export function sumsOf(dir, names) {
  return names
    .map((name) => {
      const hash = createHash('sha256');
      const fd = fs.openSync(path.join(dir, name), 'r');
      const part = Buffer.alloc(1 << 20);
      for (let n = fs.readSync(fd, part); n > 0; n = fs.readSync(fd, part)) hash.update(part.subarray(0, n));
      fs.closeSync(fd);
      return `${hash.digest('hex')}  ${name}\n`;
    })
    .join('');
}

/**
 * Makes the files in `release` and answers their names, the installers first.
 * `allowMissing`: a release in part (a test, one system's files); `complete`: the installers are required too.
 */
export function prepare({ release, version, scripts, icon, allowMissing = false, complete = false }) {
  const { copies, missing } = plan(fs.readdirSync(release), version, { complete });
  if (missing.length && !allowMissing) {
    throw new Error(`release/ does not hold ${missing.join(', ')}. Build them first (npm run dist), or pass --partial.`);
  }
  // The Mac update archives have no unversioned download aliases. Include them
  // directly in the manifest and reject an incomplete update on any platform.
  const inputs = new Set(planFeeds(fs.readdirSync(release), version).flatMap((f) => f.files));
  if (complete) {
    const absent = FEEDS.flatMap((f) => f.files(version)).filter((file) => !inputs.has(file));
    if (absent.length) throw new Error('Missing update archives: ' + absent.join(', '));
  }
  const names = [];
  for (const { from, to } of copies) {
    fs.rmSync(path.join(release, to), { force: true });
    fs.copyFileSync(path.join(release, from), path.join(release, to), fs.constants.COPYFILE_FICLONE);
    names.push(from, to);
  }
  for (const name of ['install.sh', 'install.ps1']) {
    fs.copyFileSync(path.join(scripts, name), path.join(release, name));
    names.push(name);
  }
  fs.copyFileSync(icon, path.join(release, 'Orkosi-icon.png'));
  names.push('Orkosi-icon.png');
  for (const file of inputs) if (!names.includes(file)) names.push(file);
  names.push(...writeFeeds(release, version));
  fs.writeFileSync(path.join(release, 'SHA256SUMS.txt'), sumsOf(release, names));
  return [...names, 'SHA256SUMS.txt'];
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const release = path.join(root, 'release');
  const complete = process.argv.includes('--complete');
  const names = prepare({
    release,
    version,
    scripts: path.join(root, 'scripts'),
    icon: path.join(root, 'build', 'icon.png'),
    allowMissing: process.argv.includes('--partial'),
    complete,
  });
  const { absent } = plan(fs.readdirSync(release), version, { complete });
  if (absent.length) console.log(`Without the installers only GitHub's runners make: ${absent.join(', ')}.\n`);
  console.log(`release/ holds the ${names.length} files of ${version}. To add them to the release:\n`);
  console.log(`  gh release upload v${version} ${names.map((n) => `release/${n}`).join(' ')} --clobber`);
}
