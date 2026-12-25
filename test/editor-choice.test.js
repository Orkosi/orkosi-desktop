const test = require('node:test');
const assert = require('node:assert/strict');

const model = import('../src/renderer/src/orkosi/screens/product/editor-choice.js');

test('reuse a shared working branch only when this device chose it and it still exists', async () => {
  const { editChoice } = await model;
  const saved = { branch_mode: 'branch', working_branch: 'fall' };
  const names = ['preview', 'live', 'fall'];
  for (const local of [null, 'other']) {
    assert.deepEqual(editChoice('preview', 'live', saved, local, names), {
      single: false,
      direct: false,
      offered: 'fall',
      reuse: null,
    });
  }
  assert.equal(editChoice('preview', 'live', saved, 'fall', names).reuse, 'fall');
  assert.equal(editChoice('preview', 'live', saved, 'fall', []).reuse, null);
  assert.equal(editChoice('preview', 'live', { ...saved, branch_mode: 'ask' }, 'fall', names).reuse, null);
  assert.equal(editChoice('preview', 'live', { ...saved, branch_mode: 'direct' }, 'fall', names).direct, true);
});
test('a protected single branch never permits direct editing, even if direct is saved', async () => {
  const { editChoice, suggestBranch, validWorkingName } = await model;
  assert.equal(editChoice('live', 'live', { branch_mode: 'direct' }, null, ['live']).direct, false);
  for (const name of ['preview', 'live', '', '-bad', 'bad..name', 'bad name', 'path/', 'bad[ref']) {
    assert.equal(validWorkingName(name, 'preview', 'live'), false, name);
  }
  assert.equal(suggestBranch(new Date('2026-12-25T09:18:00Z')), 'edit/20261225-0918');
  assert.equal(validWorkingName(suggestBranch(), 'preview', 'live'), true);
});
