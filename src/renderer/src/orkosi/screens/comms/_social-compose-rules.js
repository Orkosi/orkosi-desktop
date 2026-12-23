/**
 * _social-compose-rules.js: the pure rules of the composer's extras (no React, no API), as the website's
 * social/options/options.js and social/automation.js have them: what one post asks of one network (GET
 * /network-options, sent as `network_options`), the plugs written with a post (GET /plugs/options, POST /plugs after
 * the post exists), every link of a draft shortened in one call (POST /links/shorten), and the words of a refusal.
 * Tested by test/social-compose.test.js.
 */

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isEmpty = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

// ── Network options ───────────────────────────────────────────────────────────────────────────────────────────────

/** `{ networks: [...] }` from the API → `{ [platform]: { platform, label, options } }` ({} before it is read). */
export function indexNetworks(payload) {
  const list = Array.isArray(payload?.networks) ? payload.networks : [];
  return Object.fromEntries(list.filter((n) => n?.platform && Array.isArray(n.options)).map((n) => [n.platform, n]));
}

export const hasOptions = (networks, platform) => (networks?.[platform]?.options?.length || 0) > 0;

/** What a field shows when the post sets nothing: the option's default, off for a switch, empty for a text. */
export function defaultOf(option) {
  if (option?.default !== undefined) return option.default;
  return option?.type === 'boolean' ? false : '';
}

export function valueOf(network, values, key) {
  const option = (network?.options || []).find((o) => o.key === key);
  const set = values?.[key];
  return isEmpty(set) ? defaultOf(option) : set;
}

/** Whether `option` applies: every option it `requires` has one of the listed values (defaults count). */
export function applies(network, option, values) {
  return Object.entries(option?.requires || {}).every(([key, allowed]) => allowed.includes(valueOf(network, values, key)));
}

export const visibleOptions = (network, values) => (network?.options || []).filter((option) => applies(network, option, values));

function cleanNetwork(network, values) {
  const out = {};
  for (const option of visibleOptions(network, values)) {
    const value = values?.[option.key];
    if (isEmpty(value) || value === defaultOf(option)) continue;
    out[option.key] = typeof value === 'string' ? value.trim() : value;
  }
  return out;
}

/** The draft's options after one field changed: a value put back to its default is dropped, and so is what the change hides. */
export function setOption(all, network, key, value) {
  const platform = network.platform;
  const values = { ...(all?.[platform] || {}), [key]: value };
  const kept = {};
  for (const option of visibleOptions(network, values)) {
    const v = values[option.key];
    if (!isEmpty(v) && v !== defaultOf(option)) kept[option.key] = v;
  }
  const next = { ...(all || {}) };
  if (Object.keys(kept).length) next[platform] = kept;
  else delete next[platform];
  return next;
}

/** What is sent as `network_options`: only the selected networks, only what is set. */
export function pruneOptions(all, platforms, networks = null) {
  const out = {};
  for (const platform of platforms || []) {
    const values = all?.[platform];
    if (!isRecord(values)) continue;
    const kept = networks?.[platform]
      ? cleanNetwork(networks[platform], values)
      : Object.fromEntries(
          Object.entries(values)
            .filter(([, v]) => !isEmpty(v))
            .map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
        );
    if (Object.keys(kept).length) out[platform] = kept;
  }
  return out;
}

/** `post.network_options` (an object, or JSON text) as the draft keeps it. */
export function optionsFromPost(post) {
  let stored = post?.network_options;
  if (typeof stored === 'string') {
    try {
      stored = JSON.parse(stored);
    } catch {
      stored = null;
    }
  }
  if (!isRecord(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored)
      .filter(([, values]) => isRecord(values) && Object.keys(values).length)
      .map(([platform, values]) => [platform, { ...values }]),
  );
}

const isWebAddress = (text) => {
  if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(text) || text.length > 2048) return false;
  try {
    return Boolean(new URL(text));
  } catch {
    return false;
  }
};
const choiceLabel = (option, id) => (option?.choices || []).find((c) => c.id === id)?.label || id;

