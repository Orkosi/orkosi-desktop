/**
 * stand-in.mjs — a local Orkosi for the end-to-end test: the person's session (sign in on the app's own screen, a
 * second step, the token swapped for a new one), the routes of Orkosi's own API the screens read (test/e2e/api),
 * the public API of "Build on this computer" (the device sign-in, products, tasks, take / hand back / give back)
 * and a product repository that is a bare git repo on this disk.
 * It answers in the shapes of the real server (backend/routes/auth/cli.js, routes/public-api/task-own-build.js),
 * and like the real one it reads the handed-back branch from the repository itself, never from the caller.
 */
import http from 'node:http';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadApi } from './api/index.mjs';
import { ME, ORG } from './api/core.mjs';
import { BRIEF_501 } from './brief-of-the-cafe.mjs';
import { attachSockets } from './stand-in-sockets.mjs';

const KEY = `ak_${'ab12'.repeat(12)}`;
/** The person of the stand-in, and the password the sign-in screen is given. */
export const PERSON = { email: ME.email, password: 'Correct horse 9+' };

const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Orkosi',
      GIT_AUTHOR_EMAIL: 'o@orkosi.test',
      GIT_COMMITTER_NAME: 'Orkosi',
      GIT_COMMITTER_EMAIL: 'o@orkosi.test',
    },
  }).trim();

/**
 * A product repository with a `dev` branch, as a bare repo the app clones from and pushes to.
 * `product`: more of the repository, when a run needs it: `package` is merged into its package.json (a product that
 * declares checks for Orkosi puts them in `orkosi.ciMirror` there), `files` are written beside it (path → text).
 */
function makeRepository(dir, product = {}) {
  const seed = path.join(dir, 'seed');
  const bare = path.join(dir, 'harbor-cafe.git');
  fs.mkdirSync(seed, { recursive: true });
  git(seed, 'init', '-q', '-b', 'dev');
  fs.writeFileSync(path.join(seed, 'README.md'), '# Harbor Cafe\n\nThe website of a cafe by the harbor.\n');
  fs.writeFileSync(
    path.join(seed, 'package.json'),
    `${JSON.stringify({ name: 'harbor-cafe', private: true, scripts: { test: 'node --test' }, ...(product.package || {}) }, null, 2)}\n`,
  );
  for (const [file, text] of Object.entries(product.files || {})) {
    fs.mkdirSync(path.dirname(path.join(seed, file)), { recursive: true });
    fs.writeFileSync(path.join(seed, file), text);
  }
  git(seed, 'add', '-A');
  git(seed, 'commit', '-q', '-m', 'first version');
  git(dir, 'clone', '-q', '--bare', '--no-local', seed, bare); // Avoid copying a disappearing maintenance.lock.
  return bare;
}

/**
 * @param {{ dir: string, role?: string, product?: { package?: object, files?: Record<string, string> } }} opts
 * `role`: the person's role in their workspace (an owner unless a run says otherwise); `product`: more of the
 * product's repository (makeRepository).
 * @returns {Promise<{ origin: string, key: string, bare: string, calls: any[], tasks: any[], asked: string[], missing: string[],
 *   api: { state: any }, sessions: Set<string>, expireLogin(): void, keys: any[], close(): Promise<void> }>}
 */
