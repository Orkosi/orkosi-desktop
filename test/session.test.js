'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSession, pathOf, queryOf, filesOf, nameOf, refusalOf } = require('../src/main/session');

/** A server of a few routes: every call is kept, each route answers what the test says. */
function world(routes, onWorkspaceChange) {
  const calls = [];
  let kept = null;
  const writes = [];
  const fetch = async (url, init) => {
    const u = new URL(url);
    const call = {
      method: init.method,
      path: u.pathname + u.search,
      auth: init.headers.Authorization || null,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
      form: init.body instanceof FormData ? init.body : null,
      raw: init.body instanceof Uint8Array ? init.body : null,
      headers: init.headers,
      redirect: init.redirect,
    };
    calls.push(call);
    const answer = routes(call, calls.length);
    const status = answer.status ?? 200;
    return {
      status,
      ok: status >= 200 && status < 300,
      text: async () => (answer.raw !== undefined ? answer.raw : JSON.stringify(answer.body ?? {})),
      arrayBuffer: async () => new Uint8Array(answer.bytes || []).buffer,
      headers: { get: (name) => (answer.headers || {})[name.toLowerCase()] ?? null },
    };
  };
  const changes = [];
  const session = createSession({
    origin: () => 'https://orkosi.test',
    read: () => kept,
    write: (next) => {
      kept = next;
      writes.push(next);
    },
    fetch,
    onChange: (on) => changes.push(on),
    onWorkspaceChange,
  });
  return { session, calls, writes, changes, kept: () => kept, seed: (t) => (kept = t) };
}

test('a path of the API is a path and nothing else; a query is built from plain values', () => {
  assert.equal(pathOf('/products/12/analytics'), '/products/12/analytics');
  assert.equal(pathOf('/customer-apps/a%20b/code'), '/customer-apps/a%20b/code');
  for (const bad of [
    'products',
    'https://evil.test/x',
    '//evil.test/x',
    '/a/../b',
    '/a/%2e%2e/b',
    '/a\\b',
    '/a?x=1',
    '/a#b',
    '/a b',
    '',
    null,
    '/a/%00',
    '/%zz',
  ])
    assert.throws(() => pathOf(bad), /not a route of Orkosi/, String(bad));
  assert.equal(
    queryOf({ limit: 20, status: ['todo', 'done'], q: '', none: null, on: true, 'bad name': 1, o: { a: 1 } }),
    '?limit=20&status=todo&status=done&on=true',
  );
  assert.equal(queryOf(null), '');
});

test('a refusal carries the server’s own words, in either shape, and plain words when it has none', () => {
  assert.deepEqual(
    { ...refusalOf(409, { error: { code: 'DUPLICATE_TASK', message: 'One like it is open.' } }), m: undefined }.code,
    'DUPLICATE_TASK',
  );
  assert.equal(refusalOf(409, { error: { code: 'X', message: 'One like it is open.' } }).message, 'One like it is open.');
  assert.equal(refusalOf(400, { error: 'Invalid credentials' }).message, 'Invalid credentials');
  // what the server knows beside its words (a field, a rewrite it offers) travels with the refusal, in either shape
  assert.deepEqual(refusalOf(422, { error: { code: 'X', message: 'No.', details: { field: 'title' } } }).details, { field: 'title' });
  assert.deepEqual(refusalOf(409, { success: false, error: 'Held for credits', code: 'HELD', task_id: 7, needed: 12 }).details, {
    task_id: 7,
    needed: 12,
  });
  assert.equal(refusalOf(400, { error: 'Invalid credentials' }).details, null);
  // a door's flat body at a limit of the plan: the sentence, its figures beside it (`limit` is a figure there, not
  // the key) and the list that names the limit, all passed on, so the window finds `details.details[0].limit`
  const door = refusalOf(402, {
    error: 'Your plan has one product, and it is started.',
    code: 'PLAN_PRODUCT_LIMIT',
    plan: 'free',
    limit: 1,
    count: 1,
    upgrade_to: 'starter',
    upgrade_name: 'Starter',
    details: [
      {
        limit: 'products',
        figure: 1,
        used: 1,
        resets_at: null,
        action: { kind: 'upgrade', label: 'See the Starter plan', url: '/app/billing?tab=plans' },
      },
    ],
  });
  assert.deepEqual([door.message, door.code, door.status], ['Your plan has one product, and it is started.', 'PLAN_PRODUCT_LIMIT', 402]);
  assert.equal(door.details.limit, 1);
  assert.equal(door.details.details[0].limit, 'products');
  assert.equal(door.details.details[0].action.label, 'See the Starter plan');
  assert.equal(refusalOf(403, null).message, 'Your role in this workspace does not allow that.');
  assert.equal(refusalOf(502, null).message, 'Orkosi could not answer. Try again in a moment.');
});