/** What is wrong with one network's options, in the words the API uses, so the reason shows before the post is saved. */
export function optionProblems(network, values, ctx = {}) {
  if (!network) return [];
  const errors = [];
  const set = cleanNetwork(network, values);
  for (const option of network.options) {
    const value = set[option.key];
    if (value === undefined) continue;
    const name = `${network.label} "${option.label}"`;
    if (option.type === 'text' && option.max && value.length > option.max)
      errors.push(`${name} is ${value.length} characters long. The limit is ${option.max}.`);
    if (option.type === 'url' && !isWebAddress(value)) errors.push(`${name} must be a full web address that starts with https://.`);
    if (option.type === 'select' && !(option.choices || []).some((c) => c.id === value))
      errors.push(`${name} is set to a choice this account does not allow. Pick another one.`);
  }
  const { platform } = network;
  if (platform === 'instagram' && set.post_type === 'story' && ctx.mediaCount !== undefined && ctx.mediaCount !== 1) {
    const has = ctx.mediaCount === 0 ? 'This post has none.' : `This post has ${ctx.mediaCount}.`;
    errors.push(`An Instagram story takes exactly one image or video. ${has}`);
  }
  if (platform === 'google_business') {
    const kind = set.topic_type === 'event' || set.topic_type === 'offer' ? set.topic_type : null;
    if (kind) {
      const what = `A Google Business Profile ${kind}`;
      if (!set.event_title) errors.push(`${what} needs a title.`);
      if (!set.event_start) errors.push(`${what} needs a start date and time.`);
      if (!set.event_end) errors.push(`${what} needs an end date and time.`);
      if (set.event_start && set.event_end && set.event_end < set.event_start)
        errors.push(`The Google Business Profile ${kind} ends before it starts.`);
    }
    if (set.cta && !['LEARN_MORE', 'CALL', 'none'].includes(set.cta) && !String(ctx.link || '').trim()) {
      const button = choiceLabel(
        network.options.find((o) => o.key === 'cta'),
        set.cta,
      );
      errors.push(`The "${button}" button on Google Business Profile needs a link. Add a link to the post.`);
    }
  }
  if (platform === 'tiktok' && set.brand_content_toggle === true && valueOf(network, set, 'privacy_level') === 'SELF_ONLY')
    errors.push('A paid partnership video on TikTok cannot be visible only to you. Pick a wider audience or turn off "Paid partnership".');
  return errors;
}

/** Every problem of the selected networks: `{ [platform]: string[] }`, only networks that have one. */
export function problemsByNetwork(networks, draft, platforms) {
  const out = {};
  for (const platform of platforms || []) {
    const own = draft?.mediaOverrides?.[platform];
    const mediaCount = (Array.isArray(own) ? own : draft?.media || []).length;
    const found = optionProblems(networks?.[platform], draft?.networkOptions?.[platform], { mediaCount, link: draft?.link });
    if (found.length) out[platform] = found;
  }
  return out;
}

// ── Plugs ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const PLUG_ACTIONS = [
  { value: 'comment', label: 'Add a comment under the post' },
  { value: 'repost', label: 'Repost it from another account' },
];

/** Hours as the form shows them: whole days when they divide, hours otherwise. */
export function windowParts(hours) {
  const n = Number(hours) || 24;
  return n % 24 === 0 ? { value: n / 24, unit: 'days' } : { value: n, unit: 'hours' };
}
export const windowHours = (value, unit) => Math.round(Number(value) * (unit === 'days' ? 24 : 1));

/** "6 hours", "1 day", "3 days". */
export function windowText(hours) {
  const { value, unit } = windowParts(hours);
  const word = unit === 'days' ? 'day' : 'hour';
  return `${value} ${word}${value === 1 ? '' : 's'}`;
}

