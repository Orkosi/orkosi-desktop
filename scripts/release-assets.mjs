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
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeFeeds } from './update-feed.mjs';

const root = path.resolve(import.meta.dirname, '..');

/** The six computers a release is built for, with the kind of file each gets. */
export const TARGETS = Object.freeze([
  Object.freeze({ id: 'mac-arm64', ext: 'dmg' }),
  Object.freeze({ id: 'mac-x64', ext: 'dmg' }),
  Object.freeze({ id: 'win-x64', ext: 'zip' }),
  Object.freeze({ id: 'win-arm64', ext: 'zip' }),
  Object.freeze({ id: 'linux-x64', ext: 'tar.gz' }),
  Object.freeze({ id: 'linux-arm64', ext: 'tar.gz' }),
]);

/** The name with the version, and the name that never changes, of one computer's file. */
export const namesOf = (target, version) => ({
  versioned: `Orkosi-${version}-${target.id}.${target.ext}`,
  fixed: `Orkosi-${target.id}.${target.ext}`,
});

/**
 * What to do with the files that are there: which fixed-name copies to make and which installers are missing.
 * @param {string[]} present  the file names in release/
 * @param {string} version
 * @returns {{ copies: { from: string, to: string }[], missing: string[] }}
 */
export function plan(present, version) {
  const have = new Set(present);
  const copies = [];
  const missing = [];
  for (const target of TARGETS) {
    const { versioned, fixed } = namesOf(target, version);
    if (have.has(versioned)) copies.push({ from: versioned, to: fixed });
    else missing.push(versioned);
  }
  return { copies, missing };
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

/** Makes the files in `release` and answers their names, the installers first. */
export function prepare({ release, version, scripts, icon, allowMissing = false }) {
  const { copies, missing } = plan(fs.readdirSync(release), version);
  if (missing.length && !allowMissing) {
    throw new Error(`release/ does not hold ${missing.join(', ')}. Build them first (npm run dist), or pass --partial.`);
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
  names.push(...writeFeeds(release, version));
  fs.writeFileSync(path.join(release, 'SHA256SUMS.txt'), sumsOf(release, names));
  return [...names, 'SHA256SUMS.txt'];
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const names = prepare({
    release: path.join(root, 'release'),
    version,
    scripts: path.join(root, 'scripts'),
    icon: path.join(root, 'build', 'icon.png'),
    allowMissing: process.argv.includes('--partial'),
  });
  console.log(`release/ holds the ${names.length} files of ${version}. To add them to the release:\n`);
  console.log(`  gh release upload v${version} ${names.map((n) => `release/${n}`).join(' ')} --clobber`);
}
