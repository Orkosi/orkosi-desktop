/**
 * _rule-words.js: what a rule of the inbox says in plain words, and the empty form of each of its steps. The words
 * are the website's (pages/Marketing/inbox/rules).
 */
const TRIGGER = {
  comment_keyword: 'Someone comments on a post',
  dm_keyword: 'Someone sends a message with a keyword',
  dm_first_message: 'Someone writes to you for the first time',
  review_received: 'Someone leaves a review',
  missed_call: 'You miss a call',
};
const words = (id) => {
  const s = String(id || '').replace(/[_-]+/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const eventOf = (options, trigger) => (options?.business?.events || []).find((e) => e.trigger === trigger) || null;
export const triggerWords = (options, trigger) => TRIGGER[trigger] || eventOf(options, trigger)?.label || words(trigger);

export const MATCH = {
  word: 'has one of these words',
  contains: 'contains this text',
  exact: 'is exactly this',
  any: 'says anything',
};
export const COMPARE = {
  contains: 'contains',
  not_contains: 'does not contain',
  equals: 'is exactly',
  is_set: 'is filled in',
  is_empty: 'is empty',
  gte: 'is at least',
  lte: 'is at most',
};
export const RUN = {
  running: ['Running', 'info'],
  waiting: ['Waiting for the next step', 'warn'],
  done: ['Done', 'ok'],
  failed: ['Stopped by a problem', 'bad'],
  skipped: ['Skipped', 'muted'],
  stopped: ['Stopped', 'muted'],
};

export function stepWords(type, trigger) {
  const by = {
    reply:
      trigger === 'comment_keyword'
        ? 'Reply to the comment'
        : trigger === 'review_received'
          ? 'Reply to the review'
          : 'Reply in the conversation',
    dm: trigger === 'missed_call' ? 'Text them back' : 'Send them a private message',
    like: 'Like the comment',
    hide: 'Hide the comment',
    label: 'Add a label to the contact',
    close: 'Close the conversation',
    wait: 'Wait',
    notify: 'Tell me',
    email: 'Send them an e-mail',
    add_contact: 'Add them to my contacts',
    app_action: 'Run an action in a connected app',
    task: 'Create a task',
  };
  return by[type] || words(type);
}

export const waitWords = (minutes) => {
  const n = Number(minutes) || 0;
  const [v, unit] = n && n % 1440 === 0 ? [n / 1440, 'day'] : n && n % 60 === 0 ? [n / 60, 'hour'] : [n, 'minute'];
  return `${v} ${unit}${v === 1 ? '' : 's'}`;
};

const quote = (text) => {
  // (a blank of a message reads as its spare word: {{first_name|there}} is "there")
  const s = String(text || '')
    .replace(/\{\{\s*[a-z_]+\s*(?:\|([^}]*))?\}\}/gi, (_all, spare) => spare || '…')
    .replace(/\s+/g, ' ')
    .trim();
  return `"${s.length > 60 ? `${s.slice(0, 59)}…` : s}"`;
};
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** The whole rule as one sentence: when it starts and what it does. */
export function ruleWords(rule, options) {
  const c = rule.trigger_config || {};
  let when = `When ${triggerWords(options, rule.trigger_type).replace(/^./, (l) => l.toLowerCase())}`;
  if (c.keywords?.length && c.match !== 'any') when += ` with ${c.keywords.map(quote).join(' or ')}`;
  if (c.min_rating || c.max_rating) when += ` of ${c.min_rating || 1} to ${c.max_rating || 5} stars`;
  if (c.condition?.field) {
    const field = eventOf(options, rule.trigger_type)?.fields?.find((f) => f.name === c.condition.field);
    when +=
      `, if the ${(field?.label || c.condition.field).toLowerCase()} ${COMPARE[c.condition.op] || ''} ${c.condition.value ?? ''}`.trimEnd();
  }
  const does = (rule.steps || []).map((s) => {
    if (s.type === 'wait') return `wait ${waitWords(s.minutes)}`;
    const what = stepWords(s.type, rule.trigger_type).replace(/^./, (l) => l.toLowerCase());
    if (s.type === 'label') return `label them ${quote(s.label)}`;
    if (s.type === 'task') return `create the task ${quote(s.title)}`;
    return s.text && s.type !== 'notify' ? `${what} ${quote(s.text)}` : what;
  });
  const only = c.plain_filter ? ` It only runs when this is true: "${c.plain_filter}".` : '';
  return `${when}, ${does.length ? list(does) : 'nothing happens yet'}.${only}`;
}

export const emptyStep = (type) =>
  ({
    reply: { type, text: '' },
    dm: { type, text: '' },
    label: { type, label: '' },
    wait: { type, minutes: 10 },
    notify: { type, text: '' },
    email: { type, subject: '', text: '' },
    app_action: { type, provider: '', action: '', input: {} },
    task: { type, title: '', text: '' },
  })[type] || { type };
