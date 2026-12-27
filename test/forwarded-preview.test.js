'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadForwardedPreview } = require('../src/main/forwarded-preview');

const url = 'http://localhost:4132/';
const refused = { code: 'ERR_CONNECTION_REFUSED', url };

async function run({
  failure = refused,
  succeedsOn = Infinity,
  closed = false,
  navigating = false,
  address = url,
  forwarding = true,
} = {}) {
  const calls = [];
  const delays = [];
  const win = {
    async loadURL(target) {
      calls.push(target);
      if (calls.length < succeedsOn) throw Object.assign(new Error(), failure);
    },
    isDestroyed: () => closed,
    webContents: { isLoadingMainFrame: () => navigating, getURL: () => address },
  };
  await loadForwardedPreview(
    win,
    url,
    () => forwarding,
    async (ms) => delays.push(ms),
  );
  return { calls, delays };
}

test('a refused SSH preview retries that same address and stops once it opens', async () => {
  const { calls, delays } = await run({ succeedsOn: 3 });
  assert.deepEqual(calls, [url, url, url]);
  assert.equal(delays.length, 2);
  assert.deepEqual(await run({ succeedsOn: 1 }), { calls: [url], delays: [] });
});

test('preview retry ends if the window closes, navigation changes, or the tunnel is gone', async () => {
  for (const change of [{ closed: true }, { navigating: true }, { address: 'http://localhost:3214/' }, { forwarding: false }]) {
    assert.deepEqual((await run(change)).calls, [url]);
  }
});

test('a refused preview is bounded and never retries other errors or a redirect', async () => {
  const { calls, delays } = await run();
  assert.ok(calls.length > 1 && calls.length <= 6);
  assert.ok(delays.reduce((sum, n) => sum + n, 0) <= 5000);
  for (const failure of [
    { ...refused, code: 'ERR_ABORTED' },
    { ...refused, url: 'https://example.test/' },
  ]) {
    assert.deepEqual(await run({ failure }), { calls: [url], delays: [] });
  }
});
