/** _reports.js — the words of a problem report: where it stands, how bad it is, what happened to it. */
export const SEVERITIES = [
  { value: 'critical', label: "Critical: can't use the app" },
  { value: 'major', label: 'Major: a feature is broken' },
  { value: 'minor', label: 'Minor: a visual glitch' },
];
const STATES = {
  in_progress: ['Being fixed', 'warn'],
  fix_deployed: ['Fixed', 'ok'],
  pending_verify: ['Fixed', 'ok'],
  verified_fixed: ['Fixed', 'ok'],
  duplicate: ['Already reported', 'muted'],
  reopened: ['Reopened', 'warn'],
  wont_fix: ['Not planned', 'muted'],
  invalid: ['Not a bug', 'muted'],
  expired: ['Not filed', 'muted'],
};
export const stateOf = (status) => {
  const [label, tone] = STATES[status] || ['Report received', 'info'];
  return { label, tone };
};
/** A fix is live and its reporter has not said whether the problem is gone. */
export const asksToCheck = (report) => ['fix_deployed', 'pending_verify'].includes(report.status);
export const severityOf = (r) => SEVERITIES.find((s) => s.value === r.user_severity)?.label.split(':')[0] || '';

const HISTORY = {
  filed: 'Report received',
  status: 'Status changed',
  task_note: 'Update on the fix',
  replied: 'Reply from the team',
  reply: 'Reply from the team',
  reopened: 'You reopened the report',
  verified: 'You confirmed the fix',
  credits_granted: 'Credits awarded',
};
export const historyWords = (entry) =>
  entry.action === 'triaged'
    ? entry.actor === 'system'
      ? 'Read by an automatic check'
      : 'Researched by the team'
    : HISTORY[entry.action] || entry.status_label || 'Update';

/** What the form still misses, or ''. The server's own floor is twelve characters. */
export const missingOf = (form) =>
  !form.title.trim()
    ? 'Give the problem a short title.'
    : form.description.trim().length < 12
      ? 'Say what happened, in a sentence or two.'
      : '';

/** A report with pictures is filed in the words of one text: the parts of the form, each under its name. */
export const asOneText = (form) =>
  [
    form.title.trim(),
    form.description.trim(),
    form.steps.trim() && `Steps to reproduce:\n${form.steps.trim()}`,
    form.expected.trim() && `Expected: ${form.expected.trim()}`,
    form.actual.trim() && `What happened instead: ${form.actual.trim()}`,
    `How bad it is: ${SEVERITIES.find((s) => s.value === form.severity).label}`,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 4000);
