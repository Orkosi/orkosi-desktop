'use strict';

/**
 * browser-sign-in.js — "Continue with Google / GitHub" in a desktop app. A provider refuses to sign people in
 * inside an app's own window, so the attempt runs in the person's own browser and comes back through the app's
 * address `orkosi://auth/callback`: the flow Orkosi's phone app uses (routes/auth/_oauth-app.js on the server).
 *
 *   1. the app keeps a secret (the verifier) and opens `<origin>/api/auth/oauth/initiate?provider=…&app=<challenge>`
 *   2. the browser returns to `orkosi://auth/callback?code=…` (or `?error=…`)
 *   3. the app posts { code, verifier } to `/api/auth/oauth/app-session` and keeps the session it is answered
 *      (session.js). This app never sees the password of the provider.
 */

const crypto = require('node:crypto');

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const PROVIDERS = new Set(['google', 'github']);
const GOOD_FOR_MS = 10 * 60 * 1000;

/** A verifier and its S256 challenge (RFC 7636). */
function newAttempt() {
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

/** What an `orkosi://auth/callback?…` address carries, or null when it is another address. */
function readCallback(url, scheme) {
  try {
    const u = new URL(url);
    if (u.protocol !== `${scheme}:` || u.hostname !== 'auth' || u.pathname.replace(/\/$/, '') !== '/callback') return null;
    const code = u.searchParams.get('code');
    const error = u.searchParams.get('error');
    if (code && /^[0-9a-f]{64}$/.test(code)) return { code };
    return { error: error && /^[a-z_]{1,64}$/.test(error) ? error : 'oauth_failed' };
  } catch {
    return null;
  }
}

/** What the server's short word for a failed attempt means, in words for the sign-in screen. */
function wordsOf(error) {
  if (error === 'access_denied') return 'The sign-in was cancelled in the browser.';
  if (error === 'oauth_expired') return 'That sign-in took too long. Start it again.';
  if (error === 'no_account') return 'No Orkosi account uses that sign-in yet.';
  return 'The sign-in in the browser did not complete. Try again.';
}

/**
 * @param {{
 *   origin: () => string,
 *   openExternal: (url: string) => any,
 *   exchange: (code: string, verifier: string) => Promise<any>,
 *   now?: () => number,
 * }} deps
 */
function createBrowserSignIn({ origin, openExternal, exchange, now = Date.now }) {
  /** @type {{ verifier: string, startedAt: number, origin: string } | null} */
  let pending = null;

  return {
    /** Opens the provider's sign-in in the person's browser. One attempt at a time: a new one replaces the old. */
    async start(provider) {
      if (!PROVIDERS.has(provider)) throw new Error('That sign-in is not one Orkosi has.');
      const attempt = newAttempt();
      const current = { verifier: attempt.verifier, startedAt: now(), origin: origin() };
      pending = current;
      const u = new URL('/api/auth/oauth/initiate', origin());
      u.searchParams.set('provider', provider);
      u.searchParams.set('app', attempt.challenge);
      try {
        await openExternal(u.toString());
      } catch (error) {
        if (pending === current) pending = null;
        throw error;
      }
      return { started: true };
    },
    waiting: () => Boolean(pending && now() - pending.startedAt <= GOOD_FOR_MS),
    cancel() {
      pending = null;
    },
    /**
     * The browser came back. An address nobody is waiting for (no attempt was started here, or it was started for
     * another stage) signs nobody in.
     * @param {{ code?: string, error?: string }} callback
     * @returns {Promise<{ ok: boolean, message?: string, value?: any }>}
     */
    async finish(callback) {
      const attempt = pending;
      pending = null;
      if (!attempt) return { ok: false, message: 'No sign-in was waiting for that answer. Start it again from the app.' };
      if (callback.error) return { ok: false, message: wordsOf(callback.error) };
      if (now() - attempt.startedAt > GOOD_FOR_MS || attempt.origin !== origin()) return { ok: false, message: wordsOf('oauth_expired') };
      try {
        return { ok: true, value: await exchange(String(callback.code), attempt.verifier) };
      } catch (err) {
        return { ok: false, message: err?.message || wordsOf('oauth_failed') };
      }
    },
  };
}

module.exports = { createBrowserSignIn, newAttempt, readCallback, wordsOf };
