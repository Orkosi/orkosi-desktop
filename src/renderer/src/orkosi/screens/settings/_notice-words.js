/** _notice-words.js — the words of the notifications screen and what a change of a rule is sent as. Which notices exist is the server's. */
export const INHERIT = 'inherit';
export const KINDS = {
  task: ['Tasks', 'Completed, failed, or waiting for you'],
  deploy: ['Releases', 'Started, live, failed or rolled back'],
  ci_cd: ['Builds', "Build results of your products' code"],
  health: ['Health', 'Checks after a release, uptime and domain problems'],
  billing: ['Billing', 'Low credits, payments and plan changes'],
  security: ['Security', 'New sign-ins and changes of access'],
  system: ['Everything else', 'Invitations, support and news from Orkosi'],
};
const CADENCE = { realtime: 'Instantly', hourly: 'Hourly digest', daily: 'Daily digest', weekly: 'Weekly digest', off: 'Off' };
const ids = (channel) => ['realtime', 'hourly', 'daily', ...(channel === 'email' ? ['weekly'] : []), 'off'];

/** The choices of one cell; the default says what it comes to. */
export const cadenceOptions = (channel, effective) => [
  [INHERIT, effective ? `Default (${CADENCE[effective] || effective})` : 'Default'],
  ...ids(channel).map((id) => [id, CADENCE[id]]),
];

/** Every cell of the table as the server has it: `{ 'task.completed:email': { value, effective, locked } }`. */
export function cellsOf(events, workspace) {
  const out = {};
  for (const e of events || []) {
    const stored = (workspace ? e.workspace : e.own) || {};
    const effective = (workspace ? e.workspaceCadence : e.cadence) || {};
    for (const channel of ['email', 'telegram']) {
      const locked = channel === 'email' && Boolean(e.locked?.email || e.transactional);
      out[`${e.type}:${channel}`] = {
        value: stored[channel] && stored[channel] !== 'on' ? stored[channel] : INHERIT,
        effective: effective[channel] || (locked ? 'realtime' : 'off'),
        locked,
      };
    }
  }
  return out;
}

/** What is different from the server, as the save wants it. */
export function changesOf(cells, draft) {
  return Object.entries(draft)
    .filter(([key, value]) => cells[key] && !cells[key].locked && cells[key].value !== value)
    .map(([key, cadence]) => {
      const at = key.lastIndexOf(':');
      return { event_type: key.slice(0, at), channel: key.slice(at + 1), cadence };
    });
}

/** The value all the cells of a kind share, or nothing when they differ. */
export function commonValue(events, channel, valueOf, cells) {
  const values = new Set(
    events
      .map((e) => `${e.type}:${channel}`)
      .filter((k) => !cells[k].locked)
      .map(valueOf),
  );
  return values.size === 1 ? [...values][0] : '';
}

/** What a channel says about questions that wait for the person. */
export function reachWords(c) {
  if (c.channel === 'app') return 'Always: the bell and the Needs you page.';
  if (c.channel === 'email') {
    if (c.why_not === 'email_not_verified') return 'Verify your e-mail address to get questions there.';
    return c.connected ? `To your account address${c.address ? ` (${c.address})` : ''}.` : 'No account address.';
  }
  if (c.channel === 'telegram') return c.connected ? 'Connected. You can answer with the buttons in the chat.' : 'Not connected.';
  if (c.channel === 'whatsapp') {
    if (c.available === false) return 'Not available on this workspace yet.';
    if (!c.connected) return 'Not connected.';
    return c.always
      ? 'Connected. Answer by replying with the number of your answer.'
      : 'Connected. A question arrives only within 24 hours of your last message there.';
  }
  if (c.channel === 'push')
    return c.connected
      ? `On ${c.devices} ${c.devices === 1 ? 'phone or browser' : 'phones and browsers'}.`
      : 'No phone or browser yet. Sign in to the mobile app to get questions there.';
  return '';
}

export const HOURS = Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, '0')}:00`]);