test('a password signs in: the session is kept, the password is not, and the window gets no token', async () => {
  const w = world((call) => {
    if (call.path === '/api/auth/login')
      return { body: { token: 'at-1', refresh_token: 'rt-1', user: { id: 7, email: 'ana@example.test' } } };
    return { status: 404 };
  });
  assert.equal(w.session.signedIn(), false);
  await assert.rejects(() => w.session.signIn('not an address', 'x'), /Write your e-mail address/);
  await assert.rejects(() => w.session.request({ path: '/products' }), /signed out/);
  const out = await w.session.signIn('  Ana@Example.test ', 'secret words');
  assert.deepEqual(out, { signedIn: true, user: { id: 7, email: 'ana@example.test' } });
  assert.ok(!JSON.stringify(out).includes('at-1'));
  assert.deepEqual(w.calls[0].body, { email: 'ana@example.test', password: 'secret words' });
  assert.equal(w.calls[0].auth, null, 'no earlier session is sent with a sign-in');
  assert.equal(w.calls[0].redirect, 'error');
  assert.equal(w.calls[0].headers['X-View-Mode'], 'user');
  assert.deepEqual(w.kept(), { token: 'at-1', refresh_token: 'rt-1' });
  assert.ok(!JSON.stringify(w.writes).includes('secret words'));
  assert.deepEqual(w.changes, [true]);
});

test('a second factor is asked for, then answered; a wrong password is said in the server’s words', async () => {
  const w = world((call) => {
    if (call.path === '/api/auth/login' && call.body.password === 'wrong') return { status: 401, body: { error: 'Invalid credentials' } };
    if (call.path === '/api/auth/login') return { body: { mfa_required: true, mfa_token: 'mfa-1' } };
    if (call.path === '/api/auth/login/mfa')
      return call.body.code === '123456'
        ? { body: { token: 'at-2', refresh_token: 'rt-2', user: { id: 1 } } }
        : { status: 401, body: { error: { code: 'MFA_INVALID', message: 'That code is not right.' } } };
    return { status: 404 };
  });
  await assert.rejects(() => w.session.signIn('a@b.test', 'wrong'), /Invalid credentials/);
  assert.equal(w.session.signedIn(), false);
  assert.equal(w.calls.length, 1, 'a refused password is not tried again and no refresh is asked for');
  assert.deepEqual(await w.session.signIn('a@b.test', 'right'), { signedIn: false, step: 'mfa', mfaToken: 'mfa-1' });
  await assert.rejects(() => w.session.signInCode('mfa-1', '000 000'), /That code is not right/);
  assert.equal((await w.session.signInCode('mfa-1', '123 456')).signedIn, true);
  assert.deepEqual(w.calls.at(-1).body, { mfa_token: 'mfa-1', code: '123456' });
});

