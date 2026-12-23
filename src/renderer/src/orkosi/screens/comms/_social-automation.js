/**
 * _social-automation.js: the pure rules behind Social > Automations (no React, no request), ported from the
 * website's pages/Marketing/social/automation.js: what a feed's post will say and what its form sends, the sentence
 * a plug reads as, which plug actions a network offers and why not. Tested by test/social-auto.test.js.
 *
 * The server is the source of truth for what a network can do: `option` is one entry of GET /plugs/options
 * (`{ platform, label, comment, repost, metrics, comment_reason, repost_reason, metrics_reason, comment_max_chars }`).
 */

// ── Feeds ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const DEFAULT_TEMPLATE = '{title} {link}';
const MAX_IMPORT_LATEST = 10;

export const FEED_MODES = [
  { value: 'draft', label: 'Becomes a draft for you to approve', hint: 'Nothing goes out until you schedule it.' },
  { value: 'schedule', label: 'Goes out at the next free posting time', hint: 'Each new item takes the next free time of your queue.' },
];

export const TEMPLATE_PLACEHOLDERS = [
  { token: '{title}', means: 'the title of the item' },
  { token: '{link}', means: 'its address' },
  { token: '{summary}', means: 'its first lines' },
  { token: '{feed}', means: 'the name of the feed' },
];

const USED_PLACEHOLDER = /\{(title|link|summary)\}/i;

/** Why an address cannot be a feed, or null. The server checks again and reads it. */
export function feedUrlProblem(url) {
  const value = String(url || '').trim();
  if (!value) return 'Enter the address of the feed.';
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return 'That is not a full address. It starts with https://';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'A feed address starts with https://';
  if (!parsed.hostname.includes('.')) return 'That is not a full address. It starts with https://';
  return null;
}

/** Why a post text cannot be saved, or null. */
export function templateProblem(template) {
  const value = String(template || '').trim();
  if (!value) return null; // empty = the default
  if (value.length > 1000) return 'The post text is too long: keep it under 1,000 characters.';
  if (!USED_PLACEHOLDER.test(value)) return 'Use at least one of {title}, {summary} or {link}.';
  return null;
}

/** The text a feed item becomes, as the server builds it: placeholders filled, empty lines and doubled spaces closed. */
export function renderTemplate(template, item = {}, feedName = '') {
  const values = { title: item.title || '', link: item.link || '', summary: item.summary || '', feed: feedName || '' };
  return (String(template || '').trim() || DEFAULT_TEMPLATE)
    .replace(/\{(title|link|summary|feed)\}/gi, (_m, key) => values[key.toLowerCase()])
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The form a feed dialog edits, from a saved feed or empty. */
export function feedForm(feed = null) {
  return {
    url: feed?.url || '',
    name: feed?.name || '',
    accountIds: (feed?.account_ids || []).map(Number),
    template: feed?.template || DEFAULT_TEMPLATE,
    mode: feed?.mode || 'draft',
    includeImage: feed ? feed.include_image !== false : true,
    shortenLinks: feed?.shorten_links === true,
    importLatest: 0,
  };
}

/** Why the form cannot be saved yet, or null. */
export function feedFormProblem(form) {
  return (
    feedUrlProblem(form.url) ||
    (form.accountIds.length === 0 ? 'Choose at least one account to post to.' : null) ||
    templateProblem(form.template)
  );
}

/** What POST /feeds (a new feed) or PATCH /feeds/:id (`editing`) receives. */
export function feedBody(form, { productSlug = null, editing = false } = {}) {
  const body = {
    url: form.url.trim(),
    account_ids: form.accountIds.map(Number),
    template: form.template.trim() || DEFAULT_TEMPLATE,
    mode: form.mode,
    include_image: form.includeImage,
    shorten_links: form.shortenLinks,
  };
  const name = form.name.trim();
  if (editing) return name ? { ...body, name } : body;
  return {
    ...body,
    name: name || null,
    import_latest: Math.max(0, Math.min(MAX_IMPORT_LATEST, Number(form.importLatest) || 0)),
    product_slug: productSlug || null,
  };
}

/** What one manual read did, in a sentence. `result` is the `result` of POST /feeds/:id/check. */
export function checkSummary(result) {
  if (!result) return '';
  if (result.status === 'error') return result.error || 'The feed could not be read.';
  if (result.status === 'not_modified') return 'Nothing new since the last check.';
  const parts = [];
  if (result.posted) parts.push(`${result.posted} new ${result.posted === 1 ? 'post' : 'posts'} created`);
  if (result.skipped) parts.push(`${result.skipped} ${result.skipped === 1 ? 'item' : 'items'} skipped`);
  if (result.waiting) parts.push(`${result.waiting} more waiting for the next check`);
  return parts.length ? `${parts.join(', ')}.` : 'Nothing new since the last check.';
}

/** A feed's state as a badge: paused, needs attention (the last read failed), or on. */
export function feedState(feed) {
  if (feed.status === 'paused') return { status: 'paused', label: 'Paused' };
  if (feed.last_error) return { status: 'failed', label: 'Needs attention' };
  return { status: 'active', label: 'On' };
}

/** A feed item's outcome for the history list: the StatusBadge status and the words. */
export const FEED_ITEM_STATUS = {
  posted: { status: 'published', label: 'Post created' },
  skipped: { status: 'paused', label: 'Skipped' },
  failed: { status: 'failed', label: 'Failed' },
  claimed: { status: 'pending', label: 'In progress' },
};

// ── Plugs ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const PLUG_ACTIONS = [
  { value: 'comment', label: 'Add a comment under the post' },
  { value: 'repost', label: 'Repost it from another account' },
];

