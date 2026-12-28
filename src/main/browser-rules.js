'use strict';

/**
 * browser-rules.js — the rules of the browser pane (browser-pane.js draws nothing and decides nothing itself): what a
 * typed address means, which navigations load in the pane, which go to the person's own browser and which are
 * refused, how a failed load is said in words, the zoom steps, and the words of a page's problems for the chat.
 *
 * The pane is for the person's own work: a server of the folder in front, the documentation they open. It is not a
 * way to show Orkosi inside the app: Orkosi's own pages are screens of the app, drawn from Orkosi's API (AGENTS.md),
 * so an address of Orkosi is refused here with that reason, never loaded.
 */

/** Why an address of Orkosi is not loaded in the pane. */
const ORKOSI_RULE =
  "Orkosi's own pages are screens of this app, drawn from Orkosi's API, never web pages inside it. Open them from the Orkosi tab.";
const ONLY_WEB = 'Only web addresses (http or https) open here.';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0', '::1']);

/** Whether an address is of this computer. */
function isLocal(url) {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && (LOCAL_HOSTS.has(u.hostname) || u.hostname.endsWith('.localhost'));
  } catch {
    return false;
  }
}

/**
 * Whether an address is Orkosi's: orkosi.com and anything under it, or one of the stages the app knows (the dev
 * stage, a custom origin). @param {string} url @param {string[]} [origins] the origins of the stages the app knows
 */
function isOrkosi(url, origins = []) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase();
  if (host === 'orkosi.com' || host.endsWith('.orkosi.com')) return true;
  return origins.some((origin) => {
    try {
      return new URL(origin).origin === u.origin;
    } catch {
      return false;
    }
  });
}

/**
 * What the person typed in the address line, as an address: a port alone is this computer ("5173" → localhost),
 * "localhost:3000/admin" needs no scheme, a name with a dot is a site (https), a whole address stays as it is.
 * @returns {{ url: string }|{ refused: string }}
 */
function addressOf(typed, origins = []) {
  const text = String(typed || '').trim();
  if (!text) return { refused: 'Type an address, or the port of a server of this folder.' };
  let candidate = text;
  if (/^\d{1,5}$/.test(text)) {
    const port = Number(text);
    if (port < 1 || port > 65535) return { refused: 'A port is a number from 1 to 65535.' };
    candidate = `http://localhost:${port}/`;
  } else if (/^:\d{1,5}(\/.*)?$/.test(text)) candidate = `http://localhost${text}`;
  else if (/^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d{1,5})?(\/.*)?$/i.test(text)) candidate = `http://${text}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    if (!/^[^\s/?#]+\.[^\s/?#]+/.test(text)) return { refused: 'That is not an address this pane can open.' };
    candidate = `https://${text}`;
  }
  let u;
  try {
    u = new URL(candidate);
  } catch {
    return { refused: 'That is not an address this pane can open.' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { refused: ONLY_WEB };
  if (u.hostname === '0.0.0.0') u.hostname = 'localhost';
  if (isOrkosi(u.href, origins)) return { refused: ORKOSI_RULE };
  return { url: u.href };
}

/**
 * Where a navigation goes. `from` is the address the person asked the pane for (null before the first); `to` is
 * where the page wants to go now. A page of this computer, or a page of the site the person asked for, loads in
 * the pane; a link that leaves that site opens in the person's own browser (their extensions, their sign-ins, and
 * the pane stays a pane of their work); anything that is not a web address, and anything of Orkosi, is refused.
 * @returns {{ action: 'load'|'outside'|'refuse', words?: string }}
 */
function decide(from, to, origins = []) {
  let next;
  try {
    next = new URL(to);
  } catch {
    return { action: 'refuse', words: ONLY_WEB };
  }
  if (next.protocol === 'about:' && next.href === 'about:blank') return { action: 'load' };
  if (next.protocol !== 'http:' && next.protocol !== 'https:') return { action: 'refuse', words: ONLY_WEB };
  if (isOrkosi(next.href, origins)) return { action: 'refuse', words: ORKOSI_RULE };
  if (isLocal(next.href)) return { action: 'load' };
  let asked;
  try {
    asked = from ? new URL(from) : null;
  } catch {
    asked = null;
  }
  if (!asked || asked.origin === next.origin) return { action: 'load' };
  return { action: 'outside', words: `${next.hostname} opened in your browser: this pane shows your own work and the site you asked for.` };
}

/** A failed load, in words a person understands (Chromium's error code and name are not shown). */
function failWords(code, url) {
  let where = String(url || '');
  try {
    const u = new URL(url);
    where = u.port ? `${u.hostname}:${u.port}` : u.hostname;
  } catch {
    /* keep the address as it is */
  }
  switch (Number(code)) {
    case -102: // CONNECTION_REFUSED
    case -104: // CONNECTION_FAILED
      return `Nothing answers at ${where}. Is the server running?`;
    case -105: // NAME_NOT_RESOLVED
      return `${where} was not found. Check the address.`;
    case -106: // INTERNET_DISCONNECTED
      return 'This computer is not connected to the internet.';
    case -7: // TIMED_OUT
    case -118: // CONNECTION_TIMED_OUT
      return `${where} took too long to answer.`;
    case -100: // CONNECTION_CLOSED
    case -101: // CONNECTION_RESET
      return `${where} closed the connection before the page arrived.`;
    case -200: // CERT_COMMON_NAME_INVALID
    case -201:
    case -202:
    case -203:
    case -204:
    case -205:
    case -206:
    case -207:
    case -208:
    case -209:
    case -210:
    case -211:
    case -212:
    case -213:
      return `The certificate of ${where} could not be trusted, so the page was not loaded.`;
    case -501: // INSECURE_RESPONSE
      return `The answer of ${where} was not safe to show.`;
    case -27: // BLOCKED_BY_RESPONSE
    case -20: // BLOCKED_BY_CLIENT
      return `${where} does not allow this page to be shown here.`;
    default:
      return `The page at ${where} could not be loaded.`;
  }
}

/** An address as the address line shows it: no scheme for http, no trailing slash on a bare origin. */
function shownAddress(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return String(url || '');
    const rest = `${u.pathname}${u.search}${u.hash}`;
    const tail = rest === '/' ? '' : rest;
    return `${u.protocol === 'https:' ? 'https://' : ''}${u.host}${tail}`;
  } catch {
    return String(url || '');
  }
}

