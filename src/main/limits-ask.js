'use strict';

/**
 * limits-ask.js — the one source of plan use that sits behind a switch (limits.js): a tool maker's own usage
 * address, asked with the sign-in the tool already keeps on this computer. The rules, for every maker alike:
 *
 *   - the sign-in is read only at the moment of the call, held in a local variable, given to that one host over
 *     https and to nothing else, never written, never logged, never given to the window;
 *   - the switch is off unless the person turns it on, and the panel says in plain words what it does;
 *   - on a Mac the sign-in sits in the keychain, so the system asks once whether this app may read it: the panel
 *     says so beside the switch before it is turned on;
 *   - no browser's cookies are read, ever. Cursor's token is the one its own command keeps; it is sent the way
 *     Cursor's own site expects it (as a cookie of that site), formed here from that token alone.
 *
 * Anthropic: `api.anthropic.com/api/oauth/usage` with the OAuth token of Claude Code (the keychain item
 * "Claude Code-credentials" on a Mac, `.credentials.json` in Claude's folder elsewhere). Cursor: `cursor.com`'s own
 * usage summary with the token `cursor-agent login` keeps (its `auth.json`, or on a Mac the keychain item
 * "cursor-access-token"). Nothing is read from the Cursor editor's own database. What Orca does was read for
 * reference (stablyai/orca, MIT), not copied.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { claudeHome } = require('./sessions');

const ANTHROPIC_USAGE = 'https://api.anthropic.com/api/oauth/usage';
const CURSOR_ORIGIN = 'https://cursor.com';
const CURSOR_USAGE = '/api/usage-summary';
const TIMEOUT = 10000;

/** Where Cursor Agent keeps its files (the first name is for this app's tests). */
const cursorHome = (env = process.env) =>
  env.ORKOSI_DESKTOP_CURSOR_HOME ||
  process.env.ORKOSI_DESKTOP_CURSOR_HOME ||
  (process.platform === 'win32'
    ? path.join(env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Cursor')
    : path.join(os.homedir(), '.cursor'));

/** One keychain item of a Mac, by its service (and account): the system may ask the person first. */
const keychain = (run, service, account) =>
  new Promise((resolve, reject) => {
    const args = ['find-generic-password', '-s', service, ...(account ? ['-a', account] : []), '-w'];
    run('security', args, { timeout: 60000, maxBuffer: 1024 * 1024 }, (err, stdout) =>
      err ? reject(err) : resolve(String(stdout).trim()),
    );
  });

/** The sign-in Claude Code keeps on this computer, read at the moment of a call and given to nothing but that call. */
async function readClaudeToken({ platform = process.platform, env = process.env, run = execFile } = {}) {
  let text;
  if (platform === 'darwin') {
    text = await keychain(run, 'Claude Code-credentials').catch(() => {
      throw new Error('The keychain did not let Orkosi read the sign-in Claude Code keeps, or there is none.');
    });
  } else {
    text = await fs.promises.readFile(path.join(claudeHome(env), '.credentials.json'), 'utf8').catch(() => {
      throw new Error('Claude Code keeps no sign-in on this computer.');
    });
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('The sign-in Claude Code keeps on this computer could not be read.');
  }
  const token = json?.claudeAiOauth?.accessToken;
  if (typeof token !== 'string' || !token)
    throw new Error('Claude Code has no readable Claude plan sign-in. An API key alone cannot show plan use.');
  return token;
}

/** The claims of a signed token (its middle part), or null when it is not one. */
function claimsOf(token) {
  const parts = String(token || '').split('.');
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const json = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return json && typeof json === 'object' ? json : null;
  } catch {
    return null;
  }
}

/**
 * The sign-in `cursor-agent login` keeps on this computer: its `auth.json` when the token is in it, else on a Mac
 * the keychain item it writes. Read at the moment of a call and given to nothing but that call.
 * @returns {Promise<{ token: string, subject: string }>} the token and the account it names
 */
