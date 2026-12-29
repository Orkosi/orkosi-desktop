'use strict';

/**
 * session.js — the person's own Orkosi session in the app: signed in on a screen of the app (e-mail and password,
 * a second-factor code, or Google / GitHub through the person's own browser), kept in the system keychain, and
 * used for every screen of the app. No page of the website is shown anywhere: the screens are the app's own and
 * read the same routes Orkosi's phone app reads (`/api/*`, the session named in `Authorization: Bearer`).
 *
 *   - a 401 that is not the answer to a credential the person just typed swaps the access token for a new one
 *     with the refresh token (one swap at a time is shared) and the request is made once more;
 *   - `X-View-Mode: user` on every request: the app is the customer workspace, as the phone app is, so an admin
 *     account acts as the owner of its own workspace and sees that workspace only;
 *   - a refusal carries the server's own words (`{ error: { code, message } }` or the older `{ error: "…" }`).
 *
 * The window never holds a token: it asks this file for a route by its path.
 */

/** A 401 of these is "that credential was wrong", never "the session is gone" (the phone app's own list). */
const CREDENTIAL_CHECK = /^\/auth\/(login|refresh|register|signup|change-password|2fa\/(setup|verify)|login\/mfa)(\?|$)/;
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const TIMEOUT_MS = 30000;
const MOST_BODY = 12 * 1024 * 1024; // of an answer the window is given whole
// The headers a screen may add to a request: the person's yes to a price shown to them, and nothing else.
const MAY_SEND = new Map([['x-orkosi-price-ack', 'X-Orkosi-Price-Ack']]);
/** @param {unknown} headers @returns {Record<string, string>} */
function headersOf(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const [name, value] of Object.entries(headers)) {
    const known = MAY_SEND.get(String(name).toLowerCase());
    if (known && (typeof value === 'string' || typeof value === 'number') && /^[\x20-\x7e]{1,200}$/.test(String(value)))
      out[known] = String(value);
  }
  return out;
}
// What a file's answer says beside the file: where the next part of an export is.
const MAY_READ = ['x-export-next', 'x-export-part', 'x-export-parts', 'x-total-count'];
const saidOf = (res) =>
  Object.fromEntries(MAY_READ.map((name) => [name, res.headers?.get?.(name) ?? null]).filter(([, value]) => value !== null));
// A route that answers a new session for the one in use (the password was changed): kept here, never given to the window.
const NEW_SESSION = /^\/auth\/change-password$/;
const SLOW_TIMEOUT_MS = 3 * 60 * 1000; // a route that writes or draws before it answers (said by the screen: `slow`)
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000; // a file on its way up, or down, may take a while
const MOST_UPLOAD = 200 * 1024 * 1024;
const MOST_FILE = 100 * 1024 * 1024; // of a file read for the window (a picture, an export, an invoice)

