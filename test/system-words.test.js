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

test('a shortcut is written the way the system writes one', async () => {
  const { keyWords, keyParts } = await import('../src/renderer/src/system-words.js');
  assert.equal(keyWords('CmdOrCtrl+Shift+U', 'darwin'), '⇧⌘U');
  assert.equal(keyWords('CmdOrCtrl+Alt+I', 'darwin'), '⌥⌘I');
  assert.equal(keyWords('Ctrl+Shift+Tab', 'darwin'), '⌃⇧⇥');
  assert.equal(keyWords('CmdOrCtrl+,', 'darwin'), '⌘,');
  assert.equal(keyWords('F5', 'darwin'), 'F5');
  assert.equal(keyWords('Alt+PageDown', 'darwin'), '⌥⇟');
  assert.equal(keyWords('CmdOrCtrl+Shift+U', 'win32'), 'Ctrl+Shift+U');
  assert.equal(keyWords('Ctrl+Shift+Tab', 'linux'), 'Ctrl+Shift+Tab');
  assert.equal(keyWords('Alt+PageDown', 'win32'), 'Alt+Page Down');
  assert.equal(keyWords('CmdOrCtrl+Alt+I', 'linux'), 'Ctrl+Alt+I');
  assert.equal(keyWords(null, 'darwin'), '');
  assert.equal(keyWords('', 'win32'), '');
  assert.deepEqual(
    keyParts('Shift+CmdOrCtrl+K', 'darwin'),
    ['⇧', '⌘', 'K'],
    'the held keys in the system’s order, whatever order they were written in',
  );
  assert.deepEqual(keyParts('Shift+CmdOrCtrl+K', 'win32'), ['Ctrl', 'Shift', 'K']);
});
