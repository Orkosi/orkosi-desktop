'use strict';

/**
 * r2-host-deploy.test.js — the pure part of a deployment as a timeline (screens/hosting/r2-host-deploy.js): the steps
 * and where one stands, the sentence of a queued one, who published and on which rule, the one line of a failed
 * build, the instant or rebuilt rollback, the recent versions of production.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-deploy.js');

test('the steps of a deployment and where it stands', async () => {
  const { deploymentSteps } = await load();
  const building = deploymentSteps({ status: 'building', trigger: 'push' });
  assert.deepEqual(
    building.steps.map((s) => `${s.label}:${s.state}`),
    ['Queued:done', 'Build:now', 'Push:todo', 'Roll out:todo', 'Verify:todo', 'Live:todo'],
  );
  assert.equal(building.moving, true);
  assert.equal(building.end, '');
  const live = deploymentSteps({ status: 'live' });
  assert.ok(live.steps.every((s) => s.state === 'done'));
  assert.equal(live.moving, false);
  const replaced = deploymentSteps({ status: 'superseded' });
  assert.ok(replaced.steps.every((s) => s.state === 'done'));
  // a promote uses the saved image: "Image" in place of Build, no Push; a reset also copies the database
  assert.deepEqual(
    deploymentSteps({ status: 'deploying', trigger: 'promote' }).steps.map((s) => s.label),
    ['Queued', 'Image', 'Roll out', 'Verify', 'Live'],
  );
  assert.equal(deploymentSteps({ status: 'queued', trigger: 'reset' }).steps[1].label, 'Image + DB');
  // one that ended badly: the steps it passed stay done, the strip ends with its word
  const failed = deploymentSteps({ status: 'failed' });
  assert.equal(failed.end, 'Failed');
  assert.equal(failed.moving, false);
  assert.equal(failed.steps[0].state, 'failed');
  assert.equal(deploymentSteps({ status: 'rolled_back' }).end, 'Rolled back');
  assert.equal(deploymentSteps({ status: 'cancelled' }).end, 'Cancelled');
});

test('what a queued deployment waits for', async () => {
  const { queueWaitWords } = await load();
  assert.equal(queueWaitWords(null), '');
  assert.equal(queueWaitWords('x'), '');
  const since = new Date(Date.now() - 3 * 60000).toISOString();
  const words = queueWaitWords({ since, state: 'in_line', ahead: 2 });
  assert.match(words, /^Waiting to be built since .+ \(3 min ago\)\. 2 builds are ahead of it\. This line updates by itself\.$/);
  assert.match(queueWaitWords({ state: 'in_line', ahead: 0 }), /^Waiting to be built\. It is next in line\./);
  assert.match(queueWaitWords({ state: 'in_line', ahead: 1 }), /1 build is ahead of it/);
  assert.match(queueWaitWords({ state: 'not_taken' }), /no builder has taken it yet/);
  assert.match(queueWaitWords({ state: 'behind_own' }), /An earlier change of this copy is being built now/);
  assert.match(queueWaitWords({ state: 'unknown' }), /The builders are busy/);
});

test('who published, and on which rule', async () => {
  const { publishedBy } = await load();
  assert.equal(publishedBy({ trigger: 'push', started_by: 4, started_by_name: 'Ana' }), '');
  assert.equal(publishedBy({ trigger: 'promote', started_by: 4, started_by_name: ' Ana ' }), 'Published by Ana');
  assert.equal(publishedBy({ trigger: 'promote', started_by: 4 }), 'Published by a person');
  assert.equal(
    publishedBy({ trigger: 'promote', started_by: null, started_by_rule: 'standing-order' }),
    'Published by itself: your standing order',
  );
  assert.equal(
    publishedBy({ trigger: 'promote', started_by: null, started_by_rule: 'trial-plan' }),
    'Published by itself: your plan has no review step',
  );
  assert.equal(
    publishedBy({ trigger: 'promote', started_by: null, started_by_actor: 'template-recall' }),
    'Published by itself: a template repair',
  );
  assert.equal(publishedBy({ trigger: 'promote', started_by: null }), 'Published by itself');
});

test('the one line of a failed build', async () => {
  const { errorLine } = await load();
  assert.equal(errorLine(null), '');
  const out = [
    'Command failed: docker build --no-cache .',
    '#12 0.412 npm warn deprecated x',
    '#27 0.630 [apply-brand] brand.json is invalid: colours.primary',
    '#27 ERROR: process exited with exit code 1',
  ].join('\n');
  assert.equal(errorLine(out), 'ERROR: process exited with exit code 1');
  assert.equal(errorLine('Just a note\nAnother'), 'Just a note');
  assert.equal(errorLine('----\nthe image could not be pulled: denied'), 'the image could not be pulled: denied');
});

test('an instant rollback is said as such, and the recent versions of production', async () => {
  const { rollbackHint, rollbackHow, recentVersions, recentLine } = await load();
  assert.match(rollbackHint({ instant_rollback: true }), /under a minute/);
  assert.match(rollbackHint({ instant_rollback: false }), /when we still have it/);
  assert.match(rollbackHow({ instant_rollback: true }), /nothing is built again/);
  assert.match(rollbackHow({}), /built again from the same code/);
  const rows = [
    { id: 9, redeployable: true },
    { id: 8, redeployable: false },
    { id: 7, redeployable: true },
    { id: 6, redeployable: true },
    { id: 5, redeployable: true },
    { id: 4, redeployable: true },
    { id: 3, redeployable: true },
  ];
  const recent = recentVersions(rows, '7');
  assert.deepEqual(
    recent.map((d) => d.id),
    [9, 7, 6, 5, 4],
  );
  assert.deepEqual(
    recent.map((d) => d.live),
    [false, true, false, false, false],
  );
  assert.equal(recentVersions(rows, null)[0].live, false);
  assert.match(recentLine(1), /nothing to roll back to yet/);
  assert.equal(recentLine(5), 'Roll back to any of the last 5 in one press.');
});