class SessionError extends Error {
  /** @param {string} message @param {number} status @param {string|null} [code] @param {unknown} [details] */
  constructor(message, status, code = null, details = null) {
    super(message);
    this.name = 'SessionError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * A path of the API as the window may name it: `/products`, `/tasks/12/report`. Never an address, never a way
 * out of `/api` (`..`, `//`, a backslash, a control character), and its query is given apart.
 * @param {unknown} path
 */
function pathOf(path) {
  const p = String(path ?? '');
  if (!/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]{0,600}$/.test(p)) throw new SessionError('That is not a route of Orkosi.', 0, 'BAD_PATH');
  let plain;
  try {
    plain = decodeURIComponent(p);
  } catch {
    throw new SessionError('That is not a route of Orkosi.', 0, 'BAD_PATH');
  }
  // (a dot segment is refused however it is written, and so is a second slash: neither is in any route)
  const control = [...plain].some((c) => c.charCodeAt(0) < 32 || c === '\\');
  if (/(^|\/)\.\.?(\/|$)/.test(plain) || plain.includes('//') || control)
    throw new SessionError('That is not a route of Orkosi.', 0, 'BAD_PATH');
  return p;
}

/**
 * The files a request carries, as the window named them: the field of the form, the file's name, its kind and its
 * bytes. The name is a name only (no folder), the kind a plain media type.
 * @param {unknown} files
 * @returns {null | { field: string, name: string, type: string, data: Uint8Array }[]}
 */
function filesOf(files) {
  if (!Array.isArray(files) || !files.length) return null;
  if (files.length > 20) throw new SessionError('That is too many files at once.', 0, 'TOO_MANY');
  let total = 0;
  return files.map((f) => {
    const raw = f?.data;
    const data = raw instanceof Uint8Array ? raw : raw instanceof ArrayBuffer ? new Uint8Array(raw) : null;
    const field = String(f?.field || 'file');
    if (!data || !/^[\w.[\]-]{1,80}$/.test(field)) throw new SessionError('That file could not be read.', 0, 'BAD_FILE');
    total += data.byteLength;
    if (total > MOST_UPLOAD) throw new SessionError('That is too large to send from here (200 MB at most).', 0, 'TOO_LARGE');
    const name =
      [...String(f?.name || 'file')]
        .filter((c) => c.charCodeAt(0) >= 32 && !'/\\:'.includes(c))
        .join('')
        .slice(0, 200) || 'file';
    const type = /^[\w.+-]{1,80}\/[\w.+-]{1,80}$/.test(String(f?.type || '')) ? String(f.type) : 'application/octet-stream';
    return { field, name, type, data };
  });
}

/** The name a server gives a file it sends (`Content-Disposition`), as a plain name. */
function nameOf(disposition) {
  const d = String(disposition || '');
  const wide = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(d);
  const said = () => {
    try {
      return wide ? decodeURIComponent(wide[1]) : (/filename\s*=\s*"?([^";]+)"?/.exec(d)?.[1] ?? '');
    } catch {
      return '';
    }
  };
  return (
    [...said()]
      .filter((c) => c.charCodeAt(0) >= 32 && !'/\\:'.includes(c))
      .join('')
      .trim()
      .slice(0, 200) || null
  );
}

/** `{ a: 1, b: ['x', 'y'], c: null }` → `?a=1&b=x&b=y` (what is null or empty is left out). */
function queryOf(query) {
  if (!query || typeof query !== 'object') return '';
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!/^[\w.[\]-]{1,80}$/.test(name)) continue;
    for (const one of Array.isArray(value) ? value : [value]) {
      if (one === null || one === undefined || one === '') continue;
      if (['string', 'number', 'boolean'].includes(typeof one)) q.append(name, String(one).slice(0, 2000));
    }
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** The words of a refusal, in either shape the server has. */
function refusalOf(status, body) {
  if (body && typeof body === 'object') {
    const e = body.error;
    if (e && typeof e === 'object')
      return new SessionError(String(e.message || 'The request was refused.'), status, e.code ? String(e.code) : null, e.details ?? null);
    // (an older route says its refusal in one line and puts what else it knows beside it: that is its detail)
    const rest = Object.fromEntries(Object.entries(body).filter(([name]) => !['error', 'message', 'code', 'success'].includes(name)));
    const beside = Object.keys(rest).length ? rest : null;
    if (typeof e === 'string') return new SessionError(e, status, body.code ? String(body.code) : null, beside);
    if (typeof body.message === 'string') return new SessionError(body.message, status, body.code ? String(body.code) : null, beside);
  }
  if (status === 401) return new SessionError('You are signed out. Sign in again.', 401, 'SIGNED_OUT');
  if (status === 403) return new SessionError('Your role in this workspace does not allow that.', 403, 'FORBIDDEN');
  if (status === 404) return new SessionError('Orkosi has nothing at that place.', 404, 'NOT_FOUND');
  if (status === 429) return new SessionError('Too many requests for now. Wait a moment and try again.', 429, 'RATE_LIMITED');
  return new SessionError(status >= 500 ? 'Orkosi could not answer. Try again in a moment.' : 'The request was refused.', status);
}

/** A session answer in either wrapping (`{ token, … }` of a password, `{ data: { token, … } }` of a provider). */
function sessionOf(body) {
  const b = body && typeof body === 'object' && body.data && typeof body.data === 'object' && !body.token ? body.data : body;
  return b && typeof b === 'object' ? b : {};
}

