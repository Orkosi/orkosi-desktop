/**
 * _social-review.js: the words of the Accounts tab that need no React, ported from the website
 * (pages/Marketing/social/review.js, carrier.js and the account helpers of platforms.js): which network is "Soon"
 * and the sentence it waits on, the one notice above the networks, what an account still has to choose, which
 * account has no analytics, the kind of an account, and the shape of a choice in the picker after a login.
 * No JSX and no kit import: `test/social-acct-review.test.js` reads it with plain Node.
 */

const plural = (label) => `${String(label).toLowerCase()}s`;
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
/** What a network that is soon says when the answer carries no sentence of its own. */
const standing = (label) => `${label} has not finished approving this connection yet.`;

/** [{ id, label, what }]: `what` is null for the whole network, or the kind of account ("company pages"). */
export function awaitingReview(catalogue = []) {
  const out = [];
  for (const p of catalogue || []) {
    if (p?.awaiting_review) out.push({ id: p.id, label: p.label, what: null });
    for (const a of p?.connect?.accounts || []) if (a.awaiting_review) out.push({ id: p.id, label: p.label, what: plural(a.label) });
  }
  return out;
}

/** Is the whole network soon: it is waited on, or every kind of account it has is? */
export function networkSoon(item) {
  if (!item) return false;
  if (item.awaiting_review) return true;
  const kinds = item.connect?.accounts || [];
  return kinds.length > 0 && kinds.every((a) => a.awaiting_review);
}

/** Can this network not be connected today: it is soon, or Orkosi has not switched it on. */
export function closedToConnect(item) {
  return networkSoon(item) || item?.configured === false;
}

/** The one notice above the networks, or null when nobody is waited on. */
export function reviewNotice(catalogue, appName = 'Orkosi') {
  const waiting = awaitingReview(catalogue);
  if (!waiting.length) return null;
  const names = waiting.map((w) => (w.what ? `${w.label} (${w.what})` : w.label));
  const tail = `not on anything of yours. The rest of this list works today.`;
  if (waiting.length === 1) return `${names[0]} is marked Soon. It waits on its own approval of ${appName}, ${tail}`;
  if (waiting.length <= 3) return `${listed(names)} are marked Soon. Each waits on its own approval of ${appName}, ${tail}`;
  return `${waiting.length} networks are marked Soon. Each waits on its own approval of ${appName}, ${tail}`;
}

/** The line under one network's name: the sentence it waits on (the owner's, from the settings), or null. */
export function rowReviewNote(item) {
  if (!item) return null;
  if (item.awaiting_review) return item.soon_reason || standing(item.label);
  const kinds = (item.connect?.accounts || []).filter((a) => a.awaiting_review);
  if (!kinds.length) return null;
  return kinds[0].soon_reason || `${listed(kinds.map((a) => plural(a.label)))}: waiting for ${item.label} to approve`;
}

/** The one sentence a customer reads before they leave for the network's own screen, or null. */
export function connectNoticeOf(item, accountId = null) {
  if (!item) return null;
  if (accountId) return (item.connect?.accounts || []).find((a) => a.id === accountId)?.connect_notice || null;
  return item.connect_notice || null;
}

/** The kinds of account a network connects through different logins (LinkedIn), open ones first. */
export function loginKinds(item) {
  return (item?.connect?.accounts || []).filter((a) => a.configured !== false && !a.awaiting_review);
}

/** The networks whose accounts have settings of their own (the server's adapters: board, privacy, language…). */
const WITH_SETTINGS = new Set(['pinterest', 'youtube', 'google_business', 'reddit', 'mastodon', 'hashnode', 'lemmy', 'snapchat']);
export const hasSettings = (platform) => WITH_SETTINGS.has(String(platform || ''));

