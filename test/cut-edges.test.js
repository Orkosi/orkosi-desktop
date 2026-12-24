const test = require('node:test');
const assert = require('node:assert/strict');

test('the bar marks the edge its list runs under, and only that one', async () => {
  const { cutEdges, cutClass } = await import('../src/renderer/src/cut-edges.js');
  const fits = { scrollTop: 0, scrollHeight: 400, clientHeight: 400 };
  assert.deepEqual(cutEdges(fits), { top: false, bottom: false });
  assert.equal(cutClass(cutEdges(fits)), '');
  const atTop = { scrollTop: 0, scrollHeight: 900, clientHeight: 400 };
  assert.deepEqual(cutEdges(atTop), { top: false, bottom: true });
  assert.equal(cutClass(cutEdges(atTop)), 'cut-bottom');
  const inside = { scrollTop: 200, scrollHeight: 900, clientHeight: 400 };
  assert.equal(cutClass(cutEdges(inside)), 'cut-top cut-bottom');
  const atFoot = { scrollTop: 500, scrollHeight: 900, clientHeight: 400 };
  assert.equal(cutClass(cutEdges(atFoot)), 'cut-top');
  // a fraction of a pixel (a zoomed window) is no edge
  assert.equal(cutClass(cutEdges({ scrollTop: 499.5, scrollHeight: 900, clientHeight: 400 })), 'cut-top');
});