// A token's unverified claims only fence retries. The API authenticates every request, including the
// profile read that must confirm a workspace selected from another device before the desktop adopts it.
const normalized = (value) => String(value ?? '').toLowerCase();
function scopeOf(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (!claims?.userId) return null;
    return { id: normalized(claims.userId), workspace: normalized(claims.tenantId ?? claims.tenant_id) };
  } catch {
    return null;
  }
}
function profileOf(body) {
  const found = body && typeof body === 'object' ? body.user || body.data?.user || body.data || body : null;
  return found && typeof found === 'object' ? found : null;
}
const userId = (profile) => normalized(profile?.id ?? profile?.userId);
const workspaceOf = (profile) => normalized(profile?.active_tenant_id ?? profile?.tenant_id ?? profile?.tenantId);
const changed = () => new SessionError('The active workspace changed. Try again.', 0, 'WORKSPACE_CHANGED');

/**
 * @param {{
 *   origin: () => string,
 *   read: () => { token?: string|null, refresh_token?: string|null }|null,
 *   write: (tokens: { token: string, refresh_token: string|null }|null) => void,
 *   fetch?: typeof globalThis.fetch,
 *   onChange?: (signedIn: boolean) => void,
 *   onWorkspaceChange?: (ready: boolean) => void,
 *   userAgent?: string,
 * }} deps
 */
