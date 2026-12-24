'use strict';

/**
 * r2-host-domains.test.js — the pure part of a connected domain's card (screens/hosting/r2-host-domains.js): the
 * steps named for what is being done with the state of each, and the state of every DNS record.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-domains.js');

const steps = [
  { key: 'dns_validation', label: 'Ownership verified', done: true },
  { key: 'certificate', label: 'SSL certificate', active: true },
  { key: 'mapping', label: 'Connected to hosting' },
  { key: 'dns_target', label: 'Domain points at Orkosi', active: true },
];

test('the steps are named for what is being done, each with its state; a failed domain stops at the first step not done', async () => {
  const { stepStates } = await load();
  assert.deepEqual(
    stepStates(steps).map((s) => [s.key, s.label, s.state, s.words]),
    [
      ['dns_validation', 'Ownership check', 'done', 'Done'],
      ['certificate', 'SSL certificate', 'active', 'In progress'],
      ['mapping', 'Connection to hosting', 'waiting', 'Waiting'],
      ['dns_target', 'Domain pointing at Orkosi', 'active', 'In progress'],
    ],
  );
  assert.deepEqual(
    stepStates(steps, true).map((s) => s.state),
    ['done', 'failed', 'waiting', 'waiting'],
    'a step after the one that failed waits, whatever the row says',
  );
  assert.deepEqual(stepStates([{ key: 'other', label: 'Something else', done: true }])[0].label, 'Something else');
  assert.deepEqual(stepStates(null), []);
});

test('the state of a DNS record, and which records are shown where Orkosi manages the DNS', async () => {
  const { recordState, recordsToShow, recordsSummary, certificateWords } = await load();
  assert.deepEqual(recordState({ status: 'ok' }), { state: 'found', words: 'Record found' });
  assert.deepEqual(recordState({ status: 'pending', managed: true }), { state: 'written', words: 'Written by Orkosi' });
  assert.deepEqual(recordState({ status: 'pending' }), { state: 'waiting', words: 'Waiting' });
  const records = [
    { type: 'TXT', status: 'ok' },
    { type: 'CNAME', status: 'pending', managed: true },
    { type: 'CNAME', status: 'pending' },
  ];
  assert.equal(recordsToShow(records, 'route53').length, 2, 'what Orkosi writes itself is not work to do');
  assert.equal(recordsToShow(records, 'external').length, 3);
  assert.equal(recordsSummary(records), '1 of 3 records found');
  assert.equal(recordsSummary([{ status: 'ok' }]), '1 of 1 record found');
  assert.equal(recordsSummary([]), '');
  assert.equal(certificateWords('provisioning'), 'Certificate being issued');
  assert.equal(certificateWords('failed'), 'Certificate failed');
  assert.equal(certificateWords('toString'), '');
});