async function readCursorToken({ platform = process.platform, env = process.env, run = execFile, now = Date.now() } = {}) {
  let raw = null;
  let inStore = false;
  const file = await fs.promises.readFile(path.join(cursorHome(env), 'auth.json'), 'utf8').catch(() => null);
  if (file !== null) {
    try {
      const json = JSON.parse(file.replace(/^\uFEFF/, ''));
      if (typeof json?.accessToken === 'string' && json.accessToken) raw = json.accessToken;
      else if (json?.storedIn === 'os-secret-store') inStore = true;
    } catch {
      throw new Error('The sign-in file Cursor Agent keeps on this computer could not be read.');
    }
  }
  if (!raw && platform === 'darwin') {
    const secret = await keychain(run, 'cursor-access-token', 'cursor-user').catch(() => {
      throw new Error('The keychain did not let Orkosi read the sign-in Cursor Agent keeps, or there is none.');
    });
    // (the item holds the token itself, or a small JSON around it)
    try {
      const json = JSON.parse(secret);
      raw = typeof json?.accessToken === 'string' ? json.accessToken : null;
    } catch {
      raw = secret;
    }
  }
  if (!raw && inStore)
    throw new Error('Cursor Agent keeps its sign-in in the system’s secret store, which this app does not read on this system.');
  if (!raw) throw new Error('Cursor Agent is not signed in on this computer: run “cursor-agent login”.');
  const claims = claimsOf(raw);
  if (typeof claims?.sub !== 'string' || !claims.sub.trim())
    throw new Error('The sign-in Cursor Agent keeps here is not one this app can use.');
  if (typeof claims.exp === 'number' && claims.exp * 1000 <= now)
    throw new Error('The sign-in Cursor Agent keeps here has expired: run “cursor-agent login” again.');
  return { token: raw.trim(), subject: claims.sub.trim() };
}

/** Asks Anthropic's own usage address for the plan use of the account Claude Code is signed in to. */
async function askAnthropic({ token, fetch = globalThis.fetch }) {
  const url = new URL(ANTHROPIC_USAGE);
  if (url.protocol !== 'https:' || url.host !== 'api.anthropic.com') throw new Error('Only Anthropic’s own address is asked.');
  const res = await fetch(url.href, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20', Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (res.status === 401 || res.status === 403)
    throw new Error('Anthropic did not accept the sign-in Claude Code keeps here. Sign in to Claude Code again.');
  if (res.status === 429) throw new Error('Anthropic asked to wait before answering again.');
  if (!res.ok) throw new Error(`Anthropic answered ${res.status}.`);
  return res.json();
}

/**
 * Asks Cursor's own site for the plan use of the account Cursor Agent is signed in to. The token is sent as the
 * cookie that site reads, formed from the token alone (no browser is read). `origin`: only for this app's tests,
 * a stand-in of the site; without it the one host is cursor.com over https.
 */
async function askCursor({ token, subject, fetch = globalThis.fetch, origin = null }) {
  const url = new URL(CURSOR_USAGE, origin || CURSOR_ORIGIN);
  if (!origin && (url.protocol !== 'https:' || url.host !== 'cursor.com')) throw new Error('Only Cursor’s own address is asked.');
  const res = await fetch(url.href, {
    method: 'GET',
    redirect: 'manual',
    headers: {
      Cookie: `WorkosCursorSessionToken=${encodeURIComponent(subject)}%3A%3A${token}`,
      Accept: 'application/json',
      Origin: CURSOR_ORIGIN,
      Referer: `${CURSOR_ORIGIN}/dashboard`,
    },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400))
    throw new Error('Cursor did not accept the sign-in Cursor Agent keeps here. Run “cursor-agent login” again.');
  if (res.status === 429) throw new Error('Cursor asked to wait before answering again.');
  if (!res.ok) throw new Error(`Cursor answered ${res.status}.`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Cursor’s answer was not one this app can read.');
  }
}

module.exports = {
  readClaudeToken,
  readCursorToken,
  askAnthropic,
  askCursor,
  claimsOf,
  cursorHome,
  ANTHROPIC_USAGE,
  CURSOR_ORIGIN,
  CURSOR_USAGE,
};