export const WINDOW_UNITS = [
  { value: 'hours', label: 'hours', factor: 1 },
  { value: 'days', label: 'days', factor: 24 },
];

/** Hours as the form shows them: whole days when they divide, hours otherwise. */
export function windowParts(hours) {
  const n = Number(hours) || 24;
  return n % 24 === 0 ? { value: n / 24, unit: 'days' } : { value: n, unit: 'hours' };
}

export function windowHours(value, unit) {
  const factor = WINDOW_UNITS.find((u) => u.value === unit)?.factor || 1;
  return Math.round(Number(value) * factor);
}

/** "6 hours", "1 day", "3 days". */
export function windowText(hours) {
  const { value, unit } = windowParts(hours);
  const word = unit === 'days' ? 'day' : 'hour';
  return `${value} ${word}${value === 1 ? '' : 's'}`;
}

export function metricLabel(metric, metrics = []) {
  return metrics.find((m) => m.id === metric)?.label || String(metric || '').replace(/_/g, ' ');
}

/** True when a plug can be made on this network at all. */
export const plugCapable = (option) => Boolean(option && option.metrics && (option.comment || option.repost));

/** Why no plug can be made on a network, or null. */
export function plugUnavailableReason(option) {
  if (!option) return 'This network is not available for plugs.';
  if (!option.metrics) return option.metrics_reason;
  if (!option.comment && !option.repost) return `${option.label} lets an app neither comment nor repost.`;
  return null;
}

/** Why one action is not offered on a network, or null when it is. */
export function actionUnavailableReason(option, action) {
  if (!option) return 'Choose a network first.';
  if (action === 'comment') return option.comment ? null : option.comment_reason;
  return option.repost ? null : option.repost_reason;
}

/** The first action a network offers ('comment' before 'repost'), or '' when it offers none. */
export function defaultAction(option) {
  if (option?.comment) return 'comment';
  if (option?.repost) return 'repost';
  return '';
}

/** The connected accounts a repost can come from: same network, connected, not the account that posted. */
export function repostCandidates(accounts, platform, watchedAccountId = null) {
  return (accounts || []).filter((a) => a.platform === platform && a.status === 'active' && Number(a.id) !== Number(watchedAccountId));
}

/** The form a plug dialog edits, from a saved plug or empty. */
export function plugForm(plug = null) {
  const window = windowParts(plug?.window_hours || 24);
  return {
    name: plug?.name || '',
    platform: plug?.platform || '',
    accountId: plug?.account_id ? String(plug.account_id) : '',
    metric: plug?.metric || 'likes',
    threshold: plug ? String(plug.threshold) : '100',
    windowValue: String(window.value),
    windowUnit: window.unit,
    action: plug?.action || '',
    commentText: plug?.comment_text || '',
    repostAccountId: plug?.repost_account_id ? String(plug.repost_account_id) : '',
  };
}

/**
 * The form of a NEW plug. When there is only one thing it could watch (one account a plug works on for a standing
 * rule, one such network for a rule on a post) that one is already chosen, with the first action its network offers.
 */
