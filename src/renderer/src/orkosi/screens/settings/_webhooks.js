/** _webhooks.js — how the webhook screens say an endpoint and a delivery, and what a form still needs. The events are the server's. */
import { fmt } from '../../kit.jsx';
import { plural } from './_parts.jsx';

export const STATUS = { active: ['Active', 'ok'], paused: ['Paused', 'muted'], disabled: ['Switched off', 'bad'] };
export const RESULT = {
  delivered: ['Delivered', 'ok'],
  failed: ['Failed', 'bad'],
  retrying: ['Retrying', 'warn'],
  pending: ['Waiting', 'info'],
};

export const healthWords = (endpoint) => {
  const h = endpoint.health || {};
  const total = Number(h.recent_total || 0);
  if (!total) return 'No deliveries yet';
  const ok = Number(h.recent_ok || 0);
  return `${h.state === 'failing' ? 'Failing' : 'Healthy'}: ${ok} of the last ${total} arrived`;
};

export function eventsWords(endpoint) {
  if (endpoint.all_events) return 'All events';
  const list = endpoint.events || [];
  if (!list.length) return 'No events';
  return plural(list.length, 'event');
}

/** How a delivery ended: "HTTP 500", "No answer", or the reason it never left. */
export const outcomeWords = (d) =>
  d.response_status ? `HTTP ${d.response_status}` : d.error || (Number(d.attempts || 0) > 0 ? 'No answer' : 'Not sent yet');

export const durationWords = (ms) =>
  ms === null || ms === undefined ? '' : Number(ms) < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

/** What the name and the address still need. */
export function basicsProblems({ name, url }) {
  const out = {};
  const address = url.trim();
  if (!name.trim()) out.name = 'Give this webhook a name.';
  if (!address) out.url = 'Enter the address of your server.';
  else if (!/^https:\/\//i.test(address)) out.url = 'The address must start with https://';
  else if (!URL.canParse(address)) out.url = 'This is not a complete address.';
  else if (!new URL(address).hostname.includes('.')) out.url = 'Enter a public address, such as https://example.com/hooks';
  return out;
}

export const headersBody = (rows) => rows.map((r) => ({ name: r.name.trim(), value: r.value.trim() })).filter((r) => r.name || r.value);

/** The first thing the extra headers still need, or nothing. */
export function headersProblem(rows, refused = []) {
  const seen = new Set();
  const no = new Set(refused.map((n) => n.toLowerCase()));
  for (const { name, value } of headersBody(rows)) {
    const lower = name.toLowerCase();
    if (!name) return 'A header needs a name.';
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/.test(name)) return 'A header name is 1 to 64 letters, digits or dashes.';
    if (no.has(lower) || lower.startsWith('x-webhook-')) return `${name} is set by Orkosi and cannot be changed.`;
    if (seen.has(lower)) return `${name} is listed twice.`;
    if (!value) return `${name} needs a value.`;
    seen.add(lower);
  }
  return '';
}

/** What an edit sends: only what differs from the endpoint as it is. */
export function changesOf(endpoint, form) {
  const body = {};
  const before = endpoint.events || [];
  const same = before.length === form.chosen.length && before.every((e) => form.chosen.includes(e));
  if (form.name.trim() !== endpoint.name) body.name = form.name.trim();
  if (form.url.trim() !== endpoint.url) body.url = form.url.trim();
  if (form.all !== Boolean(endpoint.all_events) || (!form.all && !same))
    Object.assign(body, { all_events: form.all, events: form.all ? [] : form.chosen });
  if (form.rows) body.headers = headersBody(form.rows);
  return body;
}

/** A body for reading: JSON is laid out, anything else is shown as it is. */
export function prettyBody(body) {
  if (body === null || body === undefined || body === '') return '';
  if (typeof body !== 'string') return JSON.stringify(body, null, 2);
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

/** How a server checks that a delivery is Orkosi's, from what the catalogue says about signing. */
export function signingFacts(s = {}) {
  return [
    s.signature_header &&
      `Every delivery carries its signature in ${s.signature_header}${s.signature_format ? `, written ${s.signature_format}` : ''}.`,
    s.signed_content && `What is signed (${s.algorithm || 'HMAC-SHA256'}) is ${s.signed_content}.`,
    s.timestamp_header &&
      `The time is in ${s.timestamp_header}${s.tolerance_seconds ? `: refuse one older than ${plural(Math.round(s.tolerance_seconds / 60), 'minute')}` : ''}.`,
  ].filter(Boolean);
}

/** The same check as code to paste. */
export const nodeExample = (s = {}) => `import { createHmac, timingSafeEqual } from 'node:crypto';

// rawBody: the body as it arrived, before JSON.parse
export function isFromOrkosi(headers, rawBody, secret) {
  const time = headers['${s.timestamp_header || 'x-webhook-timestamp'}'];
  if (Math.abs(Date.now() / 1000 - Number(time)) > ${s.tolerance_seconds || 300}) return false;
  const want = Buffer.from('v1=' + createHmac('sha256', secret).update(time + '.' + rawBody).digest('hex'));
  return String(headers['${s.signature_header || 'x-webhook-signature'}'] || '')
    .split(/[, ]+/)
    .some((given) => given.length === want.length && timingSafeEqual(Buffer.from(given), want));
}`;

export const whenWords = (from, to) => {
  if (from && to) return from === to ? `of ${fmt.date(from)}` : `from ${fmt.date(from)} to ${fmt.date(to)}`;
  if (from) return `since ${fmt.date(from)}`;
  return to ? `up to ${fmt.date(to)}` : 'in the log';
};
