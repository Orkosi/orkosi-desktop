'use strict';

/**
 * r2-host-database.test.js — the pure part of the Database page's table list (screens/hosting/r2-host-database.js):
 * the rows a table is said to have, the rows of the whole schema said honestly, the share of the size each takes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-database.js');

test('the rows of a table: counted, estimated, not counted yet, nothing for a view', async () => {
  const { tableRowsLabel } = await load();
  assert.equal(tableRowsLabel({ row_count: 1 }), '1 row');
  assert.equal(tableRowsLabel({ row_count: 1204 }), '1,204 rows');
  assert.equal(tableRowsLabel({ row_count: 0 }), '0 rows');
  assert.equal(tableRowsLabel({ row_count: null, estimated_rows: 1200000 }), '~1.2M rows');
  assert.equal(tableRowsLabel({ row_count: null, estimated_rows: 0 }), 'not counted yet');
  assert.equal(tableRowsLabel({ row_count: null, estimated_rows: null, kind: 'view' }), '');
  assert.equal(tableRowsLabel({}), 'not counted yet');
});

test('the rows of the whole schema are never a 0 nobody counted', async () => {
  const { rowsSummary } = await load();
  const none = rowsSummary([{ table_name: 'a' }, { table_name: 'v', kind: 'view' }]);
  assert.equal(none.value, 'Not counted yet');
  assert.equal(none.uncounted, 1);
  const some = rowsSummary([
    { table_name: 'a', row_count: 318 },
    { table_name: 'b', row_count: null, estimated_rows: 5000 },
    { table_name: 'c' },
    { table_name: 'v', kind: 'view' },
  ]);
  assert.equal(some.value, '~5,318');
  assert.equal(some.hint, '1 table estimated · 1 not counted yet');
  const all = rowsSummary([
    { table_name: 'a', row_count: 3 },
    { table_name: 'b', row_count: 4 },
  ]);
  assert.equal(all.value, '7');
  assert.equal(all.hint, 'Every table counted');
  assert.equal(rowsSummary([]).value, 'Not counted yet');
});

test('the share of the size each table takes, largest first', async () => {
  const { tableSizes, bySize } = await load();
  const tables = [
    { table_name: 'small', total_bytes: 100 },
    { table_name: 'big', total_bytes: 300 },
    { table_name: 'none', total_bytes: null },
  ];
  const sizes = tableSizes(tables);
  assert.equal(sizes.whole, 400);
  assert.equal(sizes.largest, 300);
  assert.equal(sizes.shares.get('big'), 0.75);
  assert.equal(sizes.shares.get('none'), 0);
  assert.deepEqual(
    bySize(tables).map((t) => t.table_name),
    ['big', 'small', 'none'],
  );
  assert.equal(tableSizes([]).whole, 0);
  assert.equal(tableSizes([{ table_name: 'x' }]).shares.get('x'), 0);
});

test("the note of encrypted columns reads the server's { columns, readable }, never its keys", async () => {
  const { encryptedNote } = await load();
  assert.equal(encryptedNote(undefined), '');
  assert.equal(encryptedNote({ columns: [], readable: false }), '');
  const stored = encryptedNote({ columns: ['email', 'phone'], readable: false });
  assert.match(stored, /^Stored encrypted and shown as stored \("enc:…"\): email, phone\./);
  assert.ok(!/columns, readable/.test(stored), 'the keys of the answer are not read as column names');
  assert.match(encryptedNote({ columns: ['email'], readable: true }), /shown here in clear, as under Leads: email\./);
  assert.match(encryptedNote(['email']), /shown as stored/);
  assert.match(encryptedNote([{ column: 'phone' }]), /: phone\./);
});
