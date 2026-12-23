// what is asked before a task of a product is built with the person's own coding tool (OwnToolAsk.jsx)
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/own-tool-step.js');

test('own tool: one thing is asked at a time, in the order it is needed', async () => {
  const { ownToolStep } = await load();
  // nothing read, or a workspace that is not offered it: nothing to ask
  assert.equal(ownToolStep(null), 'closed');
  assert.equal(ownToolStep({ own_tool: false, own_tool_open: false, username: 'ana' }), 'closed');
  // no GitHub name: typed, or connected on GitHub's own page where the stage does it so
  assert.equal(ownToolStep({ own_tool: false, own_tool_open: true, username: null }, { connect: 'username' }), 'name');
  assert.equal(ownToolStep({ own_tool: false, own_tool_open: true, username: null }, null), 'name');
  assert.equal(ownToolStep({ own_tool: false, own_tool_open: true, username: null }, { connect: 'account' }), 'account');
  // the name is there: only the person's yes is missing
  assert.equal(ownToolStep({ own_tool: false, own_tool_open: true, username: 'ana' }, { connect: 'account' }), 'switch');
  // already said yes (even where it is offered to nobody new): the task is simply taken again
  assert.equal(ownToolStep({ own_tool: true, own_tool_open: false, username: 'ana' }), 'ready');
});
