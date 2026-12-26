/**
 * update-feed.mjs — the files the app reads to update itself (electron-updater, `src/main/self-update.js`), written
 * by `npm run release:assets` beside the installers:
 *
 *   latest-mac.yml           the Mac zips (Apple silicon and Intel; the app picks the one of its processor)
 *   latest.yml               the Windows installer (.exe; the app picks the one of its processor)
 *   latest-linux.yml         the Linux AppImage for x64
 *   latest-linux-arm64.yml   the Linux AppImage for arm64
 *
 * Each one names its files with their size and their sha512 (base64, the form electron-updater checks a download
 * against), and is written only when at least one of its files is in `release/`: a release built as archives only
 * (the .zip and .tar.gz of the one-command install) gets no feed for that system, and the app keeps offering the
 * download, saying why. The app's feed is the release page of this repository (`publish: github` in
 * electron-builder.yml): GitHub answers `releases/download/v<version>/latest-mac.yml` with the file uploaded here.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

/** The feed files, each with the installers it may name, for one version. */
export const FEEDS = Object.freeze([
  Object.freeze({ name: 'latest-mac.yml', files: (v) => [`Orkosi-${v}-mac-arm64.zip`, `Orkosi-${v}-mac-x64.zip`] }),
  Object.freeze({ name: 'latest.yml', files: (v) => [`Orkosi-${v}-win-x64.exe`, `Orkosi-${v}-win-arm64.exe`] }),
  Object.freeze({ name: 'latest-linux.yml', files: (v) => [`Orkosi-${v}-linux-x64.AppImage`] }),
  Object.freeze({ name: 'latest-linux-arm64.yml', files: (v) => [`Orkosi-${v}-linux-arm64.AppImage`] }),
]);

/** The sha512 of a file as electron-updater writes it (base64), read in pieces. */
export function sha512Of(file) {
  const hash = createHash('sha512');
  const fd = fs.openSync(file, 'r');
  const part = Buffer.alloc(1 << 20);
  for (let n = fs.readSync(fd, part); n > 0; n = fs.readSync(fd, part)) hash.update(part.subarray(0, n));
  fs.closeSync(fd);
  return hash.digest('base64');
}

/**
 * One feed file's text. @param {string} version @param {{ url: string, sha512: string, size: number }[]} files
 * @param {Date} [at] when the release was made
 */
export function feedText(version, files, at = new Date()) {
  if (!files.length) throw new Error('A feed names at least one file.');
  return YAML.stringify({
    version,
    files,
    path: files[0].url,
    sha512: files[0].sha512,
    releaseDate: at.toISOString(),
  });
}

/**
 * Which feeds the files in `release/` make, and of which files.
 * @param {string[]} present the file names in release/
 * @returns {{ name: string, files: string[] }[]} only the feeds with at least one file there
 */
export function planFeeds(present, version) {
  const have = new Set(present);
  return FEEDS.map((feed) => ({ name: feed.name, files: feed.files(version).filter((f) => have.has(f)) })).filter((f) => f.files.length);
}

/** Writes the feed files into `release` and answers their names. */
export function writeFeeds(release, version, at = new Date()) {
  const written = [];
  for (const feed of planFeeds(fs.readdirSync(release), version)) {
    const files = feed.files.map((url) => ({
      url,
      sha512: sha512Of(path.join(release, url)),
      size: fs.statSync(path.join(release, url)).size,
    }));
    fs.writeFileSync(path.join(release, feed.name), feedText(version, files, at));
    written.push(feed.name);
  }
  return written;
}