test('Google or GitHub: the code the browser came back with is exchanged, the answer wrapped in data is read', async () => {
  const w = world((call) =>
    call.path === '/api/auth/oauth/app-session'
      ? { body: { data: { token: 'at-3', refresh_token: 'rt-3', user: { id: 3 }, is_new: false } } }
      : { status: 404 },
  );
  assert.equal((await w.session.signInProvider('one-time', 'verifier')).signedIn, true);
  assert.deepEqual(w.calls[0].body, { code: 'one-time', verifier: 'verifier' });
  assert.deepEqual(w.kept(), { token: 'at-3', refresh_token: 'rt-3' });
});

test('an expired token is swapped once, shared by the requests that wait, and the new refresh token is the one kept', async () => {
  let refreshes = 0;
  const w = world((call) => {
    if (call.path === '/api/auth/refresh') {
      refreshes += 1;
      return call.body.refresh_token === 'rt-1'
        ? { body: { success: true, token: 'at-2', refresh_token: 'rt-2' } }
        : { status: 401, body: { error: 'Refresh token reuse detected — please log in again' } };
    }
    if (call.auth === 'Bearer at-1') return { status: 401, body: { error: 'Token expired' } };
    if (call.auth === 'Bearer at-2') return { body: { data: [{ path: call.path }] } };
    return { status: 401 };
  });
  w.seed({ token: 'at-1', refresh_token: 'rt-1' });
  const [a, b] = await Promise.all([w.session.request({ path: '/products' }), w.session.request({ path: '/tasks', query: { limit: 5 } })]);
  assert.deepEqual(a, { data: [{ path: '/api/products' }] });
  assert.deepEqual(b, { data: [{ path: '/api/tasks?limit=5' }] });
  assert.equal(refreshes, 1, 'the spent refresh token is never sent twice (the server would end the whole session)');
  assert.deepEqual(w.kept(), { token: 'at-2', refresh_token: 'rt-2' });
});

test('a session the server no longer has ends here: signed out, said once, nothing kept', async () => {
  const w = world((call) =>
    call.path === '/api/auth/refresh'
      ? { status: 401, body: { error: 'Refresh token expired' } }
      : { status: 401, body: { error: 'Token expired' } },
  );
  w.seed({ token: 'at-old', refresh_token: 'rt-old' });
  await assert.rejects(
    () => w.session.request({ path: '/products' }),
    (err) => err.code === 'SIGNED_OUT' && err.status === 401,
  );
  assert.equal(w.session.signedIn(), false);
  assert.equal(w.kept(), null);
  assert.deepEqual(w.changes, [false]);
});

test('a refresh that could not be asked (no network) leaves the session: the person is not thrown out by a tunnel', async () => {
  let down = false;
  const w = world((call) => {
    if (down) throw new Error('getaddrinfo ENOTFOUND');
    return call.path === '/api/auth/refresh'
      ? { body: { token: 'at-2', refresh_token: 'rt-2' } }
      : { status: 401, body: { error: 'Token expired' } };
  });
  w.seed({ token: 'at-1', refresh_token: 'rt-1' });
  down = true;
  await assert.rejects(
    () => w.session.request({ path: '/products' }),
    (err) => err.code === 'NETWORK',
  );
  assert.equal(w.session.signedIn(), true);
  assert.deepEqual(w.kept(), { token: 'at-1', refresh_token: 'rt-1' });
});