export function startingPlugForm({ mode = 'account', accounts = [], platforms = [], networks = [] } = {}) {
  const form = plugForm();
  const option = (platform) => networks.find((n) => n.platform === platform);
  if (mode === 'account') {
    const capable = accounts.filter((a) => (!a.status || a.status === 'active') && plugCapable(option(a.platform)));
    if (capable.length !== 1) return form;
    return { ...form, accountId: String(capable[0].id), action: defaultAction(option(capable[0].platform)) };
  }
  const capable = platforms.filter((id) => plugCapable(option(id)));
  if (capable.length !== 1) return form;
  return { ...form, platform: capable[0], action: defaultAction(option(capable[0])) };
}

/**
 * Why the form cannot be saved yet, or null. `needsAccount` is false for a plug written for one post: the post names
 * the account. `maxWindowHours` comes from GET /plugs/options.
 */
export function plugFormProblem(form, option, { needsAccount = true, maxWindowHours = 720 } = {}) {
  if (!form.platform) return 'Choose a network.';
  const unavailable = plugUnavailableReason(option);
  if (unavailable) return unavailable;
  if (needsAccount && !form.accountId) return 'Choose the account whose posts are watched.';
  const threshold = Number(form.threshold);
  if (!Number.isInteger(threshold) || threshold < 1) return 'The number to reach is a whole number, 1 or more.';
  const hours = windowHours(form.windowValue, form.windowUnit);
  if (!Number.isInteger(Number(form.windowValue)) || hours < 1) return 'The time is a whole number, 1 or more.';
  if (hours > maxWindowHours) return `The time can be at most ${windowText(maxWindowHours)}.`;
  if (!form.action) return 'Choose what happens.';
  const refused = actionUnavailableReason(option, form.action);
  if (refused) return refused;
  if (form.action === 'comment') {
    const text = form.commentText.trim();
    if (!text) return 'Write the comment.';
    if (option.comment_max_chars && text.length > option.comment_max_chars)
      return `The comment is too long for ${option.label}: at most ${option.comment_max_chars} characters.`;
  } else if (!form.repostAccountId) return 'Choose the account that reposts.';
  return null;
}

/** The trigger and the action of a plug, as POST and PATCH /plugs take them. */
export function plugBody(form) {
  const comment = form.action === 'comment';
  return {
    name: form.name.trim() || undefined,
    metric: form.metric,
    threshold: Number(form.threshold),
    window_hours: windowHours(form.windowValue, form.windowUnit),
    action: form.action,
    comment_text: comment ? form.commentText.trim() : null,
    repost_account_id: comment ? null : Number(form.repostAccountId),
  };
}

/** One plug as a sentence: "When a post reaches 100 likes within 1 day, add the comment "…"". */
export function plugSentence(plug, { metrics = [], repostName = '' } = {}) {
  const when = `When a post reaches ${Number(plug.threshold).toLocaleString('en-US')} ${metricLabel(plug.metric, metrics)} within ${windowText(plug.window_hours)}`;
  if (plug.action === 'comment') {
    const text = String(plug.comment_text || '').trim();
    const shown = text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text;
    return `${when}, add the comment "${shown}".`;
  }
  return `${when}, repost it from ${repostName || 'another account'}.`;
}

/** What a plug can do on one network, in words, and the network's own reason where it allows less. */
export function plugAllows(network) {
  if (!plugCapable(network)) return { can: 'No plugs.', why: plugUnavailableReason(network) };
  if (network.comment && network.repost) return { can: 'Comment and repost.', why: null };
  if (network.comment) return { can: 'Comment only.', why: network.repost_reason };
  return { can: 'Repost only.', why: network.comment_reason };
}

/** A run's outcome for the log: the StatusBadge status and the words. */
export function runOutcome(run) {
  if (run.status === 'done') return { status: 'published', label: run.action === 'repost' ? 'Reposted' : 'Commented' };
  if (run.status === 'failed')
    return run.will_retry ? { status: 'pending', label: 'Failed, trying again' } : { status: 'failed', label: 'Failed' };
  if (run.status === 'skipped') return { status: 'paused', label: 'Did not run' };
  return { status: 'pending', label: 'Running' };
}

/** "@shop" from a handle, else the name. */
export const handleOf = (handle, name) => (handle ? `@${String(handle).replace(/^@/, '')}` : name || '');
