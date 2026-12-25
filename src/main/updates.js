'use strict';

/**
 * updates.js — whether a newer Orkosi for desktop is out. The app asks the public release page of its own repository
 * once a day (nothing about the person or this computer is sent: it is one plain read), and when a newer version is
 * there it says so, with its notes and the file for this computer. The app does not replace itself: its installers
 * carry no publisher certificate yet, and a system only lets a signed app do that. The person downloads the file and
 * opens it, or runs the one-line install of their system; the conversations and the folders are there when the new
 * version opens. When it was last looked, whether that look worked, and which version's notice the person put away
 * are kept in the settings, so Settings can say them after a restart.
 */
const REPO = 'https://github.com/Orkosi/orkosi-desktop';
const FEED = 'https://api.github.com/repos/Orkosi/orkosi-desktop/releases/latest';
const DAY = 24 * 60 * 60 * 1000;
const MOST_NOTES = 4000;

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

/** The one line that installs the newest version on this system (scripts/install.sh, scripts/install.ps1). */
function installLineOf(platform) {
  if (platform === 'win32') return `irm ${REPO}/releases/latest/download/install.ps1 | iex`;
  return `curl -fsSL ${REPO}/releases/latest/download/install.sh | sh`;
}

/** A release's notes as plain lines: the marks of headings, lists and links taken off, cut to a length a card holds. */
function notesOf(body) {
  if (typeof body !== 'string') return '';
  return body
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[ \t]*[-*+][ \t]+/gm, '• ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]+/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MOST_NOTES);
}

/**
 * What a release says, for this computer. @param {any} release the answer of the release page
 * @returns {{ version: string, page: string, download: string|null, file: string|null, notes: string }|null}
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
    notes: notesOf(release.body),
  };
}

/** What a failed look is said as: plain words, never a code. */
const COULD_NOT = 'Could not look: this computer seems to be offline, or the release page did not answer.';

/**
 * @param {{ get: (url: string) => Promise<any>, version: string, platform: string, arch: string, wanted: () => boolean,
 *   emit: (now: object|null) => void, feed?: string, every?: number, timers?: { set: Function, clear: Function },
 *   remember?: { get: () => any, set: (kept: object) => void }, now?: () => number }} deps
 *   `get`: one read of an address, answered as the object it holds; `wanted`: the switch in Settings;
 *   `remember`: where the last look and the dismissed version are kept between runs (the settings)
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
  remember = null,
  now = Date.now,
}) {
  let found = null;
  let timer = null;
  let checking = null;
  let last = { at: null, ok: null }; // the last look: when, and whether the page answered
  const kept = () => {
    const k = remember?.get();
    return k && typeof k === 'object' ? k : {};
  };
  if (kept().lookedAt) last = { at: kept().lookedAt, ok: kept().lookedOk !== false };
  const keep = (patch) => remember?.set({ ...kept(), ...patch });

  const look = async () => {
    try {
      const release = await get(feed);
      last = { at: now(), ok: true };
      keep({ lookedAt: last.at, lookedOk: true });
      const next = releaseOf(release, { version, platform, arch });
      if (JSON.stringify(next) !== JSON.stringify(found)) {
        found = next;
        emit(found);
      }
    } catch {
      // no network, or no release page yet: said in Settings, asked again the next day
      last = { at: now(), ok: false };
      keep({ lookedAt: last.at, lookedOk: false });
    }
    return found;
  };
  /** One look, now; two asked at once are one read. `byHand`: the person pressed "Look now", switch or no switch. */
  const check = (byHand = false) => {
    if (!wanted() && !byHand) {
      found = null;
      return Promise.resolve(null);
    }
    if (!checking) checking = look().finally(() => (checking = null));
    return checking;
  };
  return {
    check,
    now: () => (wanted() ? found : null),
    /** What Settings shows: the version in use, the last look, what was found, the notice put away. */
    state: () => ({
      version,
      auto: wanted(),
      found,
      lookedAt: last.at,
      lookedOk: last.ok,
      problem: last.at && last.ok === false ? COULD_NOT : null,
      checking: Boolean(checking),
      dismissed: typeof kept().dismissed === 'string' ? kept().dismissed : null,
      install: installLineOf(platform),
      page: `${REPO}/releases/latest`,
    }),
    /** The notice of this version is put away: not shown again for it. */
    dismiss(v) {
      if (typeof v === 'string' && numbers(v)) keep({ dismissed: numbers(v).join('.') });
    },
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

module.exports = { createUpdates, releaseOf, newer, notesOf, installLineOf, FEED, REPO, COULD_NOT };