test('a wrong current password is an answer, not the end of the session; who is signed in and another workspace', async () => {
  const w = world((call) => {
    if (call.path === '/api/auth/change-password') return { status: 401, body: { error: 'Current password is incorrect' } };
    if (call.path === '/api/auth/me')
      return {
        body: {
          data: {
            id: 7,
            email: 'ana@example.test',
            companies: [{ id: 't1', name: 'One', role: 'owner' }],
            active_tenant_id: call.auth === 'Bearer at-t2' ? 't2' : 't1',
          },
        },
      };
    if (call.path === '/api/auth/active-tenant') return { body: { data: { token: 'at-t2' } } };
    if (call.path === '/api/auth/logout') return { body: { success: true } };
    return { status: 404, raw: '<html>not json</html>' };
  });
  w.seed({ token: 'at-1', refresh_token: 'rt-1' });
  await assert.rejects(
    () => w.session.request({ method: 'POST', path: '/auth/change-password', body: { current_password: 'x', new_password: 'y' } }),
    /Current password is incorrect/,
  );
  assert.equal(w.calls.length, 1, 'no refresh was tried');
  assert.equal(w.session.signedIn(), true);
  assert.equal((await w.session.me()).active_tenant_id, 't1');
  assert.equal((await w.session.actFor('t2')).active_tenant_id, 't2');
  assert.deepEqual(w.kept(), { token: 'at-t2', refresh_token: 'rt-1' });
  await assert.rejects(() => w.session.request({ path: '/nothing-here' }), /Orkosi has nothing at that place/);
  await assert.rejects(() => w.session.request({ method: 'TRACE', path: '/products' }), /not a request Orkosi takes/);
  await w.session.signOut();
  assert.equal(w.kept(), null);
  assert.equal(w.calls.at(-1).path, '/api/auth/logout');
});

