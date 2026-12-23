'use strict';

/**
 * updates.js — whether a newer Orkosi for desktop is out. The app asks the public release page of its own repository
 * once a day (nothing about the person or this computer is sent: it is one plain read), and when a newer version is
 * there it says so, with its notes and the file for this computer. The app does not replace itself: its installers
 * carry no publisher certificate yet, and a system only lets a signed app do that. The person downloads the file and
 * opens it; the conversations and the folders are there when the new version opens.
 */
const REPO = 'https://github.com/Orkosi/orkosi-desktop';
const FEED = 'https://api.github.com/repos/Orkosi/orkosi-desktop/releases/latest';
const DAY = 24 * 60 * 60 * 1000;

/** "1.4.10" → [1, 4, 10]; anything else → null. */
const numbers = (version) => {
  const found = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? '').trim());
  return found ? found.slice(1).map(Number) : null;
};
/** Whether version `a` is later than `b`. Something that is not a version is never later. */
function newer(a, b) {
  const x = numbers(a);
  const y = numbers(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The part of an installer's name that says which computer it is for. */
const partOf = (platform, arch) => {
  const system = { darwin: 'mac', win32: 'win', linux: 'linux' }[platform];
  return system && (arch === 'arm64' || arch === 'x64') ? `-${system}-${arch}.` : null;
};
/** Only an address of the app's own release page is ever handed to the system to open. */
const ours = (url) => (typeof url === 'string' && url.startsWith(`${REPO}/releases/`) && !/[\s"'<>\\]/.test(url) ? url : null);

/**
 * What a release says, for this computer. @param {any} release the answer of the release page
 * @returns {{ version: string, page: string, download: string|null, file: string|null }|null}
 */
function releaseOf(release, { version, platform, arch }) {
  const tag = typeof release?.tag_name === 'string' ? release.tag_name : '';
  if (release?.draft || release?.prerelease || !newer(tag, version)) return null;
  const page = ours(release.html_url) || `${REPO}/releases/tag/${tag}`;
  const part = partOf(platform, arch);
  const asset =
    part && Array.isArray(release.assets) ? release.assets.find((a) => typeof a?.name === 'string' && a.name.includes(part)) : null;
  return {
    version: numbers(tag).join('.'),
    page,
    download: ours(asset?.browser_download_url),
    file: asset ? String(asset.name).slice(0, 120) : null,
  };
}

/**
 * @param {{ get: (url: string) => Promise<any>, version: string, platform: string, arch: string, wanted: () => boolean,
 *   emit: (now: object|null) => void, feed?: string, every?: number, timers?: { set: Function, clear: Function } }} deps
 *   `get`: one read of an address, answered as the object it holds; `wanted`: the switch in Settings
 */
function createUpdates({
  get,
  version,
  platform,
  arch,
  wanted,
  emit,
  feed = FEED,
  every = DAY,
  timers = { set: setInterval, clear: clearInterval },
}) {
  let found = null;
  let timer = null;
  const check = async () => {
    if (!wanted()) {
      found = null;
      return null;
    }
    try {
      const now = releaseOf(await get(feed), { version, platform, arch });
      if (JSON.stringify(now) !== JSON.stringify(found)) {
        found = now;
        emit(found);
      }
    } catch {
      // no network, or no release page yet: asked again the next day
    }
    return found;
  };
  return {
    check,
    now: () => (wanted() ? found : null),
    start() {
      if (timer) return;
      timer = timers.set(check, every);
      timer?.unref?.();
      check();
    },
    stop() {
      if (timer) timers.clear(timer);
      timer = null;
    },
  };
}

module.exports = { createUpdates, releaseOf, newer, FEED, REPO };
