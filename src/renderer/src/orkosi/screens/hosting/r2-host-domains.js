/**
 * r2-host-domains.js — the pure part of a connected domain's card, the website's rules (components/domains/
 * DomainSteps.jsx, DomainRecordsTable.jsx): the four steps of connecting a domain named for what is being done
 * (never its result) with the state of each in words, and the state of every DNS record the server lists. Nothing
 * is derived from the domain's name: the steps, the records and their statuses are the server's
 * (services/domains/domain-manager.js stepsFor, dns_records[].status). No React; tested in
 * test/r2-host-domains.test.js.
 */

/** The name of each step: what is being done, never its result. A step the server names otherwise keeps its label. */
export const STEP_NAMES = Object.freeze({
  dns_validation: 'Ownership check',
  certificate: 'SSL certificate',
  mapping: 'Connection to hosting',
  dns_target: 'Domain pointing at Orkosi',
});
export const STEP_STATE_WORDS = Object.freeze({ done: 'Done', active: 'In progress', waiting: 'Waiting', failed: 'Failed' });

/**
 * The state of every step. A domain whose connection failed marks the first step that is not done as failed: that is
 * where it stopped. A step after one that is not done is waiting, whatever the row says.
 * @param {Array<{ key: string, done?: boolean, active?: boolean, label?: string }>} steps
 * @param {boolean} failed the domain's status is `failed`
 * @returns {Array<{ key: string, label: string, state: 'done'|'active'|'waiting'|'failed', words: string }>}
 */
export function stepStates(steps, failed = false) {
  let stopped = false;
  return (Array.isArray(steps) ? steps : []).map((s) => {
    let state = 'waiting';
    if (s.done) state = 'done';
    else if (failed && !stopped) {
      state = 'failed';
      stopped = true;
    } else if (s.active && !failed) state = 'active';
    return { key: s.key, label: STEP_NAMES[s.key] || s.label || s.key, state, words: STEP_STATE_WORDS[state] };
  });
}

/**
 * The records to show: where Orkosi manages the DNS, the ones it writes itself are not listed as work to do.
 * @param {Array<object>} records @param {string|null|undefined} mode the domain's dns_mode
 */
export const recordsToShow = (records, mode) => (records || []).filter((r) => (mode === 'route53' ? !r.managed : true));

/**
 * The state of one record: `found` once the server saw it answer, `written` for one Orkosi writes itself, else
 * `waiting` for the person to create it.
 * @param {{ status?: string|null, managed?: boolean }} r
 * @returns {{ state: 'found'|'written'|'waiting', words: string }}
 */
export function recordState(r) {
  if (r?.status === 'ok') return { state: 'found', words: 'Record found' };
  if (r?.managed) return { state: 'written', words: 'Written by Orkosi' };
  return { state: 'waiting', words: 'Waiting' };
}

/** "2 of 3 records found", or '' with no record. */
export function recordsSummary(records) {
  const rows = records || [];
  if (!rows.length) return '';
  const found = rows.filter((r) => r.status === 'ok').length;
  return `${found} of ${rows.length} record${rows.length === 1 ? '' : 's'} found`;
}

/** The certificate's own state (ssl_status: pending → provisioning → active | failed), in words. */
const CERTIFICATE = {
  pending: 'Certificate not requested yet',
  provisioning: 'Certificate being issued',
  active: 'Certificate issued',
  failed: 'Certificate failed',
};
export const certificateWords = (status) => (Object.hasOwn(CERTIFICATE, status) ? CERTIFICATE[status] : '');