test('a request with files goes as a form, and a file behind the session comes back as bytes', async () => {
  const { session, calls } = world((call) => {
    if (call.path === '/api/auth/login') return { body: { token: 't1', refresh_token: 'r1' } };
    if (call.path === '/api/products/7/media') return { body: { data: { id: 3 } } };
    if (call.path === '/api/invoices/9/pdf')
      return {
        bytes: [37, 80, 68, 70],
        headers: { 'content-type': 'application/pdf; x=1', 'content-disposition': 'attachment; filename="../inv 9.pdf"' },
      };
    if (call.path === '/api/invoices/10/pdf') return { status: 404, body: { error: { message: 'No such invoice.' } } };
    return { status: 404, body: {} };
  });
  await session.signIn('ana@harbor.test', 'pw');

  const made = await session.request({
    method: 'POST',
    path: '/products/7/media',
    body: { folder: 'logos', tags: ['a', 'b'], skip: null },
    files: [{ field: 'file', name: '../../etc/logo.png', type: 'image/png', data: new Uint8Array([1, 2, 3]) }],
  });
  assert.deepEqual(made, { data: { id: 3 } });
  const sent = calls.at(-1);
  assert.equal(sent.auth, 'Bearer t1');
  assert.equal(sent.headers['Content-Type'], undefined, 'the form names its own content type');
  assert.equal(sent.form.get('folder'), 'logos');
  assert.equal(sent.form.get('tags'), '["a","b"]');
  assert.equal(sent.form.has('skip'), false);
  const file = sent.form.get('file');
  assert.deepEqual([file.name, file.type, file.size], ['....etclogo.png', 'image/png', 3]);

  const got = await session.file({ path: '/invoices/9/pdf' });
  assert.deepEqual([got.type, got.name, [...got.data]], ['application/pdf', '..inv 9.pdf', [37, 80, 68, 70]]);
  await assert.rejects(session.file({ path: '/invoices/10/pdf' }), /No such invoice\./);
  // never an address of its own, as for any request
  await assert.rejects(session.file({ path: 'https://elsewhere.test/x' }), /not a route of Orkosi/);

  assert.equal(filesOf(null), null);
  assert.throws(() => filesOf([{ field: 'bad field', data: new Uint8Array(1) }]), /could not be read/);
  assert.throws(() => filesOf([{ field: 'file', data: 'text' }]), /could not be read/);
  assert.equal(filesOf([{ data: new ArrayBuffer(2), type: 'not a type' }])[0].type, 'application/octet-stream');
  assert.throws(() => filesOf(Array.from({ length: 21 }, () => ({ data: new Uint8Array(1) }))), /too many/);
  await assert.rejects(session.request({ path: '/x', files: [{ data: new Uint8Array(1) }] }), /not a request Orkosi takes/);
  // a route that answers where a file goes, or is: the app sends it there, or reads it from there, without the token
  const stored = {};
  const far = world((call) => {
    if (call.path === '/api/auth/login') return { body: { token: 't1', refresh_token: 'r1' } };
    if (call.path.startsWith('/api/customer-files/upload-url'))
      return { body: { ok: true, url: 'https://storage.test/put/logo.png?sig=1', key: 'uploads/logo.png' } };
    if (call.path.startsWith('/api/customer-files/download'))
      return { body: { ok: true, url: 'https://storage.test/get/logo.png?sig=2', name: 'logo.png' } };
    if (call.path === '/api/elsewhere') return { body: { url: 'http://storage.test/in-the-clear' } };
    if (call.path === '/api/nothing') return { body: { ok: true } };
    if (call.path.startsWith('/put/')) {
      stored.put = call;
      return { body: {} };
    }
    if (call.path.startsWith('/get/')) return { bytes: [1, 2, 3], headers: { 'content-type': 'image/png' } };
    return { status: 404, body: {} };
  });
  await far.session.signIn('ana@harbor.test', 'pw');
  const put = await far.session.sendFile({
    path: '/customer-files/upload-url',
    query: { folder: 'uploads', fileName: 'logo.png' },
    file: { name: 'logo.png', type: 'image/png', data: new Uint8Array([9, 9]) },
  });
  assert.deepEqual(put, { ok: true, url: 'https://storage.test/put/logo.png?sig=1', key: 'uploads/logo.png' });
  assert.deepEqual([stored.put.method, stored.put.auth, stored.put.headers['Content-Type']], ['PUT', null, 'image/png']);
  const read = await far.session.file({ path: '/customer-files/download', query: { key: 'uploads/logo.png' }, signed: true });
  assert.deepEqual([read.type, read.name, [...read.data]], ['image/png', 'logo.png', [1, 2, 3]]);
  assert.equal(far.calls.at(-1).auth, null, 'the address is the permission: the token stays with Orkosi');
  await assert.rejects(far.session.file({ path: '/elsewhere', signed: true }), /did not say where the file is/);
  await assert.rejects(
    far.session.sendFile({ path: '/nothing', file: { name: 'a', data: new Uint8Array(1) } }),
    /did not say where the file is/,
  );
  await assert.rejects(
    far.session.sendFile({ path: '/customer-files/upload-url', file: { name: 'a', data: 'text' } }),
    /could not be read/,
  );
  // a public file of Orkosi's is read without the session; an address in the clear is not read at all
  const open = await far.session.file({ address: 'https://storage.test/get/made.png' });
  assert.deepEqual([[...open.data], far.calls.at(-1).auth], [[1, 2, 3], null]);
  await assert.rejects(far.session.file({ address: 'http://storage.test/get/made.png' }), /did not say where the file is/);
  await assert.rejects(far.session.file({ address: 'https://ana:pw@storage.test/get/x' }), /did not say where the file is/);
  assert.equal(nameOf("attachment; filename*=UTF-8''caf%C3%A9.csv"), 'café.csv');
  assert.equal(nameOf(''), null);
});

