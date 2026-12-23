'use strict';

/**
 * device-auth.js — how this computer gets its workspace key: Orkosi's device sign-in (the same one the Orkosi
 * command line uses). The app asks for a code, the session the person signed in with on this app approves it
 * (session-ipc.js), and the key arrives here once.
 *
 *   POST /api/auth/cli/initiate { deviceName }   → { deviceCode, userCode, browserUrl, expiresAt, interval }
 *   GET  /api/auth/cli/poll  (Bearer deviceCode) → { status } … then once { status: 'authorized', apiKey }
 */

const os = require('node:os');
const { execFileSync } = require('node:child_process');

/** The name the person gave this computer, where the system has one ("MacBook Pro"); a network name is a poor second. */
function computerName() {
  if (process.platform === 'darwin') {
    try {
      const name = execFileSync('/usr/sbin/scutil', ['--get', 'ComputerName'], { encoding: 'utf8', timeout: 2000 }).trim();
      if (name) return name;
    } catch {
      /* no such name: the network one below */
    }
  }
  return os.hostname();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** "Orkosi Desktop on Ana's MacBook": what the approval page shows the person. */
function deviceName(hostname = computerName()) {
  const plain = String(hostname || '')
    .replace(/\.(local|lan|home)$/i, '')
    .replace(/[^\p{L}\p{N} ._'’-]/gu, '')
    .trim();
  // a network that names nothing hands out words like these: better no name than "on NULL"
  const host = /^(null|none|unknown|localhost|\(none\))$/i.test(plain) ? '' : plain;
  return `Orkosi Desktop${host ? ` on ${host}` : ''}`.slice(0, 80);
}

/**
 * @param {{ origin: string, fetch?: typeof fetch, wait?: (ms: number) => Promise<void> }} opts
 */
function createDeviceAuth({ origin, fetch: fetchImpl = fetch, wait = sleep }) {
  async function initiate(name = deviceName()) {
    const res = await fetchImpl(`${origin}/api/auth/cli/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ deviceName: name }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.deviceCode) {
      const words = body?.error?.message || (typeof body?.error === 'string' ? body.error : null);
      throw new Error(words || `Orkosi refused to start the sign-in (${res.status}).`);
    }
    return body;
  }

  /**
   * Asks until the person approved, the request expired or `signal` aborts.
   * @param {{ deviceCode: string, interval?: number, expiresAt?: string }} request
   * @param {{ signal?: AbortSignal }} [opts]
   * @returns {Promise<string>} the workspace key
   */
  async function waitForKey(request, { signal } = {}) {
    let every = Math.max(1, Number(request.interval) || 5) * 1000;
    const until = request.expiresAt ? Date.parse(request.expiresAt) : Date.now() + 15 * 60 * 1000;
    while (Date.now() < until) {
      await wait(every);
      if (signal?.aborted) throw Object.assign(new Error('The sign-in was cancelled.'), { code: 'CANCELLED' });
      let res;
      try {
        res = await fetchImpl(`${origin}/api/auth/cli/poll`, {
          headers: { Authorization: `Bearer ${request.deviceCode}`, Accept: 'application/json' },
        });
      } catch {
        continue; // offline for a moment: the request is still good, ask again
      }
      if (res.status === 429) {
        every = Math.max(every, (Number(res.headers.get('retry-after')) || 5) * 1000);
        continue;
      }
      if (res.status === 410) break;
      const body = await res.json().catch(() => null);
      if (res.ok && body?.apiKey) return String(body.apiKey);
      if (res.ok && body?.status === 'denied') {
        throw Object.assign(new Error('The sign-in was refused on the approval page.'), { code: 'DENIED' });
      }
    }
    throw Object.assign(new Error('The sign-in request expired. Start it again.'), { code: 'EXPIRED' });
  }

  return { initiate, waitForKey };
}

module.exports = { createDeviceAuth, deviceName };