export const metricLabel = (metric, metrics = []) => metrics.find((m) => m.id === metric)?.label || String(metric || '').replace(/_/g, ' ');

/** True when a plug can be made on this network at all (`option`: one entry of GET /plugs/options). */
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

export const defaultAction = (option) => (option?.comment ? 'comment' : option?.repost ? 'repost' : '');

/** The connected accounts a repost can come from: same network, connected, not the account that posted. */
export function repostCandidates(accounts, platform, watchedAccountId = null) {
  return (accounts || []).filter((a) => a.platform === platform && a.status === 'active' && Number(a.id) !== Number(watchedAccountId));
}

/** Why a plug's form cannot be saved yet, or null. `form`: platform, metric, threshold, windowValue, windowUnit, action, commentText, repostAccountId. */
export function plugFormProblem(form, option, { maxWindowHours = 720 } = {}) {
  if (!form.platform) return 'Choose a network.';
  const unavailable = plugUnavailableReason(option);
  if (unavailable) return unavailable;
  const threshold = Number(form.threshold);
  if (!Number.isInteger(threshold) || threshold < 1) return 'The number to reach is a whole number, 1 or more.';
  const hours = windowHours(form.windowValue, form.windowUnit);
  if (!Number.isInteger(Number(form.windowValue)) || hours < 1) return 'The time is a whole number, 1 or more.';
  if (hours > maxWindowHours) return `The time can be at most ${windowText(maxWindowHours)}.`;
  if (!form.action) return 'Choose what happens.';
  const refused = actionUnavailableReason(option, form.action);
  if (refused) return refused;
  if (form.action === 'comment') {
    const text = String(form.commentText || '').trim();
    if (!text) return 'Write the comment.';
    if (option.comment_max_chars && text.length > option.comment_max_chars)
      return `The comment is too long for ${option.label}: at most ${option.comment_max_chars} characters.`;
  } else if (!form.repostAccountId) return 'Choose the account that reposts.';
  return null;
}

/** The trigger and the action of a plug, as POST /plugs takes them. */
export function plugBody(form) {
  const comment = form.action === 'comment';
  return {
    metric: form.metric,
    threshold: Number(form.threshold),
    window_hours: windowHours(form.windowValue, form.windowUnit),
    action: form.action,
    comment_text: comment ? String(form.commentText).trim() : null,
    repost_account_id: comment ? null : Number(form.repostAccountId),
  };
}

/** One plug as a sentence: "When a post reaches 100 likes within 1 day, add the comment "…"". */
export function plugSentence(plug, { metrics = [], repostName = '' } = {}) {
  const when = `When a post reaches ${Number(plug.threshold).toLocaleString()} ${metricLabel(plug.metric, metrics)} within ${windowText(plug.window_hours)}`;
  if (plug.action === 'comment') {
    const text = String(plug.comment_text || '').trim();
    const shown = text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text;
    return `${when}, add the comment "${shown}".`;
  }
  return `${when}, repost it from ${repostName || 'another account'}.`;
}

/**
 * Save the plugs written in the composer once the post exists. `create(body)` is one POST /plugs. Every plug is
 * tried; the ones refused are returned with their reason, so the screen can say which did not attach.
 */
export async function attachPlugs(postId, plugs, create) {
  const failed = [];
  for (const plug of plugs || []) {
    try {
      await create({ ...plug.body, platform: plug.platform, post_id: postId });
    } catch (err) {
      failed.push({ plug, message: err?.message || 'It could not be saved.' });
    }
  }
  return failed;
}

/** What the screen says when a post was saved but some of its plugs were refused; null when all were kept. */
export function plugWarning(failed) {
  if (!failed || failed.length === 0) return null;
  const count = failed.length === 1 ? 'one of its plugs was' : `${failed.length} of its plugs were`;
  return `The post is saved, but ${count} not added: ${failed[0].message} Open the post to add it again.`;
}

// ── Short links ───────────────────────────────────────────────────────────────────────────────────────────────────