test('a file sent as the body itself, and a picture a route draws from what it is sent', async () => {
  const w = world((call) => {
    if (call.path === '/api/auth/login') return { body: { token: 't1', refresh_token: 'r1' } };
    if (call.path.startsWith('/api/creative/videos/inputs')) return { body: { key: 'inputs/clip.mp4', field: 'clip_key' } };
    if (call.path.startsWith('/api/media/studio/render')) return { bytes: [7, 7], headers: { 'content-type': 'image/png' } };
    return { status: 404, body: {} };
  });
  await w.session.signIn('ana@harbor.test', 'pw');
  const out = await w.session.request({
    method: 'POST',
    path: '/creative/videos/inputs',
    query: { kind: 'clip', file_name: 'clip.mp4' },
    raw: { name: 'clip.mp4', type: 'video/mp4', data: new Uint8Array([1, 2, 3, 4]) },
  });
  assert.deepEqual(out, { key: 'inputs/clip.mp4', field: 'clip_key' });
  const sent = w.calls.at(-1);
  assert.deepEqual(
    [sent.method, sent.path, sent.auth, sent.headers['Content-Type']],
    ['POST', '/api/creative/videos/inputs?kind=clip&file_name=clip.mp4', 'Bearer t1', 'video/mp4'],
  );
  assert.equal(sent.raw.byteLength, 4);
  await assert.rejects(w.session.request({ method: 'POST', path: '/creative/videos/inputs', raw: { data: 'text' } }), /could not be read/);
  await assert.rejects(
    w.session.request({ path: '/creative/videos/inputs', raw: { data: new Uint8Array(1) } }),
    /not a request Orkosi takes/,
  );

  const drawn = await w.session.file({ method: 'POST', path: '/media/studio/render', query: { format: 'png' }, body: { variant: 'og' } });
  assert.deepEqual([drawn.type, [...drawn.data]], ['image/png', [7, 7]]);
  const asked = w.calls.at(-1);
  assert.deepEqual([asked.method, asked.body, asked.auth], ['POST', { variant: 'og' }, 'Bearer t1']);
});

test('a yes to a price is the one header a screen may add; a changed password keeps the person signed in', async () => {
  const w = world((call) => {
    if (call.path === '/api/auth/login') return { body: { token: 't1', refresh_token: 'r1' } };
    if (call.path === '/api/auth/change-password') return { body: { success: true, token: 't2', refresh_token: 'r2' } };
    return { body: { ok: true } };
  });
  await w.session.signIn('ana@harbor.test', 'pw');
  await w.session.request({
    method: 'POST',
    path: '/onboarding/wizard/start',
    body: {},
    headers: { 'x-orkosi-price-ack': '1900', Authorization: 'Bearer other', Cookie: 'a=b', 'X-View-Mode': 'admin' },
  });
  const sent = w.calls.at(-1).headers;
  assert.deepEqual(
    [sent['X-Orkosi-Price-Ack'], sent.Authorization, sent.Cookie, sent['X-View-Mode']],
    ['1900', 'Bearer t1', undefined, 'user'],
  );

  const out = await w.session.request({ method: 'POST', path: '/auth/change-password', body: { current: 'a', next: 'b' } });
  assert.deepEqual(out, { success: true, session_kept: true }, 'the new session is not given to the window');
  assert.deepEqual(w.kept(), { token: 't2', refresh_token: 'r2' });
  await w.session.request({ path: '/products' });
  assert.equal(w.calls.at(-1).auth, 'Bearer t2');
});

test('a file kept elsewhere is read there without the token; what an export says beside the file is passed on', async () => {
  const w = world((call) => {
    if (call.path === '/api/auth/login') return { body: { token: 't1', refresh_token: 'r1' } };
    if (call.path === '/api/dashboard/invoices/7/pdf') return { status: 302, headers: { location: 'https://pay.test/inv/7.pdf' } };
    if (call.path === '/api/dashboard/invoices/8/pdf') return { status: 302, headers: { location: '/api/secret' } };
    if (call.path === '/inv/7.pdf') return { bytes: [5, 5], headers: { 'content-type': 'application/pdf' } };
    if (call.path === '/api/gdpr/my-data')
      return { bytes: [1], headers: { 'content-type': 'application/json', 'x-export-next': '2', 'set-cookie': 'x' } };
    return { status: 404, body: {} };
  });
  await w.session.signIn('ana@harbor.test', 'pw');
  const pdf = await w.session.file({ path: '/dashboard/invoices/7/pdf' });
  assert.deepEqual([pdf.type, [...pdf.data], w.calls.at(-1).auth], ['application/pdf', [5, 5], null]);
  await assert.rejects(w.session.file({ path: '/dashboard/invoices/8/pdf' }), /could not be read/);
  const part = await w.session.file({ path: '/gdpr/my-data' });
  assert.deepEqual(part.said, { 'x-export-next': '2' });
});

