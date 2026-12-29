'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { compose } = require('../src/main/local-draft');
const { registerLocalDraft } = require('../src/main/local-draft-ipc');

test('local comparisons compute amounts from supplied inputs instead of copying a model total', async () => {
  const task = { output_type: 'report', title: 'Total and percentage change', description: 'March 24, April 18.' };
  const plan = { firstLabel: 'March', firstValue: 24, secondLabel: 'April', secondValue: 18, total: 900 };
  const result = await compose(task, async () => JSON.stringify(plan));
  assert.match(result, /24 \+ 18 = 42/);
  assert.match(result, /= -25%/);
  assert.doesNotMatch(result, /900/);
  await assert.rejects(
    compose(task, async () => JSON.stringify({ ...plan, firstValue: 200 })),
    /verified/,
  );
  const price = {
    output_type: 'report',
    title: 'Choose the cheaper quote',
    description: 'Six items. North 7 each plus 3 delivery. West 6 each plus 2 delivery.',
  };
  const data = {
    quantity: 6,
    quotes: [
      { label: 'North', unitPrice: 7, fixedDelivery: 3 },
      { label: 'West', unitPrice: 6, fixedDelivery: 2 },
    ],
  };
  const comparison = await compose(price, async () => JSON.stringify(data));
  assert.match(comparison, /Option West at 38/);
  assert.match(comparison, /45/);
});

test('local documents reject missing items, repeated names and formula cells', async () => {
  const task = { output_type: 'text', title: 'List two names', description: 'For an art gallery' };
  await assert.rejects(
    compose(task, async () => '1. Lake\n2. lake'),
    /verified/,
  );
  await assert.rejects(
    compose({ ...task, title: 'Exactly three sentences' }, async () => 'Just two. Still two.'),
    /verified/,
  );
  const csv = { ...task, title: 'CSV', output_type: 'data' };
  await assert.rejects(
    compose(csv, async () => 'title,total\nUnsafe,=1+1'),
    /verified/,
  );
  await assert.rejects(
    compose(csv, async () => 'title,total\nMissing'),
    /verified/,
  );
  assert.equal(await compose(csv, async () => '```csv\ntitle,total\nSafe,23\n```'), 'title,total\nSafe,23');
});

test('draft IPC reads the authenticated task and confines inference to loopback with no fallback or status mutation', async () => {
  const calls = {};
  let turn = 0;
  let signed = true;
  let saved;
  let send = 0;
  const session = {
    signedIn: () => signed,
    request: async (q) => {
      assert.deepEqual(q, { method: 'GET', path: '/tasks/21' });
      return { task: { id: 21, title: 'List two names', description: 'For a book club', output_type: 'text', privateNote: 'hidden' } };
    },
  };
  registerLocalDraft({
    handle: (key, cb) => {
      calls[key] = cb;
    },
    env: () => ({ id: 'dev' }),
    turn: () => turn,
    session,
    port: '12345',
    saveAs: async (name, bytes) => {
      saved = [name, bytes.toString()];
      return name;
    },
    fetch: async (url, opts) => {
      assert.equal(url, 'http://127.0.0.1:12345/v1/chat/completions');
      assert.equal(opts.redirect, 'error');
      assert.doesNotMatch(opts.body, /hidden/);
      if (++send === 2) turn++;
      return {
        ok: true,
        json: async () => ({ model: 'local/qwen-coder', choices: [{ finish_reason: 'stop', message: { content: '1. Quill\n2. Paper' } }] }),
      };
    },
  });
  assert.equal(calls['draft:available'](), true);
  await calls['draft:save'](21);
  assert.deepEqual(saved, ['draft-21.md', '1. Quill\n2. Paper']);
  saved = null;
  await assert.rejects(calls['draft:save'](21), /changed/);
  assert.equal(saved, null);
  signed = false;
  await assert.rejects(calls['draft:save'](21), /unavailable/);
  assert.equal(send, 2);
});

test('the packing layout accepts other items and materials and refuses invented supplies', async () => {
  const request = { output_type: 'report', title: 'How to pack a glass vase', description: 'Use bubble wrap, a box and tape.' };
  const item = { item: 'glass vase', padding: 'bubble wrap', container: 'box', fastener: 'tape' };
  const draft = await compose(request, async () => JSON.stringify(item));
  assert.match(draft, /glass vase/);
  assert.match(draft, /bubble wrap/);
  assert.doesNotMatch(draft, /paper/);
  await assert.rejects(
    compose(request, async () => JSON.stringify({ ...item, padding: 'foam' })),
    /verified/,
  );
});

test('draft IPC never contacts a server for a disabled port or non-document task', async () => {
  for (const [id, port] of [
    ['prod', '1234'],
    ['dev', 'http://example.invalid'],
    ['dev', '1234'],
  ]) {
    const handlers = {};
    const session = { signedIn: () => true, request: async () => ({ task: { id: 5, output_type: 'code' } }) };
    registerLocalDraft({
      handle: (k, v) => {
        handlers[k] = v;
      },
      env: () => ({ id }),
      turn: () => 0,
      port,
      session,
      fetch: () => assert.fail('unexpected inference'),
    });
    await assert.rejects(handlers['draft:save'](5), /unavailable|document task/);
  }
});

test('hand-back reopens a saved file, survives failed delivery and refuses changed or unrelated bytes', async (t) => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const root = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'document-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'draft-2.md');
  let product = 'books',
    submitted = 0;
  const session = {
    signedIn: () => true,
    request: async ({ method, body }) => {
      if (method === 'GET')
        return { id: 2, output_type: 'text', title: 'List two names', description: 'For a studio', product_slug: product };
      assert.equal(body.product, product);
      if (body.action === 'submit') {
        assert.equal(Buffer.from(body.bytes, 'base64').toString(), '1. Quill\n2. Paper');
        assert.equal(body.format, 'md');
        if (++submitted === 1) throw new Error('Offline');
        return { outputId: 7 };
      }
      return { reservation: 'book-ticket' };
    },
  };
  function restart() {
    const calls = {};
    registerLocalDraft({
      root,
      port: '12345',
      env: () => ({ id: 'custom', origin: 'http://127.0.0.1:19000' }),
      session,
      turn: () => 1,
      handle: (k, f) => {
        calls[k] = f;
      },
      saveAs: async (name, bytes) => {
        await fs.writeFile(file, bytes);
        return file;
      },
      fetch: async () => ({
        ok: true,
        json: async () => ({ model: 'local/qwen-coder', choices: [{ finish_reason: 'stop', message: { content: '1. Quill\n2. Paper' } }] }),
      }),
    });
    return calls;
  }
  await restart()['draft:reserve'](2);
  await assert.rejects(restart()['draft:submit'](2), /Offline/);
  product = 'other';
  await assert.rejects(restart()['draft:submit'](2), /missing/);
  product = 'books';
  assert.equal((await restart()['draft:submit'](2)).outputId, 7);
  await fs.appendFile(file, 'changed');
  await assert.rejects(restart()['draft:submit'](2), /changed/);
  assert.equal(submitted, 2);
});
