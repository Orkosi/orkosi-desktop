const assert = require('node:assert/strict');
const test = require('node:test');

test('a configured signing runner cannot silently ship a local seal or an unsigned Windows program', async () => {
  const { signingArgs } = await import('../scripts/release-signing.mjs');
  const mac = { ORKOSI_REQUIRE_MAC_SIGNING: 'true' };
  const win = { ORKOSI_REQUIRE_WIN_SIGNING: 'true' };
  assert.deepEqual(signingArgs('win', {}, {}, 'darwin'), []);
  assert.deepEqual(signingArgs('mac', {}, {}, 'darwin'), []);
  assert.deepEqual(signingArgs('linux', {}, win, 'linux'), []);
  assert.throws(() => signingArgs('mac', {}, mac), /Developer ID/);
  assert.throws(() => signingArgs('mac', { identity: {} }, mac), /notary/);
  assert.deepEqual(signingArgs('mac', { identity: {}, notary: true }, mac), []);
  assert.throws(() => signingArgs('win', {}, win, 'win32'), /WIN_CSC_LINK/);
  assert.throws(() => signingArgs('win', {}, { WIN_CSC_LINK: 'fixture' }, 'darwin'), /Windows runner/);
  assert.deepEqual(signingArgs('win', {}, { WIN_CSC_LINK: 'fixture' }, 'win32'), [
    '-c.win.signAndEditExecutable=true',
    '-c.forceCodeSigning=true',
  ]);
});