test('a run that only reads asks nothing else of Orkosi', async () => {
  const calls = [];
  const session = createSession({
    origin: () => 'https://orkosi.test',
    read: () => ({ token: 't1', refresh_token: 'r1' }),
    write: () => {},
    readOnly: true,
    fetch: async (url, init) => {
      calls.push(init.method);
      return { status: 200, ok: true, text: async () => '{"ok":true}', headers: { get: () => null } };
    },
  });
  assert.deepEqual(await session.request({ path: '/products' }), { ok: true });
  await assert.rejects(session.request({ method: 'POST', path: '/tasks', body: {} }), /only reads/);
  await assert.rejects(session.request({ method: 'DELETE', path: '/tasks/1' }), /only reads/);
  assert.deepEqual(calls, ['GET']);
});

test('a public route is read before a sign-in without a token, and refused in the server’s words', async () => {
  const { session, calls } = world((call) => {
    if (call.path.startsWith('/api/pricing'))
      return { body: { data: [{ slug: 'free', billing_model: 'free' }], meta: { free_plan: { open: true } } } };
    return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Orkosi has nothing at that place.' } } };
  });
  const list = await session.public('/pricing', { limit: 10 });
  assert.equal(list.meta.free_plan.open, true);
  assert.deepEqual([calls[0].method, calls[0].path, calls[0].auth], ['GET', '/api/pricing?limit=10', null]);
  await assert.rejects(session.public('/billing/plan-limits'), {
    status: 404,
    code: 'NOT_FOUND',
    message: 'Orkosi has nothing at that place.',
  });
  // a path is a path of the API and nothing else, as for any request
  await assert.rejects(session.public('https://elsewhere.test/x'), { code: 'BAD_PATH' });
  assert.equal(calls.length, 2);
});

test('an earlier workspace response cannot replace the active identity or refresh its tokens', async () => {
  const delayed = Promise.withResolvers(),
    refreshing = Promise.withResolvers();
  const w = world(({ path, auth }) => {
    if (path === '/api/auth/refresh') return { raw: refreshing.promise };
    if (path === '/api/auth/active-tenant') return { body: { data: { token: 'new' } } };
    if (auth === 'Bearer new') return { body: { id: 5, active_tenant_id: 'new' } };
    return { raw: delayed.promise };
  });
  w.seed({ token: 'old', refresh_token: 'old-refresh' });
  const lookup = w.session.me(),
    refresh = w.session.refresh();
  await w.session.actFor('new');
  delayed.resolve(JSON.stringify({ id: 5, active_tenant_id: 'old' }));
  refreshing.resolve(JSON.stringify({ token: 'stale' }));
  await assert.rejects(lookup, /workspace changed/);
  assert.equal(await refresh, null);
  assert.equal(w.session.user().active_tenant_id, 'new');
  assert.equal(w.kept().token, 'new');
});

const signedFor = (tenantId, userId = 7) =>
  'fixture.' + Buffer.from(JSON.stringify({ userId, tenantId })).toString('base64url') + '.fixture';
const profile = (active_tenant_id) => ({ body: { data: { id: 7, active_tenant_id } } });

test('a remote workspace switch during refresh changes identity but never replays requests under the new tenant', async () => {
  const events = [];
  const w = world(
    ({ path, auth }) => {
      if (path === '/api/auth/me') return profile(auth === 'Bearer ' + signedFor('A') ? 'A' : 'B');
      if (path === '/api/auth/refresh') return { body: { token: signedFor('B'), refresh_token: 'rotated' } };
      return auth === 'Bearer ' + signedFor('A') ? { status: 401 } : { body: { success: true } };
    },
    (ready) => events.push([ready, w.session.user()?.active_tenant_id]),
  );
  w.seed({ token: signedFor('A'), refresh_token: 'previous' });
  await w.session.me();
  const post = () => w.session.request({ method: 'POST', path: '/account/paired-computer', body: { op: 'start', folder: 'example' } });
  await assert.rejects(post(), { code: 'WORKSPACE_CHANGED' });
  assert.equal(w.calls.filter((c) => c.path.endsWith('/paired-computer')).length, 1);
  assert.deepEqual(events, [
    [false, undefined],
    [true, 'B'],
  ]);
  assert.deepEqual(w.kept(), { token: signedFor('B'), refresh_token: 'rotated' });
  assert.equal(w.session.user().active_tenant_id, 'B');
  await post();
  assert.equal(w.calls.at(-1).auth, 'Bearer ' + signedFor('B'));
});