function createSession({
  origin,
  read,
  write,
  fetch: doFetch = globalThis.fetch,
  onChange = () => {},
  onWorkspaceChange = () => {},
  userAgent = 'orkosi-desktop',
  readOnly = false,
}) {
  let tokens = null; // { token, refresh_token }
  let loaded = false;
  let refreshing = null;
  let user = null;
  let identity = 0; // changes of account, workspace or origin invalidate older responses

  const load = () => {
    if (loaded) return;
    loaded = true;
    const kept = read();
    tokens = kept && typeof kept.token === 'string' && kept.token ? { token: kept.token, refresh_token: kept.refresh_token || null } : null;
  };
  const keep = (next) => {
    const was = Boolean(tokens);
    write(next);
    tokens = next;
    loaded = true;
    if (!next) {
      user = null;
      identity++;
    }
    if (was !== Boolean(next)) onChange(Boolean(next));
  };

  /**
   * One request, as it is: no swap of the token, no second try. With `files` the body goes as a form (the fields of
   * `body` beside the files); with `raw` one file is the body itself; with `bytes` the answer is given as it came,
   * not read as JSON.
   */
  async function send(
    method,
    path,
    { query, body, files = null, raw = null, bytes = false, slow = false, auth = true, token = null, more = null } = {},
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), files || raw || bytes ? UPLOAD_TIMEOUT_MS : slow ? SLOW_TIMEOUT_MS : TIMEOUT_MS);
    const headers = { ...headersOf(more), Accept: bytes ? '*/*' : 'application/json', 'X-View-Mode': 'user', 'User-Agent': userAgent };
    let payload;
    if (raw) {
      headers['Content-Type'] = raw.type;
      payload = raw.data;
    } else if (files) {
      // (the form's own content type, with its boundary, is set by fetch)
      payload = new FormData();
      for (const [name, value] of Object.entries(body && typeof body === 'object' ? body : {})) {
        if (value === undefined || value === null || !/^[\w.[\]-]{1,80}$/.test(name)) continue;
        payload.append(name, typeof value === 'object' ? JSON.stringify(value) : String(value));
      }
      for (const f of files) payload.append(f.field, new Blob([f.data], { type: f.type }), f.name);
    } else if (body !== undefined && body !== null) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const bearer = token || (auth ? tokens?.token : null);
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    let res;
    try {
      res = await doFetch(`${origin()}/api${path}${queryOf(query)}`, {
        method,
        headers,
        body: payload,
        // a route never sends the app elsewhere with the token: it is for this address only. A file may be kept
        // elsewhere (an invoice at the payment service): that address is read below, as anyone may, without the token
        redirect: bytes ? 'manual' : 'error',
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') throw new SessionError('Orkosi did not answer in time.', 0, 'TIMEOUT');
      throw new SessionError('Orkosi could not be reached. Check the connection.', 0, 'NETWORK');
    }
    try {
      const moved = bytes && res.status >= 300 && res.status < 400 ? res.headers?.get?.('location') : null;
      if (moved) {
        const elsewhere = new URL(moved, `${origin()}/api${path}`);
        // (another address of Orkosi's own would want the token again: that is not followed)
        if (elsewhere.origin === new URL(origin()).origin) throw new SessionError('The file could not be read.', res.status, 'MOVED');
        return { status: 200, ok: true, body: null, file: await storage('GET', addressOf({ url: elsewhere.href })) };
      }
      if (bytes && res.ok) {
        const data = new Uint8Array(await res.arrayBuffer());
        if (data.byteLength > MOST_FILE) throw new SessionError('That file is too large to open here.', res.status, 'TOO_LARGE');
        const type = String(res.headers?.get?.('content-type') || 'application/octet-stream')
          .split(';')[0]
          .trim();
        const file = { type, name: nameOf(res.headers?.get?.('content-disposition')), data, said: saidOf(res) };
        return { status: res.status, ok: true, body: null, file };
      }
      const text = await res.text();
      if (text.length > MOST_BODY) throw new SessionError('The answer is too large to show.', res.status, 'TOO_LARGE');
      let parsed = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null; // a page instead of an answer (a proxy's error page): told by the status below
        }
      }
      return { status: res.status, ok: res.ok, body: parsed };
    } finally {
      clearTimeout(timer);
    }
  }

  // The account's workspace selection is shared across devices. A refresh can therefore return a
  // token for another workspace. Never resubmit the previous workspace's operation there.
  async function renew(next) {
    const before = tokens;
    const old = scopeOf(before?.token);
    const fresh = scopeOf(next.token);
    if ((old && !fresh) || (fresh && (old?.id || userId(user)) && fresh.id !== (old?.id || userId(user)))) {
      keep(null);
      throw changed();
    }
    const previous = old?.workspace ?? workspaceOf(user);
    if (fresh && (old || user) && fresh.workspace !== previous) {
      // Retain a rotated refresh credential during a transient outage. Until the new profile is
      // confirmed, the old access token and old profile stay together.
      const pending = { ...before, refresh_token: next.refresh_token };
      keep(pending);
      const response = await send('GET', '/auth/me', { token: next.token });
      if (tokens !== pending) throw changed();
      const profile = profileOf(response.body);
      if (!response.ok || fresh.id !== userId(profile) || fresh.workspace !== workspaceOf(profile)) throw changed();
      identity++;
      user = null;
      onWorkspaceChange(false);
      keep(next);
      user = profile;
      onWorkspaceChange(true);
    } else keep(next);
    return next.token;
  }

  /** The access token swapped for a new one; null when that cannot be done (then the person signs in again). */
  function refresh() {
    load();
    if (!tokens?.refresh_token) return Promise.resolve(null);
    if (!refreshing) {
      const before = tokens;
      const had = tokens.refresh_token;
      refreshing = send('POST', '/auth/refresh', { body: { refresh_token: had }, auth: false })
        .then((res) => {
          if (before !== tokens) return null;
          const data = sessionOf(res.body);
          if (!res.ok || typeof data.token !== 'string' || !data.token) {
            // refused: the session is over. A request that could not be made at all leaves it as it is
            if (res.status === 401 || res.status === 403) keep(null);
            return null;
          }
          return renew({ token: data.token, refresh_token: typeof data.refresh_token === 'string' ? data.refresh_token : had });
        })
        .catch(() => null)
        .finally(() => {
          refreshing = null;
        });
    }
    return refreshing;
  }

  /**
   * A route of the API, asked as the signed-in person.
   * `files` (the field, the name, the kind and the bytes of each) sends the request as a form with `body` as its fields;
   * `raw` (one file) sends that file as the body itself, for the routes that take it so.
   * @param {{ method?: string, path: string, query?: Record<string, unknown>, body?: unknown, files?: unknown, raw?: unknown }} input
   * @returns {Promise<unknown>} the answer's body, as the server wrote it
   */
  async function request(input) {
    const res = await asked(input, {});
    if (NEW_SESSION.test(pathOf(input?.path)) && res.body && typeof res.body === 'object') {
      // the session this answer carries replaces the one in use; the window is told the rest of the answer
      const data = sessionOf(res.body);
      if (typeof data.token === 'string' && data.token) {
        await renew({
          token: data.token,
          refresh_token: typeof data.refresh_token === 'string' ? data.refresh_token : tokens?.refresh_token,
        });
        const without = (o) =>
          Object.fromEntries(Object.entries(o).filter(([name]) => !['token', 'refresh_token', 'access_token'].includes(name)));
        const rest = without(res.body);
        if (rest.data && typeof rest.data === 'object' && !Array.isArray(rest.data)) rest.data = without(rest.data);
        return { ...rest, session_kept: true };
      }
    }
    return res.body;
  }
  /**
   * A file behind the session (a picture, an export, an invoice): its kind, the name the server gave it, its bytes.
   * `signed`: the route answers where the file is. `address`: a public file of Orkosi's (a made picture, a clip),
   * read as anyone may read it, without the session. `method` and `body`: a route that draws the file it answers.
   * @param {{ path?: string, query?: Record<string, unknown>, signed?: boolean, address?: string, method?: string, body?: unknown }} input
   * @returns {Promise<{ type: string, name: string|null, data: Uint8Array }>}
   */
  async function file(input) {
    if (typeof input?.address === 'string' && input.address) return storage('GET', addressOf({ url: input.address }));
    if (input?.signed) {
      // the route answers where the file is (an address of storage that works for a while), not the file itself
      const said = (await asked({ method: 'GET', path: input?.path, query: input?.query }, {})).body;
      const got = await storage('GET', addressOf(said));
      return { ...got, name: (typeof said?.name === 'string' && nameOf(`filename="${said.name}"`)) || got.name };
    }
    const drawn = String(input?.method || 'GET').toUpperCase() === 'POST';
    const res = await asked(
      {
        method: drawn ? 'POST' : 'GET',
        path: input?.path,
        query: input?.query,
        body: drawn ? (input?.body ?? {}) : undefined,
        files: drawn ? input?.files : undefined, // a file made from files sent (a document turned into another)
        slow: input?.slow,
      },
      { bytes: true },
    );
    return res.file;
  }
  /**
   * A file sent to Orkosi's storage: the route is asked where it goes (a signed address, in the answer's `url`),
   * and the file is put there. The address comes from Orkosi's own answer, never from the window.
   * @param {{ path: string, query?: Record<string, unknown>, file: unknown }} input
   * @returns {Promise<unknown>} what the route answered (the key the file has now)
   */
  async function sendFile(input) {
    const [one] = filesOf([input?.file]) || [];
    if (!one) throw new SessionError('That file could not be read.', 0, 'BAD_FILE');
    const said = (await asked({ method: 'GET', path: input?.path, query: input?.query }, {})).body;
    await storage('PUT', addressOf(said), one);
    return said;
  }
  /** The address of storage a route answered: https (or the stage's own address, for one that keeps files itself). */
  function addressOf(said) {
    const text = said?.url ?? said?.data?.url ?? said?.upload_url ?? said?.data?.upload_url;
    const parsed = () => {
      try {
        return new URL(String(text));
      } catch {
        return null;
      }
    };
    const url = parsed();
    if (!url || url.username || url.password || !(url.protocol === 'https:' || url.origin === new URL(origin()).origin))
      throw new SessionError('Orkosi did not say where the file is.', 0, 'NO_ADDRESS');
    return url.href;
  }
  /** One request to storage: the address is the whole permission, so the session's token is never sent there. */
  async function storage(method, address, one = null) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
    try {
      const res = await doFetch(address, {
        method,
        headers: one ? { 'Content-Type': one.type } : {},
        body: one ? one.data : undefined,
        redirect: 'error',
        signal: controller.signal,
      });
      if (!res.ok)
        throw new SessionError(
          one ? 'The file did not reach storage. Try again.' : 'The file could not be read from storage.',
          res.status,
          'STORAGE',
        );
      if (one) return null;
      const data = new Uint8Array(await res.arrayBuffer());
      if (data.byteLength > MOST_FILE) throw new SessionError('That file is too large to open here.', res.status, 'TOO_LARGE');
      const type = String(res.headers?.get?.('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim();
      return { type, name: nameOf(res.headers?.get?.('content-disposition')), data };
    } catch (err) {
      if (err instanceof SessionError) throw err;
      if (err?.name === 'AbortError') throw new SessionError('Storage did not answer in time.', 0, 'TIMEOUT');
      throw new SessionError('Storage could not be reached. Check the connection.', 0, 'NETWORK');
    } finally {
      clearTimeout(timer);
    }
  }
  async function asked(input, { bytes = false }) {
    load();
    const method = String(input?.method || 'GET').toUpperCase();
    if (!METHODS.has(method)) throw new SessionError('That is not a request Orkosi takes.', 0, 'BAD_METHOD');
    // (a run that looks at the screens on a real stage: it may read, and nothing else)
    if (readOnly && method !== 'GET') throw new SessionError('This run only reads: nothing is changed.', 0, 'READ_ONLY');
    const path = pathOf(input?.path);
    const files = filesOf(input?.files);
    const raw = input?.raw ? filesOf([input.raw])?.[0] || null : null;
    if (input?.raw && !raw) throw new SessionError('That file could not be read.', 0, 'BAD_FILE');
    if ((files || raw) && method === 'GET') throw new SessionError('That is not a request Orkosi takes.', 0, 'BAD_METHOD');
    if (!tokens) throw new SessionError('You are signed out. Sign in again.', 401, 'SIGNED_OUT');
    const ask = () =>
      send(method, path, { query: input?.query, body: input?.body, files, raw, bytes, slow: input?.slow === true, more: input?.headers });
    const turn = identity;
    const check = () => {
      if (turn !== identity) throw changed();
    };
    let res = await ask();
    check();
    if (res.status === 401 && !CREDENTIAL_CHECK.test(path)) {
      const fresh = await refresh();
      if (!fresh) {
        if (!tokens) throw new SessionError('You are signed out. Sign in again.', 401, 'SIGNED_OUT');
        throw refusalOf(401, res.body);
      }
      check();
      res = await ask();
      check();
    }
    if (!res.ok) throw refusalOf(res.status, res.body);
    return res;
  }

  /** What a sign-in answered: a session that is kept, or the second step it asks for. */
  function taken(res) {
    if (!res.ok) throw refusalOf(res.status, res.body);
    const data = sessionOf(res.body);
    if (typeof data.token === 'string' && data.token) {
      keep({ token: data.token, refresh_token: typeof data.refresh_token === 'string' ? data.refresh_token : null });
      identity++;
      user = data.user && typeof data.user === 'object' ? data.user : null;
      return { signedIn: true, user };
    }
    if (typeof data.mfa_token === 'string' && data.mfa_token) {
      // the challenge is handed to the window as it is: it is good for this sign-in only and for a few minutes
      return { signedIn: false, step: data.mfa_setup_required ? 'mfa_setup' : 'mfa', mfaToken: data.mfa_token };
    }
    throw new SessionError('The sign-in could not be completed. Try again.', res.status, 'SIGN_IN_FAILED');
  }

  return {
    signedIn() {
      load();
      return Boolean(tokens);
    },
    /** E-mail and password, typed in the app and sent to Orkosi only. Nothing of them is kept. */
    async signIn(email, password) {
      const mail = String(email ?? '')
        .trim()
        .toLowerCase();
      if (!/^[^\s@]{1,100}@[^\s@]{1,200}$/.test(mail)) throw new SessionError('Write your e-mail address.', 0, 'BAD_EMAIL');
      if (typeof password !== 'string' || !password) throw new SessionError('Write your password.', 0, 'BAD_PASSWORD');
      return taken(await send('POST', '/auth/login', { body: { email: mail, password }, auth: false }));
    },
    /** The code of an authenticator app (or a backup code), after a password that asked for one. */
    async signInCode(mfaToken, code) {
      const digits = String(code ?? '').replace(/\s+/g, '');
      if (!/^[A-Za-z0-9-]{6,20}$/.test(digits)) throw new SessionError('Write the code of your authenticator app.', 0, 'BAD_CODE');
      return taken(await send('POST', '/auth/login/mfa', { body: { mfa_token: String(mfaToken), code: digits }, auth: false }));
    },
    /**
     * An account that asks for a second factor and has none yet: the secret to add to an authenticator app (a QR
     * picture, the secret in letters, the backup codes), then the first code, which opens the session.
     */
    async secondFactorSetup(mfaToken) {
      const res = await send('POST', '/auth/2fa/setup', { body: { mfa_token: String(mfaToken) }, auth: false });
      if (!res.ok) throw refusalOf(res.status, res.body);
      const data = sessionOf(res.body);
      return {
        qr: typeof data.qr_code === 'string' && data.qr_code.startsWith('data:image/') ? data.qr_code : null,
        secret: typeof data.secret === 'string' ? data.secret : '',
        backupCodes: Array.isArray(data.backup_codes) ? data.backup_codes.map(String) : [],
      };
    },
    async secondFactorVerify(mfaToken, code) {
      const digits = String(code ?? '').replace(/\s+/g, '');
      if (!/^\d{6}$/.test(digits)) throw new SessionError('Write the six digits your authenticator app shows.', 0, 'BAD_CODE');
      return taken(await send('POST', '/auth/2fa/verify', { body: { mfa_token: String(mfaToken), code: digits }, auth: false }));
    },
    /**
     * A new account: e-mail and password, as the website's "Create account" sends them (pressing the button under
     * the notice accepts the terms and the privacy policy; `test_fleet: false` says this is a person).
     */
    /**
     * A public route of the API (the price list a new account is told of), read without a session and without a
     * token: GET only, a path of `/api` and nothing else. A refusal carries the server's own words.
     * @param {string} path @param {Record<string, unknown>} [query]
     */
    async public(path, query) {
      const res = await send('GET', pathOf(path), { query, auth: false });
      if (!res.ok) throw refusalOf(res.status, res.body);
      return res.body;
    },
    async register(email, password) {
      const mail = String(email ?? '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) throw new SessionError('Write your e-mail address.', 0, 'BAD_EMAIL');
      if (typeof password !== 'string' || !password) throw new SessionError('Choose a password.', 0, 'BAD_PASSWORD');
      const body = { email: mail, password, terms_accepted: true, privacy_accepted: true, test_fleet: false };
      return taken(await send('POST', '/auth/register', { body, auth: false }));
    },
    /** Asks Orkosi to send the e-mail with which a password is chosen again. Says nothing about whether the address has an account. */
    async forgotPassword(email) {
      const mail = String(email ?? '')
        .trim()
        .toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) throw new SessionError('Write your e-mail address.', 0, 'BAD_EMAIL');
      const res = await send('POST', '/auth/forgot-password', { body: { email: mail }, auth: false });
      if (!res.ok && res.status !== 404) throw refusalOf(res.status, res.body);
      return true;
    },
    /** The second step of "Continue with Google / GitHub": the one-time code the browser came back with. */
    async signInProvider(code, verifier, active = () => true) {
      const before = identity;
      const stage = origin();
      const response = await send('POST', '/auth/oauth/app-session', {
        body: { code: String(code), verifier: String(verifier) },
        auth: false,
      });
      if (before !== identity || stage !== origin() || !active()) throw changed();
      return taken(response);
    },
    /** Who is signed in, and the workspaces they may act for. */
    async me() {
      const body = await request({ path: '/auth/me' });
      const found = profileOf(body);
      const scope = scopeOf(tokens?.token);
      if (scope && scope.id !== userId(found)) throw changed();
      if (scope && scope.workspace !== workspaceOf(found)) {
        // /me reads the global workspace selection. An older bearer can still name the previous one.
        const token = await refresh();
        if (!token || token !== tokens?.token || workspaceOf(found) !== scopeOf(token)?.workspace || !user) throw changed();
        return user;
      }
      user = found;
      return user;
    },
    user: () => user,
    /** The access token in use, for the live sockets the app itself opens (live.js). Never given to the window. */
    token() {
      load();
      return tokens?.token || null;
    },
    /** Acts for another workspace of the account: the server answers the access token of that workspace. */
    async actFor(tenantId) {
      const body = await request({ method: 'POST', path: '/auth/active-tenant', body: { tenant_id: String(tenantId) } });
      const data = sessionOf(body);
      if (!data.token || typeof data.token !== 'string')
        throw new SessionError('The workspace switch could not be confirmed.', 0, 'NO_TOKEN');
      const next = scopeOf(data.token);
      const current = scopeOf(tokens?.token);
      if ((current && current.id !== next?.id) || (next && next.workspace !== normalized(tenantId))) throw changed();
      identity++;
      user = null;
      keep({ token: data.token, refresh_token: tokens?.refresh_token || null });
      return this.me();
    },
    request,
    file,
    sendFile,
    refresh,
    /** Signs out here and tells Orkosi, when it can be told. */
    async signOut() {
      load();
      if (tokens) await send('POST', '/auth/logout', { body: {} }).catch(() => {});
      keep(null);
    },
    /** The session is dropped without a word to the server (the stage of the app was changed). */
    forget() {
      identity++;
      loaded = false;
      tokens = null;
      user = null;
    },
  };
}

module.exports = { createSession, SessionError, pathOf, queryOf, filesOf, nameOf, refusalOf, CREDENTIAL_CHECK };
