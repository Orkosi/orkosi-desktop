/**
 * _comments-model.js — how the comments under the running ads read on Ads, Comments (pure, unit-tested in
 * test/ads-b-comments.test.js). An ad "speaks as" a Facebook Page or an Instagram account, and its comments can only
 * be read when that Page or account is connected under Social: each row says so in a sentence when it is not the
 * case, and where that is put right.
 */
const num = (n) => new Intl.NumberFormat('en-US').format(Number(n) || 0);
const plural = (n, one, many = `${one}s`) => `${num(n)} ${Number(n) === 1 ? one : many}`;

export const networkLabel = (network) => (network === 'instagram' ? 'Instagram' : 'Facebook');
export const speaksAs = (network) => (network === 'instagram' ? 'Instagram account' : 'Page');
export const adTitle = (row) => String(row?.ad_name || '').trim() || 'Ad without a name';

/** The answer of GET /comments/summary, read: rows, total, totals, accounts, guard. */
export function readSummary(body) {
  const rows = Array.isArray(body?.data) ? body.data : [];
  const meta = body?.meta || {};
  return {
    rows,
    total: Number(body?.page?.total ?? meta.total ?? rows.length),
    totals: meta.totals || {},
    accounts: Array.isArray(meta.accounts) ? meta.accounts : [],
    guard: meta.guard || null,
  };
}

/** 'no-account' (no Meta ad account at all), 'no-ads' (an account, nothing running) or 'data'. */
export function stateOf(data) {
  if (data.rows.length) return 'data';
  return data.accounts.length ? 'no-ads' : 'no-account';
}

/** The four numbers at the top. */
export function tilesOf(totals) {
  const t = totals || {};
  return [
    { id: 'ads', label: 'Running ads', value: num(t.ads) },
    { id: 'comments', label: 'Comments', value: num(t.comments) },
    { id: 'unanswered', label: 'Waiting for an answer', value: num(t.unanswered), tone: t.unanswered ? 'warn' : undefined },
    { id: 'hidden', label: 'Hidden', value: num(t.hidden) },
  ];
}

/** "12 comments, 1 hidden, last one 2 hours ago", or that there is none yet. */
export function countsText(row, ago) {
  if (!row?.comments) return row?.thread_id ? 'No comments left to show' : 'No comments yet';
  return [
    plural(row.comments, 'comment'),
    row.hidden ? `${num(row.hidden)} hidden` : null,
    row.last_comment_at ? `last one ${ago(row.last_comment_at)}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}
export const waitingText = (row) => (row?.unanswered ? `${num(row.unanswered)} waiting for an answer` : null);

/**
 * Why the comments of a row cannot be read, and where that is put right; null when they can.
 * `where` is the page of the app: 'social' or 'accounts' (the Ad accounts tab).
 */
export function problemOf(row) {
  if (!row || row.connected) return null;
  const what = speaksAs(row.network);
  if (row.social_account) {
    const name = row.social_account.name || `This ${what}`;
    return { kind: 'reconnect', text: `The connection of ${name} stopped working. Connect it again under Social to keep reading these comments.`, action: 'Reconnect it under Social', where: 'social' }; // prettier-ignore
  }
  if (!row.own_account)
    return { kind: 'shared', text: 'This ad runs on the ad account Orkosi shares between businesses and speaks as the Page of Orkosi. Its comments cannot be read here. Connect your own Meta ad account and your ads speak as your Page.', action: 'Connect a Meta ad account', where: 'accounts' }; // prettier-ignore
  return {
    kind: 'connect',
    text: `Connect this ${what} under Social to read and answer these comments.`,
    action: 'Connect it under Social',
    where: 'social',
  };
}

/** One sentence above the list when some posts cannot be read; null when all can. */
export function notConnectedNote(totals) {
  const n = Number(totals?.not_connected) || 0;
  if (!n) return null;
  const all = n >= (Number(totals?.posts) || 0);
  return all
    ? 'The comments under your ads cannot be read yet. The Page or Instagram account your ads speak as is not connected under Social.'
    : `${plural(n, 'ad post')} cannot be read: the Page or Instagram account ${n === 1 ? 'it speaks' : 'they speak'} as is not connected under Social.`;
}

export const shownNote = (shown, total) =>
  Number(total) > Number(shown) ? `Showing the ${num(shown)} ads with the latest comments, of ${num(total)}.` : null;

/** What "Check now" found, in a sentence: { tone: 'ok'|'info'|'warn', text }. */
export function refreshNote(result) {
  if (!result) return null;
  if (result.skipped) return { tone: 'info', text: 'Checked a moment ago. Try again in half a minute.' };
  const accounts = Array.isArray(result.accounts) ? result.accounts : [];
  if (!accounts.length) return { tone: 'ok', text: 'Checked. There is no Meta ad account to look at yet.' };
  const found = Number(result.running) > 0 ? `${plural(result.running, 'running ad post')} found.` : 'No ad is running.';
  if (result.failed)
    return {
      tone: 'warn',
      text:
        result.failed >= accounts.length
          ? 'Meta could not be read just now. If this keeps happening, connect the ad account again under Ad accounts.'
          : `${found} One ad account could not be read. If this keeps happening, connect it again under Ad accounts.`,
    };
  return { tone: 'ok', text: `Checked. ${found}` };
}

/** "Last checked 5 minutes ago" for the ad accounts with a login of their own; '' when never. */
export function lookedText(accounts, ago) {
  const times = (accounts || [])
    .filter((a) => a.own)
    .map((a) => (a.looked_at ? new Date(a.looked_at).getTime() : NaN))
    .filter(Number.isFinite);
  return times.length ? `Last checked ${ago(new Date(Math.max(...times)).toISOString())}` : '';
}

/** The comment guard in a badge and a few sentences. */
export function guardView(guard) {
  if (!guard || guard.available === false)
    return { state: 'unknown', badge: ['muted', 'Not available'], lines: ['The state of the comment guard could not be read just now.'], action: 'Open the comment guard' }; // prettier-ignore
  if (!guard.enabled)
    return {
      state: 'off',
      badge: ['muted', 'Off'],
      lines: [
        'The comment guard hides spam, insults and scams under your ads on its own, so the people who see the ad do not read them.',
        'It is off. Every comment stays visible until you hide it yourself.',
      ],
      action: 'Turn on the comment guard',
    };
  const days = Number(guard.days) || 7;
  const hidden = Number(guard.hidden) || 0;
  return {
    state: 'on',
    badge: ['ok', 'On'],
    lines: [
      guard.scope === 'all' ? 'It watches every comment, under your ads and under your posts.' : 'It watches the comments under your ads.',
      hidden
        ? `It hid ${plural(hidden, 'comment')} under ads in the last ${days} days. You can show any of them again.`
        : `It hid no comment under ads in the last ${days} days.`,
    ],
    action: 'Open the comment guard',
  };
}