test('a restored session reconciles the active workspace before exposing its device key scope', async () => {
  const w = world(({ path }) => (path === '/api/auth/me' ? profile('B') : { body: { token: signedFor('B'), refresh_token: 'new' } }));
  w.seed({ token: signedFor('A'), refresh_token: 'old' });
  assert.equal((await w.session.me()).active_tenant_id, 'B');
  assert.equal(w.calls.at(-1).auth, 'Bearer ' + signedFor('B'));
  assert.equal(w.kept().token, signedFor('B'));
});

test('a failed workspace verification retains only the original scope and the rotated refresh credential', async () => {
  const w = world(({ path, auth }) => {
    if (path === '/api/auth/refresh') return { body: { token: signedFor('B'), refresh_token: 'new' } };
    return auth === 'Bearer ' + signedFor('A') ? profile('B') : { status: 503 };
  });
  w.seed({ token: signedFor('A'), refresh_token: 'old' });
  await assert.rejects(w.session.me(), { code: 'WORKSPACE_CHANGED' });
  assert.equal(w.session.user(), null);
  assert.deepEqual(w.kept(), { token: signedFor('A'), refresh_token: 'new' });
});

test('an unexpected user returned by refresh can never receive an earlier request', async () => {
  const w = world(({ path }) => (path === '/api/auth/refresh' ? { body: { token: signedFor('A', 8) } } : { status: 401 }));
  w.seed({ token: signedFor('A'), refresh_token: 'old' });
  await assert.rejects(w.session.request({ method: 'PATCH', path: '/settings', body: {} }), { code: 'SIGNED_OUT' });
  assert.equal(w.kept(), null);
  assert.equal(w.calls.length, 2);
});

test('a same-workspace rotation retries a rejected read without resetting the desktop', async () => {
  const events = [];
  const w = world(
    ({ path, auth }) => {
      if (path === '/api/auth/refresh') return { body: { token: signedFor('A'), refresh_token: 'rotated' } };
      if (path === '/api/auth/me') return profile('A');
      return auth === 'Bearer ' + signedFor('a') ? { status: 401 } : { body: { success: true } };
    },
    (ready) => events.push(ready),
  );
  w.seed({ token: signedFor('a'), refresh_token: 'old' });
  await w.session.me();
  assert.deepEqual(await w.session.request({ path: '/products' }), { success: true });
  assert.equal(w.session.user().active_tenant_id, 'A');
  assert.deepEqual(events, []);
});

test('a signed out desktop cannot be revived by delayed verification of a new workspace', async () => {
  const started = Promise.withResolvers(),
    delayed = Promise.withResolvers();
  const w = world(({ path }) => {
    if (path === '/api/auth/refresh') return { body: { token: signedFor('B'), refresh_token: 'rotated' } };
    if (path === '/api/auth/me') {
      started.resolve();
      return { raw: delayed.promise };
    }
    return { body: {} };
  });
  w.seed({ token: signedFor('A'), refresh_token: 'old' });
  const result = w.session.refresh();
  await started.promise;
  await w.session.signOut();
  delayed.resolve(JSON.stringify(profile('B').body));
  assert.equal(await result, null);
  assert.equal(w.session.signedIn(), false);
  assert.equal(w.session.user(), null);
});
