'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') || {};
const { buildLedger } = require('../src/main/build-ledger');

test('a failed attempt is consumed across restarts and stale workers cannot publish', { skip: !DatabaseSync }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'private.db');
  const first = new DatabaseSync(file);
  const old = buildLedger(first)('one');
  await assert.rejects(
    old.run('attempt', () => {
      throw Error('interrupted');
    }),
    /interrupted/,
  );
  first.close();
  const db = new DatabaseSync(file);
  const other = new DatabaseSync(file);
  try {
    const open = buildLedger(db);
    const worker = open('one');
    const unreachable = () => assert.fail('replayed');
    await assert.rejects(worker.run('attempt', unreachable), /replay/);
    const gate = Promise.withResolvers();
    const running = worker.run('next', () => gate.promise);
    const newer = buildLedger(other)('one');
    worker.close();
    await assert.rejects(worker.run('after', unreachable), /revoked/);
    await assert.rejects(newer.run('next', unreachable), /replay/);
    gate.resolve('stale');
    await assert.rejects(running, /revoked/);
    assert.equal(db.prepare("SELECT output FROM build_claims WHERE operation='next'").get().output, null);
    assert.equal(await newer.run('after', () => 'fresh'), 'fresh');
    newer.close();
    await assert.rejects(newer.run('closed', unreachable), /revoked/);
    assert.equal(await open('two').run('attempt', () => 'independent'), 'independent');
  } finally {
    db.close();
    other.close();
  }
});
