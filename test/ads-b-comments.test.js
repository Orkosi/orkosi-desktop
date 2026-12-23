// The words of the Comments tab (screens/ads/_comments-model.js), without the screen.
const test = require('node:test');
const assert = require('node:assert/strict');

const ago = () => '2 hours ago';

test('the answer of the summary is read into rows, totals, accounts and the guard, and the state follows', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_comments-model.js');
  const none = m.readSummary({ data: [], page: { total: 0 }, meta: { totals: {}, accounts: [], guard: null } });
  assert.equal(m.stateOf(none), 'no-account');
  const quiet = m.readSummary({ data: [], meta: { accounts: [{ id: 1, own: true }] } });
  assert.equal(m.stateOf(quiet), 'no-ads');
  const some = m.readSummary({ data: [{ id: 1 }], page: { total: 340 }, meta: { accounts: [{ id: 1 }] } });
  assert.equal(m.stateOf(some), 'data');
  assert.equal(some.total, 340);
  assert.equal(m.shownNote(200, 340), 'Showing the 200 ads with the latest comments, of 340.');
  assert.equal(m.shownNote(3, 3), null);
});

test('a row says why its comments cannot be read, and where that is put right', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_comments-model.js');
  assert.equal(m.problemOf({ connected: true }), null);
  const connect = m.problemOf({ connected: false, own_account: true, social_account: null, network: 'facebook' });
  assert.equal(connect.kind, 'connect');
  assert.match(connect.text, /^Connect this Page under Social/);
  assert.equal(connect.where, 'social');
  const again = m.problemOf({ connected: false, own_account: true, social_account: { name: 'Harbor Cafe' }, network: 'instagram' });
  assert.equal(again.kind, 'reconnect');
  assert.match(again.text, /Harbor Cafe stopped working/);
  const shared = m.problemOf({ connected: false, own_account: false, network: 'facebook' });
  assert.equal(shared.kind, 'shared');
  assert.equal(shared.where, 'accounts');
  assert.equal(
    m.countsText({ comments: 12, hidden: 1, last_comment_at: '2026-12-23T10:00:00Z' }, ago),
    '12 comments, 1 hidden, last one 2 hours ago',
  );
  assert.equal(m.countsText({ comments: 0, thread_id: '1' }, ago), 'No comments left to show');
  assert.equal(m.waitingText({ unanswered: 2 }), '2 waiting for an answer');
  assert.equal(m.waitingText({ unanswered: 0 }), null);
});

test('the note above the list, what a check found, and the guard in words', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_comments-model.js');
  assert.equal(
    m.notConnectedNote({ posts: 2, not_connected: 1 }),
    '1 ad post cannot be read: the Page or Instagram account it speaks as is not connected under Social.',
  );
  assert.match(m.notConnectedNote({ posts: 2, not_connected: 2 }), /cannot be read yet/);
  assert.equal(m.notConnectedNote({ posts: 2, not_connected: 0 }), null);
  assert.equal(m.refreshNote({ skipped: true }).text, 'Checked a moment ago. Try again in half a minute.');
  assert.equal(m.refreshNote({ accounts: [{ id: 1 }], running: 2, failed: 0 }).text, 'Checked. 2 running ad posts found.');
  assert.equal(m.refreshNote({ accounts: [{ id: 1 }], running: 0, failed: 1 }).tone, 'warn');
  assert.equal(
    m.lookedText(
      [
        { own: true, looked_at: '2026-12-23T10:00:00Z' },
        { own: false, looked_at: null },
      ],
      ago,
    ),
    'Last checked 2 hours ago',
  );
  assert.equal(m.lookedText([{ own: true, looked_at: null }], ago), '');
  const on = m.guardView({ available: true, enabled: true, scope: 'ads', days: 7, hidden: 3 });
  assert.deepEqual(on.badge, ['ok', 'On']);
  assert.match(on.lines[1], /^It hid 3 comments under ads in the last 7 days/);
  assert.equal(m.guardView({ available: true, enabled: false }).action, 'Turn on the comment guard');
  assert.equal(m.guardView(null).state, 'unknown');
});
