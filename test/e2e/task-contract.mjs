// Optional local contract run. Load the real Express routers in a dedicated test process.
// Inject only synthetic identities and storage, never connect to a real service.
import { createRequire } from 'node:module';
import { once } from 'node:events';
import path from 'node:path';
import assert from 'node:assert/strict';

const tenant = '11111111-1111-4111-8111-111111111111';
export async function contract(root, t) {
  const require = createRequire(path.resolve(root, 'backend/app.js'));
  const express = require('express');
  const request = require('supertest');
  const state = { user: { id: 'fixture', role: 'owner', tenant_id: tenant }, calls: [], amount: 12.3 };
  const db = {
    async all(sql) {
      if (/FROM llm_calls WHERE task_id/.test(sql)) {
        if (!state.calls) throw Error('unread');
        // The current reader returns a window total. Older versions read one extra row instead.
        state.windowed = /AS call_count/i.test(sql);
        if (state.windowed) return state.calls.slice(0, 2000).map((call) => ({ ...structuredClone(call), call_count: state.calls.length }));
        return structuredClone(state.calls);
      }
      return [];
    },
    async get(sql, args) {
      if (/FROM task_cost_history (?:WHERE|h\b)/.test(sql)) {
        assert.match(sql, /tenant_id = \?/);
        if (args[1] !== tenant || state.amount === null) return null;
        return { task_id: 501, tenant_id: tenant, status: 'done', upfront_cents: 0, usage_cents: state.amount, refunded_cents: 0 };
      }
      if (/AS uncounted_calls FROM tasks WHERE/.test(sql) && sql.startsWith('SELECT tasks.tenant_id'))
        return { tenant_id: tenant, uncounted_calls: state.pending ? 1 : 0 };
      if (/FROM tasks WHERE id = \?/.test(sql)) {
        if (args[1] && args[1] !== tenant) return null;
        return { id: 501, title: 'Add opening hours to the home page', tenant_id: tenant, status: 'done', model_used: 'gpt-5' };
      }
      return null;
    },
    async run() {
      throw Error('no writes');
    },
  };
  function stub(file, exports) {
    const id = require.resolve(file);
    require.cache[id] = { id, filename: id, loaded: true, exports };
  }
  stub('./db/adapter', { getAdapter: () => db, getAdapterOrNull: () => db });
  stub('./lib/logger', { createLogger: () => new Proxy({}, { get: () => () => {} }) });
  stub('./middleware/auth', { requireAuth: (req, res, next) => (req.user ? next() : res.sendStatus(401)) });
  require('./lib/pricing-policy').getPricingPolicy = async () => ({ credits_per_usd: 100 });
  require('./lib/tier-models').peekTierModels = () => ({
    catalog: [
      { model_id: 'gpt-5', display_name: 'Test Five', vendor: 'OpenAI' },
      { model_id: 'claude-sonnet-5', display_name: 'Test Sonnet', vendor: 'Anthropic' },
    ],
  });
  const app = express();
  app.use((req, res, next) => {
    req.user = state.user;
    req.tenantId = state.user?.tenant_id;
    next();
  });
  for (const route of ['everything', 'credits', 'crud']) app.use('/api/tasks', require('./routes/tasks/' + route));
  app.use(require('./middleware/errorHandler').errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  // The Desktop session always asks for customer view, including on an administrator's account.
  // Read the administrative response separately for server-side attribution assertions only.
  const readAdmin = async (route) => {
    const response = await request(server).get('/api' + route);
    return { status: response.status, body: response.body };
  };
  const read = async (route) => {
    const response = await request(server)
      .get('/api' + route)
      .set('X-View-Mode', 'user');
    return { status: response.status, body: response.body };
  };
  return { read, readAdmin, state };
}
