const test = require('node:test');
const assert = require('node:assert/strict');

/** A clock and timers a test turns by hand. */
function clock() {
  let at = 0;
  const due = new Map();
  let n = 0;
  return {
    now: () => at,
    timer: (fn, ms) => {
      n += 1;
      due.set(n, { fn, when: at + ms });
      return n;
    },
    untimer: (id) => due.delete(id),
    pass(ms) {
      at += ms;
      for (const [id, t] of [...due]) {
        if (t.when > at) continue;
        due.delete(id);
        t.fn();
      }
    },
    pending: () => due.size,
  };
}

async function box() {
  const { createNoticeBox } = await import('../src/renderer/src/toasts.js');
  const time = clock();
  const seen = [];
  const notices = createNoticeBox((list) => seen.push(list.map((x) => `${x.kind}:${x.message}`)), time);
  return { notices, time, seen, words: () => notices.list().map((x) => x.message) };
}

test('notices: the same words once, at most two, the oldest leaves', async () => {
  const { notices, words } = await box();
  const first = notices.show('Sent to Claude Code.', 'ok');
  assert.equal(notices.show('Sent to Claude Code.', 'ok'), first, 'the same words again are the notice already shown');
  assert.deepEqual(words(), ['Sent to Claude Code.']);
  notices.show('The pull request is open.', 'ok');
  notices.show('feat/hours is merged into main.', 'ok');
  assert.deepEqual(words(), ['The pull request is open.', 'feat/hours is merged into main.'], 'the third pushes the oldest out');
  // the same words as a refusal are another notice: they are not the same thing said
  notices.show('The pull request is open.');
  assert.deepEqual(words(), ['feat/hours is merged into main.', 'The pull request is open.']);
});

test('notices: a confirmation lives 4 s, a refusal 7 s, the same words again start the life over', async () => {
  const { notices, time, words } = await box();
  notices.show('Saved.', 'ok');
  time.pass(500);
  notices.show('It could not be read.');
  time.pass(2500);
  notices.show('Saved.', 'ok'); // said again at 3 s: lives on from now
  time.pass(1500);
  assert.deepEqual(words(), ['Saved.', 'It could not be read.'], 'the confirmation said again at 3 s is still there at 4.5 s');
  time.pass(2600);
  assert.deepEqual(words(), ['It could not be read.'], 'the confirmation left 4 s after it was said again');
  time.pass(500);
  assert.deepEqual(words(), [], 'the refusal left 7 s after it was shown');
  assert.equal(time.pending(), 0, 'nothing is left ticking');
});

test('notices: closing one, and one pushed out, leave nothing ticking', async () => {
  const { notices, time, words, seen } = await box();
  const a = notices.show('One.');
  notices.show('Two.');
  notices.show('Three.');
  assert.deepEqual(words(), ['Two.', 'Three.']);
  assert.equal(time.pending(), 2, 'the timer of the one pushed out is gone');
  notices.close(a);
  assert.equal(seen.length, 3, 'closing a notice that is not there says nothing');
  notices.close(notices.list()[0].id);
  assert.deepEqual(words(), ['Three.']);
  assert.equal(time.pending(), 1);
});

test('notices: a change of page takes the notices of the page left, not the one born with the move', async () => {
  const { notices, time, words } = await box();
  notices.show('Old news.', 'ok');
  time.pass(1200);
  notices.show('Handed back.', 'ok');
  time.pass(200);
  notices.moved();
  assert.deepEqual(words(), ['Handed back.']);
  assert.equal(time.pending(), 1);
  time.pass(1000);
  notices.moved();
  assert.deepEqual(words(), []);
  const before = time.pending();
  notices.moved();
  assert.equal(time.pending(), before, 'a move with nothing to take changes nothing');
});
