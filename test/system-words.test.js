const test = require('node:test');
const assert = require('node:assert/strict');

test('the system is named as a person says it', async () => {
  const { systemName } = await import('../src/renderer/src/system-words.js');
  assert.equal(systemName('darwin'), 'macOS');
  assert.equal(systemName('win32'), 'Windows');
  assert.equal(systemName('linux'), 'Linux');
  assert.equal(systemName('freebsd'), 'freebsd', 'one the app does not know is said as it is');
  assert.equal(systemName(undefined), '');
});