/** What a connected account still has to choose before it publishes well, or null. */
export function accountNeedsSetup(account) {
  const has = (key) => Boolean(account?.metadata?.[key]);
  if (account?.platform === 'pinterest' && !has('board_id')) return 'Choose the board Pins go to';
  if (account?.platform === 'hashnode' && !has('publication_id')) return 'Choose the publication articles go to';
  if (account?.platform === 'lemmy' && !has('community_id')) return 'Choose the community posts go to';
  return null;
}

/** Why this account shows no numbers, or null (the website's platforms.js: metrics 'none' and 'organization-only'). */
export function accountMetricsUnsupported(account, catalogue = {}) {
  const item = catalogue[account?.platform];
  const metrics = item?.metrics;
  if (metrics && metrics.account === false && metrics.post === false) return `${item.label} exposes no analytics; publishing works.`;
  if (account?.platform !== 'linkedin') return null;
  if (/^urn:li:organization:/.test(String(account.external_id || ''))) return null;
  return 'LinkedIn exposes no analytics for member profiles (organisation pages only).';
}

export const KIND_LABEL = {
  page: 'Page',
  organization: 'Company page',
  member: 'Profile',
  location: 'Location',
  channel: 'Channel',
  profile: 'Profile',
  community: 'Community',
};
/** The kind of an account in a word, or null when the network has one kind only. */
export const kindOf = (account) => KIND_LABEL[account?.metadata?.kind] || null;

/** "@shop", else the name the network gave, else the account's number. */
export function accountName(account) {
  if (account?.handle) return account.handle.startsWith('@') ? account.handle : `@${account.handle}`;
  return account?.display_name || account?.external_id || `Account ${account?.id ?? ''}`.trim();
}

/** Account settings dialog: only what the person changed, with empty values left out (the server keeps what it has). */
export function changedSettings(settings, values) {
  const out = {};
  for (const s of settings || []) {
    const next = values[s.key];
    if (next === undefined || next === null || String(next).trim() === '') continue;
    if (String(next) === String(s.value ?? '')) continue;
    out[s.key] = next;
  }
  return out;
}

// ── the picker after a login (Facebook Pages, LinkedIn pages, Reddit communities, Business locations) ─────────────

const PICKER_KIND = {
  ...KIND_LABEL,
  member: 'Personal profile',
  location: 'Business location',
  channel: 'Public channel',
  profile: 'Your profile',
};
const ROLE_LABEL = { moderator: 'you moderate it', contributor: 'you are an approved poster' };
export const PICKER_HELP = {
  facebook: 'Each Page becomes its own account with its own Page token.',
  linkedin: 'The company pages you administer. Each one becomes its own account, with its analytics.',
  google_business: 'Each location becomes its own account. Posts appear on its Business Profile in Search and Maps.',
  slack: 'Each channel becomes its own account. The app can post in public channels without being invited.',
  reddit:
    'Each one you tick becomes its own account. Read the rules of a community before you post there: its moderators remove posts that break them.',
};

/** Which choices start ticked: every one, except on Reddit where the person picks. */
export const pickerDefaults = (platform, choices = []) => (platform === 'reddit' ? [] : choices.map((c) => String(c.id)));

/** The line under a choice: "Community · @name · 900 members · you moderate it". `num` writes a number. */
export function choiceLine(choice, num = (n) => String(n)) {
  const noun = choice.kind === 'channel' || choice.kind === 'community' ? 'members' : 'followers';
  const parts = [PICKER_KIND[choice.kind] || choice.kind];
  if (choice.username) parts.push(`@${String(choice.username).replace(/^@/, '')}`);
  if (choice.followers_count !== null && choice.followers_count !== undefined) parts.push(`${num(choice.followers_count)} ${noun}`);
  if (ROLE_LABEL[choice.metadata?.role]) parts.push(ROLE_LABEL[choice.metadata.role]);
  return parts.filter(Boolean).join(' · ');
}

/** Has the connection ended, for better or worse: the app stops looking. */
export const linkSettled = (state) => ['completed', 'failed', 'expired', 'revoked'].includes(String(state));