/** The storage of the pages of a folder is kept apart from the app's own sign-in and from every other folder. */
const partitionOf = (workspaceId, kind = 'page') => {
  const id = String(workspaceId);
  const key = /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : 'folder.' + require('node:crypto').createHash('sha256').update(id).digest('hex');
  return 'persist:' + kind + '-' + key;
};

const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
/** The next zoom factor up (dir 1) or down (dir -1) from `now`, or 1 (dir 0). */
function nextZoom(now, dir) {
  if (!dir) return 1;
  const z = Number(now) || 1;
  if (dir > 0) return ZOOMS.find((s) => s > z + 0.005) ?? ZOOMS[ZOOMS.length - 1];
  return [...ZOOMS].reverse().find((s) => s < z - 0.005) ?? ZOOMS[0];
}

const MOST_PROBLEMS = 100;
const short = (s, n) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/**
 * One problem of a page, kept small. `kind`: 'console' (an error the page wrote), 'request' (a request that failed
 * or was answered with an error), 'load' (the page itself could not be loaded).
 * @returns {{ kind: string, words: string, where: string|null, at: number }|null}
 */
function problemOf(kind, data, at = Date.now()) {
  if (kind === 'console') {
    const words = short(data?.message, 400);
    if (!words) return null;
    const where = data?.sourceId ? short(`${data.sourceId}${data.line ? `:${data.line}` : ''}`, 200) : null;
    return { kind, words, where, at };
  }
  if (kind === 'request') {
    const method = short(data?.method || 'GET', 10).toUpperCase();
    const target = short(data?.url, 300);
    if (!target) return null;
    const words = data?.status
      ? `${method} ${target} was answered ${data.status}${data.statusText ? ` ${short(data.statusText, 60)}` : ''}`
      : `${method} ${target} failed${data?.error ? ` (${short(String(data.error).replace(/^net::/, ''), 60)})` : ''}`;
    return { kind, words, where: null, at };
  }
  if (kind === 'load') {
    const words = short(data?.words, 300);
    return words ? { kind, words, where: short(data?.url, 300) || null, at } : null;
  }
  return null;
}

/** The same problem said again is one line counted twice, never a second line. */
function addProblem(list, problem) {
  if (!problem) return list;
  const same = list.find((p) => p.kind === problem.kind && p.words === problem.words && p.where === problem.where);
  if (same) {
    same.times = (same.times || 1) + 1;
    same.at = problem.at;
    return list;
  }
  const next = [...list, { ...problem, times: 1 }];
  return next.length > MOST_PROBLEMS ? next.slice(next.length - MOST_PROBLEMS) : next;
}

/** The problems of a page as the message the coding tool is given. */
function problemsMessage(url, problems) {
  const lines = (problems || []).map((p) => {
    const kind = p.kind === 'console' ? 'In the console' : p.kind === 'request' ? 'A request' : 'The page';
    const times = p.times > 1 ? ` (${p.times} times)` : '';
    const where = p.where && p.kind === 'console' ? ` — ${p.where}` : '';
    return `- ${kind}: ${p.words}${where}${times}`;
  });
  if (!lines.length) return `The page ${url} shows no problem right now.`;
  return [`Problems of the page ${url} (${lines.length} ${lines.length === 1 ? 'kind' : 'kinds'}):`, ...lines].join('\n');
}

module.exports = {
  ORKOSI_RULE,
  ONLY_WEB,
  ZOOMS,
  isLocal,
  isOrkosi,
  addressOf,
  decide,
  failWords,
  shownAddress,
  partitionOf,
  nextZoom,
  problemOf,
  addProblem,
  problemsMessage,
};