const URL_RE = /https?:\/\/[^\s<>"'`]+/i;
// A line no caption contains: the fields of a draft travel as one text and are cut apart again on it.
const SEPARATOR = '\n<<<orkosi-field>>>\n';

/** Every piece of text of a draft that goes out, each with how to write it back. */
function draftFields(draft) {
  const fields = [
    { text: draft.content || '', write: (d, text) => ({ ...d, content: text }) },
    { text: draft.link || '', write: (d, text) => ({ ...d, link: text.trim() }) },
    { text: draft.firstComment || '', write: (d, text) => ({ ...d, firstComment: text }) },
  ];
  (draft.parts || []).forEach((part, i) =>
    fields.push({
      text: part.text || '',
      write: (d, text) => ({ ...d, parts: (d.parts || []).map((p, n) => (n === i ? { ...p, text } : p)) }),
    }),
  );
  for (const [id, text] of Object.entries(draft.overrides || {}))
    fields.push({ text: text || '', write: (d, next) => ({ ...d, overrides: { ...d.overrides, [id]: next } }) });
  return fields;
}

/** True when a draft has a link left to shorten (`shortUrls`: the short links already made, not shortened again). */
export function hasLinkToShorten(draft, shortUrls = []) {
  return draftFields(draft).some(({ text }) =>
    String(text)
      .split(/\s+/)
      .some((word) => URL_RE.test(word) && !shortUrls.some((short) => word.includes(short))),
  );
}

/**
 * Shorten every link of a draft in ONE call, so the same address gets the same short link everywhere.
 * `shorten(text)` is POST /links/shorten. Answers `{ apply, links, skipped }`: `apply(current)` writes the shortened
 * fields onto the draft as it is by then, so what was typed elsewhere meanwhile is kept.
 */
export async function shortenDraft(draft, shorten) {
  const fields = draftFields(draft);
  const result = await shorten(fields.map((f) => f.text).join(SEPARATOR));
  const texts = String(result?.text ?? '').split(SEPARATOR);
  const links = result?.links || [];
  const skipped = result?.skipped || [];
  if (links.length === 0 || texts.length !== fields.length) return { apply: (current) => current, links: [], skipped };
  const apply = (current) => fields.reduce((d, field, i) => (texts[i] === field.text ? d : field.write(d, texts[i])), current);
  return { apply, links, skipped };
}

/** What shortening did, in a sentence. */
export function shortenSummary({ links = [], skipped = [] }) {
  const done = links.length ? `${links.length} ${links.length === 1 ? 'link' : 'links'} shortened.` : '';
  const left = skipped.length ? `${skipped.length} left as ${skipped.length === 1 ? 'it is' : 'they are'}: ${skipped[0].reason}` : '';
  return [done, left].filter(Boolean).join(' ') || 'There is no link to shorten.';
}

// ── A refusal of the server, in the composer's words ──────────────────────────────────────────────────────────────

/** The words the composer shows for a refusal, with the step that follows; the server's own words otherwise. */
export function refusalWords(err) {
  const code = String(err?.code || '');
  if (code === 'NEEDS_APPROVAL') return 'This post needs approval first: save it, and it goes out once it is approved.';
  if (code === 'NO_POSTING_TIMES') return 'The queue needs posting times: set the days and hours your posts go out in Settings.';
  if (code === 'QUEUE_FULL') return 'Every posting time is taken for now. Pick a time of your own, or add posting times in Settings.';
  if (code === 'MEDIA_STORAGE_UNAVAILABLE' || err?.status === 503)
    return 'Uploads are not available here yet. Paste a public address instead.';
  if (code === 'INSUFFICIENT_CREDITS' || err?.status === 402) return 'There are not enough credits for this. Add credits and try again.';
  if (code === 'PLATFORM_VALIDATION' && Array.isArray(err?.details) && err.details.length) return err.details.join(' ');
  return err?.message || 'Orkosi did not answer.';
}
