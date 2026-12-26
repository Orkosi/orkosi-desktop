/**
 * live-updates.e2e.mjs — the live connection to Orkosi, in the real app against the stand-in's sockets
 * (stand-in-sockets.mjs): a task that moves, a notice and a message show within a second, not at the next poll;
 * the connection comes back by itself after the service fell over; another workspace, or a sign-out, closes the
 * old sockets and shows nothing of the account before.
 *
 *   node --test test/e2e/live-updates.e2e.mjs          SCHEME=dark for the dark look, SHOTS=<dir> keeps the pictures
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';
import { ORG } from './api/core.mjs';

const QUAY = '6d6962ba-0000-4000-8000-00000000e2e1';
const SECOND = 1000;

/** Waits until `fn` answers true, or says what did not happen. */
async function until(fn, what, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Not within ${ms} ms: ${what}`);
}

async function start(t, name) {
  const run = await signedIn({ name });
  t.after(async () => {
    try {
      run.clean();
    } finally {
      await run.done();
    }
  });
  const s = run.shell;
  s.setDefaultTimeout(10000);
  const { live } = run.standIn;
  const bar = s.locator('.ok-place > .bar');
  /** The mark of the connection in the bar, with its words; a wait that fails says what the window showed instead. */
  const mark = (words) => {
    const found = bar.locator('.ok-live', { hasText: words });
    return {
      waitFor: (opts) =>
        found.waitFor(opts).catch(async (err) => {
          const seen = await s.evaluate(() => ({
            mark: document.querySelector('.ok-live')?.textContent || '(no mark)',
            bar: document.querySelector('.ok-place > .bar')?.textContent || '(no bar)',
          }));
          const state = await s.evaluate(() => window.desktop.invoke('live:state'));
          throw new Error(`${err.message}\nThe window showed: ${JSON.stringify({ ...seen, state: state.value })}`);
        }),
    };
  };
  // the three sockets of the signed-in person, for the workspace they act for
  const connected = (tenant) =>
    until(() => {
      const open = live.sockets();
      return open.length === 3 && open.every((one) => one.tenant === tenant && one.userId === '77');
    }, `three sockets of ${tenant}`);
  return { ...run, s, live, bar, mark, connected, state: run.standIn.api.state };
}

test('a task that moves, a notice and a message show within a second', { timeout: 120000 }, async (t) => {
  const { s, live, bar, mark, connected, state, open, asked, shot } = await start(t, 'live');
  await connected(ORG);
  assert.deepEqual(
    live
      .sockets()
      .map((one) => one.path)
      .sort(),
    ['/ws', '/ws/messaging', `/ws/tasks/${ORG}`],
  );
  // the session travels as the one subprotocol entry, never in the address
  assert.ok(live.sockets().every((one) => /^st_access_\d+$/.test(one.token)));
  // the mark in the bar of every screen of Orkosi says the connection is up
  const tasks = await open('g-home', 'tasks');
  await mark('Live').waitFor();

  // ── a task moves: its row changes at once, read once, from the event (the timer reads at 20 s, and not now) ──
  const row = tasks.locator('tr', { hasText: 'A page for private events by the water' });
  await row.locator('.ok-badge', { hasText: 'Running' }).waitFor();
  await shot('live-tasks');
  asked();
  const moved = state.homeTasks.find((task) => task.id === '505');
  moved.status = 'done';
  moved.completed_at = new Date().toISOString();
  let from = Date.now();
  assert.equal(live.taskMoved(moved), 2, 'the change reached the general socket and the tasks socket');
  await row.locator('.ok-badge', { hasText: 'Live' }).waitFor({ timeout: SECOND });
  const tookTask = Date.now() - from;
  await until(() => asked().some((r) => r.startsWith('GET /customer/tasks/board')), 'the board read again', SECOND);
  await shot('live-task-moved');

  // ── a notice lands: the bell counts it at once ──────────────────────────────────────────────────────────────
  const bell = (n) => bar.getByRole('button', { name: `Notification inbox, ${n} unread, 1 awaiting an answer` });
  await bell(3).waitFor();
  const notice = { id: 99, title: 'The menu page is live', category: 'task', read: false, created_at: new Date().toISOString() };
  state.noticeHistory.unshift(notice);
  from = Date.now();
  assert.equal(live.notify(notice), 2);
  await bell(4).waitFor({ timeout: SECOND });
  const tookNotice = Date.now() - from;

  // ── a message arrives in a conversation with Orkosi: it is in the thread at once ────────────────────────────
  await s.locator('.ok-place .bar [aria-label="Orkosi chat"]').click();
  await s.getByText('Cafe schedule', { exact: true }).click();
  await s.getByLabel('Message', { exact: true }).waitFor();
  const [business] = state.sharedChats;
  const said = {
    id: '301',
    conversation_id: business.id,
    sender_type: 'assistant',
    content: 'The terrace opens at nine on Saturdays.',
    created_at: new Date().toISOString(),
  };
  (state.accountSaid[business.id] ||= []).push(said);
  from = Date.now();
  assert.equal(live.message(business.id, said), 1);
  await s.getByText('The terrace opens at nine on Saturdays.').waitFor({ timeout: SECOND });
  const tookMessage = Date.now() - from;
  await shot('live-chat');
  t.diagnostic(`shown after: task ${tookTask} ms, notice ${tookNotice} ms, message ${tookMessage} ms`);
  assert.ok(tookTask < SECOND && tookNotice < SECOND && tookMessage < SECOND);
});

test(
  'the service falls over: the mark says so, the connection comes back by itself, and changes show again',
  { timeout: 120000 },
  async (t) => {
    const { live, mark, connected, state, open, shot } = await start(t, 'live-again');
    await connected(ORG);
    const tasks = await open('g-home', 'tasks');
    await mark('Live').waitFor();

    live.down();
    await mark('Reconnecting').waitFor({ timeout: 5000 });
    await shot('live-reconnecting');
    // it keeps trying while the service is down (1 s, 2 s, 4 s …), and is refused each time
    await until(() => live.refused >= 1, 'a try while down', 10000);
    live.up();
    await connected(ORG);
    await mark('Live').waitFor({ timeout: 5000 });
    assert.ok(live.closed.filter((c) => c.by === 'server').length >= 3, 'the first sockets were the ones the service cut');

    // what changes after the connection came back shows at once again
    const row = tasks.locator('tr', { hasText: 'Add opening hours to the home page' });
    await row.locator('.ok-badge', { hasText: 'Parked' }).waitFor();
    const task = state.homeTasks.find((one) => one.id === '501');
    task.status = 'in_progress';
    const from = Date.now();
    assert.equal(live.taskMoved(task), 2);
    await row.locator('.ok-badge', { hasText: 'Running' }).waitFor({ timeout: SECOND });
    t.diagnostic(`shown after the reconnect: ${Date.now() - from} ms`);
    await shot('live-after-reconnect');
  },
);

test(
  'another workspace, then a sign-out: the old sockets close and nothing of the account before is shown',
  { timeout: 120000 },
  async (t) => {
    const { s, live, mark, connected, shot, asked, open } = await start(t, 'live-switch');
    await connected(ORG);
    await open('g-home', 'dashboard');
    await mark('Live').waitFor();
    const before = live.sockets();

    await s.locator('.nav-account').click();
    await s.getByRole('menuitemradio', { name: 'Quay Street' }).click();
    await s.waitForSelector('.nav-account:has-text("Quay Street")');
    await connected(QUAY);
    // the sockets of Harbor were closed by the app itself, all three, and a frame to one of them goes nowhere
    assert.ok(
      before.every((one) => one.closed && one.by === 'client'),
      'the old sockets were closed by the app',
    );
    assert.equal(live.closed.filter((c) => c.tenant === ORG && c.by === 'client').length, 3);
    assert.equal(before[0].send({ type: 'notification', data: { id: 1, title: 'Of Harbor' } }), false);
    await mark('Live').waitFor();
    // (the new sockets' first words, the snapshot and the unread count, have Quay's screens read once: let that pass)
    await new Promise((r) => setTimeout(r, 800));
    // a change of Harbor reaches no socket at all: nobody listens for that workspace any more, and nothing is read
    asked();
    assert.equal(live.push('/ws', { type: 'live_status', kind: 'task', id: 505, status: 'done' }, { tenant: ORG }), 0);
    assert.equal(live.push('/ws', { type: 'notification', data: { id: 2, title: 'Of Harbor' } }, { tenant: ORG, userId: '77' }), 0);
    assert.equal(live.push(`/ws/tasks/${ORG}`, { type: 'task_feed', data: { active: [], counts: {} } }, { tenant: ORG }), 0);
    await new Promise((r) => setTimeout(r, 600));
    assert.deepEqual(
      asked().filter((r) => /notifications|tasks/.test(r)),
      [],
      'nothing was read again for the workspace left behind',
    );
    await shot('live-other-workspace');

    // signing out closes every socket; nothing is opened for nobody
    await s.locator('.nav-account').click();
    await s.getByRole('menuitem', { name: 'Sign out' }).click();
    await s.waitForSelector('.signin');
    await until(() => live.sockets().length === 0, 'no socket after the sign-out', 5000);
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(live.sockets().length, 0, 'nothing reconnects for a person who signed out');
  },
);
