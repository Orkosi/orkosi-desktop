const test = require('node:test');
const assert = require('node:assert/strict');

test('words with backticks are cut into text and code, never shown with the backticks', async () => {
  const { codeSpans } = await import('../src/renderer/src/markdown-parts.js');
  assert.deepEqual(codeSpans('Open a terminal, run `claude` and sign in there.'), [
    { code: false, text: 'Open a terminal, run ' },
    { code: true, text: 'claude' },
    { code: false, text: ' and sign in there.' },
  ]);
  assert.deepEqual(codeSpans('`a` then `b`'), [
    { code: true, text: 'a' },
    { code: false, text: ' then ' },
    { code: true, text: 'b' },
  ]);
  assert.deepEqual(codeSpans('No code here'), [{ code: false, text: 'No code here' }]);
  assert.deepEqual(codeSpans(''), [{ code: false, text: '' }]);
  assert.deepEqual(codeSpans('a lone ` stays'), [{ code: false, text: 'a lone ` stays' }]);
  assert.deepEqual(codeSpans(undefined), [{ code: false, text: '' }]);
});
