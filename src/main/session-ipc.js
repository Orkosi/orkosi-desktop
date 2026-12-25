'use strict';

/**
 * session-ipc.js — what the window may ask about the person's Orkosi session (session.js): sign in on the app's
 * own screen, who is signed in, the workspace acted for, and any route of Orkosi's API by its path. The window is
 * never given a token: it names a route, this file asks it with the session kept in the keychain.
 *
 * Signing in also connects this computer: the app asks for a device code and approves it with the session the
 * person just opened, so "Build on this computer" has its key without a second step.
 */

const { createDeviceAuth } = require('./device-auth');

/**
 * @param {{
 *   handle: (channel: string, fn: (...args: any[]) => any) => void,
 *   session: ReturnType<typeof import('./session').createSession>,
 *   provider: ReturnType<typeof import('./browser-sign-in').createBrowserSignIn>,
 *   store: { get(key: string): any, set(patch: object): any, secret(name: string): string|null, setSecret(name: string, value: string|null): void },
 *   env: () => { id: string, origin: string },
 *   keyName: () => string,
 *   onKey: () => void,
 *   saveAs?: (name: string, data: Uint8Array) => Promise<string|null>,
 *   fetch?: typeof globalThis.fetch,
 * }} deps
 */
function registerSessionIpc({
  stopSharing = () => {},
  handle,
  session,
  provider,
  store,
  env,
  keyName,
  onKey,
  saveAs = async () => null,
  fetch: doFetch = globalThis.fetch,
}) {
  const who = () => ({ signedIn: session.signedIn(), user: session.user(), withoutAccount: store.get('withoutAccount') === true });

  /**
   * This computer's key, made with the session: the device code is asked for and approved in one go. A workspace
   * role that may not make a key (a viewer) is told so in the Build place; the sign-in itself stands.
   */
  let connecting = null;
  function connect() {
    if (store.secret(keyName())) return Promise.resolve(true);
    if (!session.signedIn()) return Promise.reject(new Error('Sign in to Orkosi first.'));
    if (!connecting) {
      const name = keyName();
      const origin = env().origin;
      let asked = 0;
      // (the answer is there at once: the first look is not a five-second wait)
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, asked++ === 0 ? 150 : Math.min(ms, 2000)));
      const device = createDeviceAuth({ origin, fetch: doFetch, wait });
      connecting = (async () => {
        const request = await device.initiate();
        await session.request({ method: 'POST', path: '/ai-connect/cli/approve', body: { code: request.userCode } });
        const apiKey = await device.waitForKey({ ...request, expiresAt: new Date(Date.now() + 30000).toISOString() });
        // (the stage may have been changed while this ran: the key belongs to the stage it was made on)
        store.setSecret(name, apiKey);
        store.set({ [`made:${name}`]: true }); // made by this app: it is this app's to end (a pasted key is not)
        onKey();
        return true;
      })().finally(() => {
        connecting = null;
      });
    }
    return connecting;
  }

  /**
   * This computer's key given up: taken off this computer, and ended at Orkosi when the session may do that (the
   * key is found among the workspace's keys by its first letters, the only part of a key Orkosi shows again).
   * @returns {Promise<{ ended: boolean }>} whether Orkosi was told
   */
  async function disconnect() {
    const name = keyName();
    const key = store.secret(name);
    const made = store.get(`made:${name}`) === true;
    store.setSecret(name, null);
    store.set({ [`made:${name}`]: false });
    onKey();
    // (a key the person pasted is theirs and may be in use elsewhere: it is only taken off this computer)
    if (!key || !made || !session.signedIn()) return { ended: false };
    try {
      const me = session.user() || (await session.me());
      const org = me?.active_tenant_id || me?.tenant_id;
      if (!org) return { ended: false };
      const body = await session.request({ path: `/organizations/${encodeURIComponent(org)}/api-keys`, query: { limit: 200 } });
      const rows = Array.isArray(body?.data) ? body.data : [];
      const mine = rows.find((row) => row?.key_prefix && key.startsWith(String(row.key_prefix)) && String(row.key_prefix).length >= 8);
      if (!mine) return { ended: false };
      await session.request({
        method: 'DELETE',
        path: `/organizations/${encodeURIComponent(org)}/api-keys/${encodeURIComponent(mine.id)}`,
      });
      return { ended: true };
    } catch {
      return { ended: false }; // the key is gone from this computer either way; it stays listed in Integrations › API
    }
  }

  // (a test run that only looks at screens asks for no key: every key made is one more in the workspace's list)
  const noKey = Boolean(process.env.ORKOSI_DESKTOP_USER_DATA && process.env.ORKOSI_DESKTOP_NO_CONNECT);

  /** After any sign-in: who it is, and this computer's key (a failure of the second is not a failed sign-in). */
  async function arrived(result) {
    if (!result?.signedIn) return { ...result, ...who(), signedIn: false };
    store.set({ withoutAccount: false });
    await session.me().catch(() => null);
    const connected = noKey || (await connect().catch((err) => ({ refused: err?.message || 'This computer could not be connected.' })));
    return { ...who(), connected: connected === true, connectRefused: connected === true ? null : connected.refused };
  }

  handle('session:state', async () => {
    if (session.signedIn() && !session.user()) await session.me().catch(() => null);
    return who();
  });
  handle('session:sign-in', async (input) => arrived(await session.signIn(input?.email, input?.password)));
  handle('session:code', async (input) => arrived(await session.signInCode(input?.mfaToken, input?.code)));
  handle('session:second-factor-setup', (input) => session.secondFactorSetup(input?.mfaToken));
  handle('session:second-factor-verify', async (input) => arrived(await session.secondFactorVerify(input?.mfaToken, input?.code)));
  handle('session:register', async (input) => arrived(await session.register(input?.email, input?.password)));
  // a public route read before a sign-in (the price list a new account is told of): no token is sent
  handle('session:public', (input) => session.public(input?.path, input?.query));
  handle('session:forgot-password', (email) => session.forgotPassword(email));
  handle('session:provider', (name) => provider.start(String(name)));
  handle('session:provider-cancel', () => provider.cancel());
  handle('session:without-account', (on) => {
    store.set({ withoutAccount: on !== false });
    return who();
  });
  handle('session:act-for', async (tenantId) => {
    stopSharing();
    await session.actFor(tenantId);
    return who();
  });
  // signing out gives up everything the sign-in gave this computer: the session and the key made with it
  handle('session:sign-out', async () => {
    stopSharing();
    provider.cancel();
    await disconnect();
    await session.signOut();
    return who();
  });
  handle('session:connect', async () => {
    await connect();
    return true;
  });
  // who is signed in, asked again (the person changed their name, or what they may do changed)
  handle('session:me', async () => {
    await session.me();
    return who();
  });
  handle('api:request', (input) => session.request(input));
  // a file behind the session, for the window to show (a picture, a document)
  handle('api:file', (input) => session.file(input));
  // a file sent to Orkosi's storage, at the address the named route answers
  handle('api:send-file', (input) => session.sendFile(input));
  // …or kept on this computer, where the person says
  handle('api:save', async (input) => {
    const got = await session.file(input);
    const name = (typeof input?.name === 'string' && input.name.trim()) || got.name || 'download';
    const where = await saveAs(name, got.data);
    return { saved: Boolean(where), path: where };
  });

  return { arrived, connect, disconnect, who };
}

module.exports = { registerSessionIpc };
