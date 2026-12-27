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
 *   exchange: (code: string, verifier: string, active: () => boolean) => Promise<any>,
 *   now?: () => number,
 * }} deps
 */
function createBrowserSignIn({
  origin,
  openExternal,
  exchange,
  now = Date.now,
  read = () => null,
  save = () => {},
  lifetime = GOOD_FOR_MS,
  expired = () => {},
}) {
  let pending = null;
  let timer;
  let turn = 0;
  function clear() {
    clearTimeout(timer);
    if (!pending) return;
    pending = null;
    save(null);
  }
  function watch(attempt) {
    pending = attempt;
    timer = setTimeout(
      () => {
        if (pending !== attempt) return;
        try {
          clear();
        } catch {
          /* Expired attempts are refused on restart too. */
        }
        expired(wordsOf('oauth_expired'));
      },
      Math.max(0, lifetime - (now() - attempt.startedAt)),
    );
    timer.unref();
  }
  const saved = read();
  if (
    saved &&
    saved.origin === origin() &&
    PROVIDERS.has(saved.provider) &&
    /^[a-zA-Z0-9_-]{43}$/.test(saved.verifier) &&
    now() >= saved.startedAt &&
    now() - saved.startedAt < lifetime
  )
    watch(saved);
  else if (saved) {
    try {
      save(null);
    } catch {
      /* A stale record cannot be used. */
    }
  }

  return {
    async start(provider) {
      if (!PROVIDERS.has(provider)) throw new Error('That sign-in is not one Orkosi has.');
      turn++;
      clear();
      const attempt = newAttempt();
      const current = { provider, verifier: attempt.verifier, startedAt: now(), origin: origin() };
      const u = new URL('/api/auth/oauth/initiate', current.origin);
      u.searchParams.set('provider', provider);
      u.searchParams.set('app', attempt.challenge);
      save(current);
      watch(current);
      try {
        await openExternal(u.toString());
      } catch (error) {
        if (pending === current) {
          clear();
          throw error;
        }
      }
      return { started: true };
    },
    waiting: () => Boolean(pending && now() - pending.startedAt <= lifetime),
    provider: () => pending?.provider || null,
    cancel() {
      turn++;
      clear();
    },
    async finish(callback) {
      const attempt = pending;
      const mine = turn;
      if (!attempt) return { ok: false, message: 'No sign-in was waiting for that answer. Start it again from the app.' };
      try {
        clear();
        if (callback.error) return { ok: false, message: wordsOf(callback.error) };
        if (now() - attempt.startedAt > lifetime || attempt.origin !== origin()) return { ok: false, message: wordsOf('oauth_expired') };
        const active = () => mine === turn && attempt.origin === origin();
        const value = await exchange(String(callback.code), attempt.verifier, active);
        return active() ? { ok: true, value } : { stale: true };
      } catch (err) {
        return mine !== turn ? { stale: true } : { ok: false, message: err?.message || wordsOf('oauth_failed') };
      }
    },
  };
}

module.exports = { createBrowserSignIn, newAttempt, readCallback, wordsOf };