export async function startStandIn({ dir, role = 'owner', product = {} }) {
  const api = await loadApi();
  const sessions = new Set(); // the access tokens that are good now
  const refreshes = new Set();
  const asked = []; // every route of Orkosi's own API the app asked, in order
  const missing = []; // the ones no file of test/e2e/api has
  const keys = []; // the keys of the workspace (the one this computer was given at sign-in is among them)
  // the workspace each token acts for (the real token carries it as a claim): read by the live sockets
  const pairs = new Map(); // access token → { refresh, tenant }
  const refreshTenant = new Map(); // refresh token → the workspace its next access token is for
  let minted = 0;
  const open = (tenant = ORG) => {
    minted += 1;
    const pair = { token: `st_access_${minted}`, refresh_token: `st_refresh_${minted}` };
    sessions.add(pair.token);
    refreshes.add(pair.refresh_token);
    pairs.set(pair.token, { refresh: pair.refresh_token, tenant });
    refreshTenant.set(pair.refresh_token, tenant);
    return pair;
  };
  // (what a screen changed about the person, their name, is told again here: a fixture keeps it in `state.me`)
  const me = () => ({
    ...ME,
    ...(api.state.me || {}),
    tenant_role: role,
    effective_role: role,
    companies: (api.state.me?.companies || ME.companies).map((c) => (c.id === ORG ? { ...c, role } : c)),
  });
  const bare = makeRepository(dir, product);
  const calls = [];
  const devices = new Map();
  let requested = 0;
  const tasks = [
    {
      id: '501',
      title: 'Add opening hours to the home page',
      description: 'Add a section "Opening hours" to the home page: Monday to Friday 8:00 to 18:00, Saturday 9:00 to 14:00.',
      status: 'backlog',
      product_slug: 'harbor-cafe',
      priority: 'medium',
      type: 'feature',
      own: null,
    },
    {
      id: '502',
      title: 'Menu page with prices',
      description: 'A page that lists the menu with prices.',
      status: 'in_progress',
      product_slug: 'harbor-cafe',
      priority: 'medium',
      type: 'feature',
      own: null,
    },
    {
      id: '503',
      title: 'Contact form sends an e-mail',
      description: 'The contact form sends its message to the owner.',
      status: 'done',
      product_slug: 'harbor-cafe',
      priority: 'low',
      type: 'feature',
      own: null,
    },
    // three that wait for the person: a question with choices, work that waits for a yes, and one held for credits
    {
      id: '504',
      title: 'A photo for the top of the home page',
      description: 'A wide photo above the opening hours.',
      status: 'waiting_for_user',
      product_slug: 'harbor-cafe',
      priority: 'medium',
      type: 'feature',
      own: null,
      waiting_for_user_question: 'Which photo goes at the top?\nThe harbor at dawn, or the counter with the pastries.',
      // the shape the service sends: one recommended, one that asks for the person's words
      waiting_for_user_options: JSON.stringify([
        { id: 'harbor', label: 'The harbor at dawn', recommended: true, description: 'Wide, warm light, the boats in it' },
        { id: 'counter', label: 'The counter', description: 'The pastries up close' },
        { id: 'other', label: 'Another photo', free_text: true },
      ]),
    },
    {
      id: '505',
      title: 'Send the autumn newsletter',
      description: 'The newsletter about the autumn menu, to every subscriber.',
      status: 'pending_approval',
      product_slug: 'harbor-cafe',
      priority: 'medium',
      type: 'marketing',
      own: null,
      waiting_for_user_question: null,
      waiting_for_user_options: null,
    },
    {
      id: '506',
      title: 'A page for private events',
      description: 'A page that says how to book the cafe for an evening.',
      status: 'waiting_for_user',
      product_slug: 'harbor-cafe',
      priority: 'low',
      type: 'feature',
      own: null,
      waiting_for_user_question: 'This task waits for credits.',
      waiting_for_user_options: null,
      held_for_credits: true,
      needed_credits: 12,
    },
  ];
  // (each was last touched a little before the one above it: the list of the app puts the newest first)
  tasks.forEach((t, i) => {
    t.updated_at = new Date(Date.now() - (i + 1) * 5 * 60 * 1000).toISOString();
  });
  const shown = (t) => ({ ...t, own: undefined, built_by: t.own ? { state: t.own.state, tool: t.own.tool } : null });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const sent = Buffer.concat(chunks);
    // a form with files (api.upload): its plain fields are the body, its files are told apart by name, kind and size
    let body = {};
    let files = [];
    if (/^multipart\/form-data/i.test(req.headers['content-type'] || '')) {
      const form = await new Request('http://x', {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] },
        body: sent,
      }).formData();
      for (const [name, value] of form) {
        if (typeof value === 'string') body[name] = value;
        else files.push({ field: name, name: value.name, type: value.type, size: value.size, text: () => value.text() });
      }
    } else if (url.pathname.startsWith('/storage/')) {
      // (a file on its way to storage: kept as it came, below)
    } else if (sent.length && /^(application\/json|text\/plain|$)/i.test(req.headers['content-type'] || '')) {
      body = JSON.parse(sent.toString('utf8'));
    } else if (sent.length) {
      // …or the file itself as the body (api.sendBody): one file, named by the query
      const type = req.headers['content-type'] || '';
      files.push({
        field: 'body',
        name: url.searchParams.get('file_name') || url.searchParams.get('fileName') || '',
        type,
        size: sent.length,
        text: async () => sent.toString('utf8'),
      });
    }
    const json = (status, value) => {
      // (a route that answers a file, not JSON: `file(type, name, data)` of api/index.mjs)
      if (value && value.__file) {
        const f = value.__file;
        res.writeHead(status, {
          'Content-Type': f.type,
          ...(f.name ? { 'Content-Disposition': `attachment; filename="${f.name}"` } : {}),
        });
        return res.end(Buffer.from(f.data));
      }
      res.writeHead(status, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(value));
    };
    const refuse = (status, code, message) => json(status, { error: { code, message } });
    const route = `${req.method} ${url.pathname}`;
    // the stand-in's storage: where a route that hands out a signed address sends a file (`${origin}/storage/<key>`).
    // The address is the whole permission, as with real storage: no session is asked for, and none must arrive.
    if (url.pathname.startsWith('/storage/')) {
      const key = decodeURIComponent(url.pathname.slice('/storage/'.length));
      api.state.storage = api.state.storage || {};
      if (req.headers.authorization) return json(400, { error: 'The session was sent to storage.' });
      if (req.method === 'PUT') {
        api.state.storage[key] = { type: req.headers['content-type'] || '', size: sent.length, data: sent };
        res.writeHead(200);
        return res.end();
      }
      const kept = api.state.storage[key];
      if (req.method !== 'GET' || !kept) return json(404, { error: 'Not in storage' });
      res.writeHead(200, { 'Content-Type': kept.type || 'application/octet-stream' });
      return res.end(kept.data);
    }

    // ── the device sign-in ──────────────────────────────────────────────────────────────────────────────────────
    if (route === 'POST /api/auth/cli/initiate') {
      const deviceCode = `dev_${Math.random().toString(36).slice(2)}`;
      const userCode = 'TEST-' + String(++requested).padStart(4, '0');
      devices.set(deviceCode, { userCode, deviceName: body.deviceName, approved: false });
      return json(200, {
        deviceCode,
        userCode,
        browserUrl: `${origin}/cli-auth?code=${userCode}`,
        expiresAt: new Date(Date.now() + 900000).toISOString(),
        interval: 1,
      });
    }
    if (route === 'GET /api/auth/cli/poll') {
      const code = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const d = devices.get(code);
      if (!d) return refuse(410, 'EXPIRED', 'This sign-in request expired or does not exist.');
      if (!d.approved) return json(200, { status: 'pending' });
      devices.delete(code);
      return json(200, { status: 'authorized', apiKey: KEY });
    }

    // ── the person's session ────────────────────────────────────────────────────────────────────────────────────
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (route === 'POST /api/auth/oauth/app-session') {
      const expected = api.state.browserChallenge;
      delete api.state.browserChallenge;
      if (!expected || body.code !== 'a'.repeat(64) || createHash('sha256').update(body.verifier).digest('base64url') !== expected)
        return refuse(401, 'EXPIRED', 'Start again.');
      if (api.state.browserMfa) return json(200, { data: { mfa_required: true, mfa_token: 'mfa_challenge_1' } });
      return json(200, { data: { ...open(), user: me() } });
    }
    if (route === 'POST /api/auth/login') {
      if (String(body.email).toLowerCase() === 'second@harbor.test' && body.password === PERSON.password)
        return json(200, { mfa_required: true, mfa_token: 'mfa_challenge_1' });
      if (String(body.email).toLowerCase() !== PERSON.email || body.password !== PERSON.password)
        return json(401, { error: 'Invalid email or password' });
      return json(200, { success: true, ...open(), user: me() });
    }
    if (route === 'POST /api/auth/login/mfa') {
      if (body.mfa_token !== 'mfa_challenge_1' || body.code !== '123456')
        return refuse(401, 'MFA_INVALID', 'That code is not right. Check the app and try again.');
      return json(200, { success: true, ...open(), user: me() });
    }
    if (route === 'POST /api/auth/register') {
      if (String(body.password || '').length < 12) return refuse(400, 'WEAK_PASSWORD', 'Password must be at least 12 characters.');
      if (body.terms_accepted !== true || body.test_fleet !== false) return refuse(400, 'VALIDATION', 'The terms must be accepted.');
      return json(201, { success: true, ...open(), user: { ...me(), email: body.email } });
    }
    if (route === 'POST /api/auth/forgot-password') return json(200, { success: true });
    if (route === 'POST /api/auth/refresh') {
      // a refresh token works once: the next one comes with the answer (for the workspace the account acts for)
      if (!refreshes.delete(String(body.refresh_token))) return json(401, { error: 'Refresh token expired' });
      return json(200, { success: true, ...open(refreshTenant.get(String(body.refresh_token)) || ORG) });
    }
    // the price list is public, as on the real server: a new account is told of the free plan before it signs in
    if (route === 'GET /api/pricing' && !bearer) {
      asked.push('GET /pricing');
      const out = await api.answer('GET', '/pricing', { query: Object.fromEntries(url.searchParams), body, files, origin });
      return json(out.status, out.body);
    }
    if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/v1/public/') && !url.pathname.startsWith('/api/auth/cli/')) {
      const rest = url.pathname.slice('/api'.length);
      asked.push(`${req.method} ${rest}`);
      if (!sessions.has(bearer)) return json(401, { error: 'Token expired' });
      if (req.headers['x-view-mode'] !== 'user') return refuse(400, 'VIEW_MODE', 'The app asks as the customer workspace.');
      if (route === 'GET /api/auth/me') return json(200, { data: me() });
      // the person pauses one of this run's own tasks that Orkosi began on: it is parked in the backlog, as the real
      // server does for its creator's pause (the other tasks of the pages are paused by api/home.mjs)
      const paused = /^\/customer\/tasks\/(\d+)\/pause$/.exec(rest);
      const running = paused && req.method === 'POST' && tasks.find((t) => t.id === paused[1] && t.status === 'in_progress');
      // (the pause stays on the task until its owner resumes it, through a take and a hand-back too; the real
      // review does not start on a paused task)
      const own = /^\/customer\/tasks\/(\d+)\/(control|resume)$/.exec(rest);
      const mine = own && tasks.find((t) => t.id === own[1] && t.pausedByOwner !== undefined);
      if (mine && req.method === 'GET' && own[2] === 'control')
        return json(200, { data: { paused: mine.pausedByOwner, holding: mine.pausedByOwner, status: mine.status } });
      if (mine && req.method === 'POST' && own[2] === 'resume') {
        mine.pausedByOwner = false;
        return json(200, { data: { id: mine.id, status: mine.status } });
      }
      if (running) {
        running.pausedByOwner = true;
        // (a builder that already holds the task keeps it for a while before it parks it: a run about that says for
        // how many more takes in `heldTakes`)
        if (api.state.heldTakes > 0) {
          running.heldTakes = api.state.heldTakes;
          api.state.heldTakes = 0;
          return json(200, { data: { paused: true, holding: true } });
        }
        running.status = 'backlog';
        return json(200, { data: { paused: true, holding: false } });
      }
      if (route === 'POST /api/auth/logout') {
        sessions.delete(bearer);
        return json(200, { success: true });
      }
      if (route === 'POST /api/auth/active-tenant') {
        if (!ME.companies.some((c) => c.id === body.tenant_id)) return refuse(403, 'FORBIDDEN', 'You are not a member of that workspace.');
        api.state.me = { ...api.state.me, active_tenant_id: body.tenant_id };
        // (the refresh token in the app's hands stays; its next access token is for the new workspace too)
        const was = pairs.get(bearer);
        if (was) refreshTenant.set(was.refresh, body.tenant_id);
        return json(200, { data: { token: open(body.tenant_id).token, tenant_id: body.tenant_id } });
      }
      // this computer's key: asked for by the app, approved with the session, listed and ended like any key
      if (route === 'POST /api/ai-connect/cli/approve') {
        const acting = me();
        if (!['owner', 'admin'].includes(acting.companies.find((c) => c.id === acting.active_tenant_id)?.role))
          return refuse(403, 'ROLE_REQUIRED', 'Only a workspace admin or owner can authorize a tool.');
        const device = [...devices.values()].find((d) => d.userCode === body.code);
        if (!device) return refuse(404, 'NOT_FOUND', 'No sign-in request has that code.');
        device.approved = true;
        keys.push({ id: `key-${keys.length + 1}`, name: `CLI (${device.deviceName})`, key_prefix: KEY.slice(0, 11), is_active: true });
        return json(200, { data: { state: 'authorized', user_code: body.code, device_name: device.deviceName } });
      }
      if (route === `GET /api/organizations/${ORG}/api-keys`)
        return json(200, { data: keys.filter((k) => k.is_active), page: { total: keys.length } });
      const keyGone = new RegExp(`^/api/organizations/${ORG}/api-keys/([\\w-]+)$`).exec(url.pathname);
      if (req.method === 'DELETE' && keyGone && keys.some((k) => k.id === keyGone[1])) {
        keys.find((k) => k.id === keyGone[1]).is_active = false;
        return json(200, { data: { id: keyGone[1], revoked: true } });
      }
      const out = await api.answer(req.method, rest, { query: Object.fromEntries(url.searchParams), body, files, origin });
      if (out) return json(out.status, out.body);
      missing.push(`${req.method} ${rest}`);
      return refuse(404, 'NOT_FOUND', `The stand-in has no route ${req.method} ${rest}`);
    }

    // ── the public API ──────────────────────────────────────────────────────────────────────────────────────────
    if (!url.pathname.startsWith('/api/v1/public/')) return refuse(404, 'NOT_FOUND', 'Not found');
    if (req.headers.authorization !== `Bearer ${KEY}`) return refuse(401, 'API_KEY_REQUIRED', 'A tenant API key is required');
    const rest = url.pathname.slice('/api/v1/public'.length);
    calls.push({ method: req.method, path: rest, body });

    if (route === 'GET /api/v1/public/products') {
      return json(200, {
        data: [
          {
            id: 'p1',
            slug: 'harbor-cafe',
            name: 'Harbor Cafe',
            status: 'active',
            lifecycle: 'live',
            url: 'https://harbor-cafe.orkosi.app',
          },
          // (and the ones started in this run: a new product is listed the moment it exists)
          ...(api.state.accountMade || []).map((slug) => {
            const made = (api.state.products || []).find((p) => p.slug === slug) || {};
            return { id: `p-${slug}`, slug, name: made.name || slug, status: 'active', lifecycle: 'building', url: null };
          }),
        ],
        page: { limit: 100, offset: 0, total: 1 + (api.state.accountMade || []).length },
      });
    }
    if (route === 'GET /api/v1/public/tasks') {
      const status = url.searchParams.get('status');
      const listed = tasks.filter((t) => !status || t.status === status);
      return json(200, { data: listed.map(shown), page: { limit: 100, offset: 0, total: listed.length } });
    }
    // a new task (backend/routes/public-api/tasks.js POST /): named by its product, refused when one like it is open
    if (route === 'POST /api/v1/public/tasks') {
      const title = String(body?.title || '').trim();
      if (!title) return refuse(400, 'VALIDATION_ERROR', 'title is required');
      if (!api.state.products.some((p) => p.slug === body?.product_slug)) return refuse(404, 'PRODUCT_NOT_FOUND', 'Product not found');
      const like = tasks.find(
        (t) => t.product_slug === body.product_slug && t.title === title && !['done', 'cancelled'].includes(t.status),
      );
      if (like)
        return refuse(409, 'DUPLICATE_TASK', `A very similar open task already exists for this product: #${like.id} "${like.title}".`);
      const reserved = body.builder === 'own_tool';
      if (reserved && api.state.ownToolAsked && !api.state.bsOwnTool)
        return refuse(403, 'OWN_BUILD_SWITCH_OFF', 'Turn on your coding tool first.');
      const made = {
        id: String(Math.max(...tasks.map((t) => Number(t.id))) + 1),
        title,
        description: String(body?.description || ''),
        // (the real server hands a new task to its own builder at once: a run about that sets `startsAtOnce`)
        status: reserved ? 'on_hold' : api.state.startsAtOnce ? 'in_progress' : 'todo',
        product_slug: body.product_slug,
        priority: 'medium',
        type: 'feature',
        output_type: body?.output_type || 'code',
        own: reserved ? { state: 'with_you', tool: body.tool } : null,
        updated_at: new Date().toISOString(),
      };
      tasks.push(made);
      return json(201, { data: shown(made) });
    }
    const bridge = /^\/tasks\/(\d+)\/integrations\/(status|call)$/.exec(rest);
    if (bridge) {
      const held = tasks.find((t) => t.id === bridge[1]);
      if (held?.own?.state !== 'with_you') return refuse(403, 'TASK_NOT_HELD', 'Task not held.');
      const allowed = api.state.mcp?.[held.product_slug] || [];
      if (bridge[2] === 'status')
        return json(200, {
          data: {
            task_id: Number(held.id),
            enabled: true,
            connected: allowed.map((s) => ({ provider: s.slug, actions: s.actions.map((a) => a.name) })),
          },
        });
      if (!allowed.some((s) => s.slug === body.provider)) return refuse(422, 'NOT_CONNECTED', 'Server disconnected.');
      if (body.action === 'describe')
        return json(200, { data: { result: { actions: [{ name: 'echo', input_schema: { required: ['text'] } }] } } });
      if (body.action !== 'echo') return refuse(422, 'NOT_APPROVED', 'Tool not approved.');
      return json(200, { data: { result: { untrusted_content: [{ text: body.input.text }] } } });
    }
    const match = /^\/tasks\/(\d+)(?:\/(take|hand-back|give-back|report|decide))?$/.exec(rest);
    const task = match && tasks.find((t) => t.id === match[1]);
    if (!match || !task) return refuse(404, 'NOT_FOUND', 'Task not found');
    if (req.method === 'GET' && match[2] === 'report')
      return json(200, {
        data: {
          task_id: Number(task.id),
          title: task.title,
          status: task.status,
          product_slug: 'harbor-cafe',
          pr_url: 'https://github.com/Orkosi/harbor-cafe/pull/7',
          resolution: null,
          completed_at: null,
          markdown: `# ${task.title}\n\nThe **opening hours** are on the home page.\n\n- A heading\n- Readable on a phone\n`,
        },
      });
    // the person's answer to a task that waits (backend/routes/public-api/task-decisions.js)
    if (req.method === 'POST' && match[2] === 'decide') {
      const said = { task_id: Number(task.id), decision: body.decision };
      if (!['approve', 'reject', 'answer'].includes(body.decision)) return refuse(400, 'VALIDATION_ERROR', 'decision is required');
      if (body.decision !== 'reject' && task.held_for_credits)
        return json(200, {
          data: {
            ...said,
            status: task.status,
            resumed: false,
            refused: true,
            reason: `This task waits for credits, not for an answer: the workspace needs ${task.needed_credits} more credits. It continues by itself once they are added.`,
          },
        });
      if (body.decision === 'answer') {
        if (!String(body.answer || body.option_id || '').trim()) return refuse(400, 'VALIDATION_ERROR', 'answer or option_id is required');
        if (task.status !== 'waiting_for_user') return json(200, { data: { ...said, status: task.status, comment_id: 9, resumed: false } });
        task.status = 'todo';
        task.waiting_for_user_question = null;
        task.waiting_for_user_options = null;
        return json(200, { data: { ...said, status: 'todo', comment_id: 9, resumed: true } });
      }
      if (!['pending_approval', 'on_hold', 'waiting_for_user'].includes(task.status))
        return refuse(
          409,
          'NOT_WAITING',
          `Task ${task.id} is ${task.status}: nothing to ${body.decision} (no pending approval, not waiting for a decision)`,
        );
      task.status = body.decision === 'approve' ? 'todo' : 'cancelled';
      return json(200, {
        data: { ...said, status: task.status, ...(body.decision === 'reject' ? { cancelled: true, refunded: false } : {}) },
      });
    }
    const branch = `own/task-${task.id}`;
    if (req.method === 'GET' && !match[2]) return json(200, { data: shown(task) });
    if (req.method === 'POST' && match[2] === 'take') {
      // a product its owner never opened to their own coding tool (backend/lib/tasks/own-build.js `switch_off`)
      if (api.state.ownToolAsked && !api.state.bsOwnTool)
        return refuse(
          403,
          'OWN_BUILD_SWITCH_OFF',
          'Turn on “Build with my own coding tool” for this product first, on its Code page. Then take the task again.',
        );
      // (a task Orkosi's builder claims in the moment before its owner asks: a run names it in `claimedFirst`)
      if (api.state.claimedFirst === task.id && task.status === 'todo') {
        api.state.claimedFirst = null;
        task.status = 'in_progress';
      }
      if (task.heldTakes > 0) {
        task.heldTakes -= 1;
        if (!task.heldTakes) setTimeout(() => (task.status = 'backlog'), 200); // the builder lets go: parked
        return refuse(409, 'OWN_BUILD_RUNNING', 'Orkosi is working on this task now. Pause it first, then take it.');
      }
      if (task.status === 'in_progress')
        return refuse(409, 'OWN_BUILD_RUNNING', 'Orkosi is working on this task now. Pause it first, then take it.');
      if (!['backlog', 'todo', 'fix_needed', 'on_hold'].includes(task.status))
        return refuse(409, 'OWN_BUILD_FINISHED', 'This task is finished.');
      const again = Boolean(task.own);
      task.status = 'on_hold';
      task.own = { state: 'with_you', tool: body.tool || 'your own coding tool' };
      return json(200, {
        data: {
          task_id: Number(task.id),
          status: 'on_hold',
          again,
          built_by: { state: 'with_you', tool: task.own.tool },
          task: {
            id: Number(task.id),
            title: task.title,
            description: task.description,
            acceptance: 'The home page shows the opening hours.',
            checklist: ['The section has a heading', 'The hours are readable on a phone'],
            sent_back_because: task.sentBack || null,
          },
          repository: { full_name: 'Orkosi/harbor-cafe', clone_url: bare },
          branches: { start_from: 'dev', push_to: branch, never_push_to: ['dev', 'main'] },
          rules: ['Push only the branch named in push_to.', 'Never put a key, a password or a token in a commit.'],
          // what Orkosi's own builder is told of the product (brief.js): the seeded task has it, a new task none
          ...(task.id === '501' ? { brief: BRIEF_501 } : {}),
        },
      });
    }
    if (req.method === 'POST' && match[2] === 'hand-back') {
      if (!task.own) return refuse(409, 'OWN_BUILD_NOT_TAKEN', 'This task was not taken.');
      let commit;
      try {
        commit = git(bare, 'rev-parse', `refs/heads/${branch}`);
      } catch {
        return refuse(
          409,
          'OWN_BUILD_NO_BRANCH',
          `There is no branch ${branch} in the repository yet. Push your work to it, then hand the task back.`,
        );
      }
      const ahead = Number(git(bare, 'rev-list', '--count', `dev..${branch}`));
      if (!ahead) return refuse(409, 'OWN_BUILD_NOTHING_NEW', `Your branch ${branch} changes nothing compared with dev.`);
      // Orkosi keeps a copy of what was handed back on the task's own branch (a commit of its own, the same
      // files), and a later hand-back is only taken when the person's branch holds that copy
      const kept = `task/${task.id}`;
      const keptAt = (() => {
        try {
          return git(bare, 'rev-parse', '--verify', '--quiet', `refs/heads/${kept}`);
        } catch {
          return '';
        }
      })();
      if (keptAt && Number(git(bare, 'rev-list', '--count', `${branch}..${kept}`)) > 0)
        return refuse(
          409,
          'OWN_BUILD_BEHIND_TASK_BRANCH',
          `Your branch ${branch} does not hold the work already on ${kept}. Merge ${kept} into it, push, then hand the task back.`,
        );
      const copy = git(
        bare,
        '-c',
        'user.name=Orkosi',
        '-c',
        'user.email=orkosi@example.test',
        'commit-tree',
        `${branch}^{tree}`,
        '-p',
        keptAt || git(bare, 'rev-parse', 'refs/heads/dev'),
        '-m',
        `task ${task.id}: the copy Orkosi reviews`,
      );
      git(bare, 'update-ref', `refs/heads/${kept}`, copy);
      task.status = 'review';
      task.own = { ...task.own, state: 'handed_back', notes: body.notes || null };
      return json(200, {
        data: {
          task_id: Number(task.id),
          status: 'review',
          commit,
          branch: `task/${task.id}`,
          commits_ahead: ahead,
          built_by: { state: 'handed_back', tool: task.own.tool },
        },
      });
    }
    if (req.method === 'POST' && match[2] === 'give-back') {
      task.status = 'todo';
      task.own = { ...(task.own || {}), state: 'given_to_orkosi' };
      return json(200, { data: { task_id: Number(task.id), status: 'todo', built_by: { state: 'given_to_orkosi' } } });
    }
    return refuse(404, 'NOT_FOUND', 'Not found');
  });

  // ── the live sockets (stand-in-sockets.mjs): what the real service pushes, pushed here when a run says so ──────
  const homeTasks = () => (Array.isArray(api.state.homeTasks) ? api.state.homeTasks : []);
  const feedOf = () => ({
    active: homeTasks()
      .filter((t) => ['todo', 'queued', 'in_progress', 'review'].includes(t.status))
      .map((t) => ({ id: Number(t.id), title: t.title, status: t.status, step: t.current_step || null, updated_at: t.updated_at })),
    counts: Object.fromEntries(
      ['todo', 'in_progress', 'review', 'done', 'failed'].map((s) => [s, homeTasks().filter((t) => t.status === s).length]),
    ),
  });
  const unreadOf = () => (Array.isArray(api.state.noticeHistory) ? api.state.noticeHistory.filter((n) => !n.read).length : 0);
  const sockets = attachSockets(server, {
    identity: (token) => (sessions.has(token) ? { userId: ME.id, tenant: pairs.get(token)?.tenant || ORG } : null),
    snapshot: feedOf,
    unread: unreadOf,
  });
  const live = Object.assign(sockets, {
    /** A task of the workspace moved (its row in `api.state.homeTasks` already changed): said as the service says it. */
    taskMoved(task, tenant = ORG) {
      const status = { type: 'live_status', kind: 'task', id: Number(task.id), status: task.status };
      return (
        sockets.push('/ws', status, { tenant }) +
        sockets.push(`/ws/tasks/${tenant}`, { type: 'task_feed', data: feedOf(), timestamp: new Date().toISOString() }, { tenant })
      );
    },
    /** A notice for the person (its row already in `api.state.noticeHistory`). */
    notify(row, tenant = ORG) {
      return (
        sockets.push('/ws', { type: 'notification', data: row }, { tenant, userId: ME.id }) +
        sockets.push('/ws', { type: 'notification:unread_count', count: unreadOf() }, { tenant, userId: ME.id })
      );
    },
    /** A message in one of the person's conversations (already in `api.state.accountSaid`). */
    message(conversationId, message, tenant = ORG) {
      return sockets.push('/ws/messaging', { type: 'message', conversation_id: conversationId, message }, { tenant, userId: ME.id });
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://localhost:${server.address().port}`;
  return {
    origin,
    key: KEY,
    bare,
    calls,
    tasks,
    asked,
    missing,
    api,
    sessions,
    expireLogin() {
      sessions.clear();
      refreshes.clear();
    },
    keys,
    live,
    close: () =>
      new Promise((resolve) => {
        for (const one of sockets.sockets()) one.cut();
        server.close(resolve);
      }),
  };
}
