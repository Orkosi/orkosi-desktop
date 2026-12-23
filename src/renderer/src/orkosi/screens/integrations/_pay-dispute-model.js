/**
 * _pay-dispute-model.js — what the answer to a dispute shows and sends. The editor holds one text per part of an
 * answer; what goes to the bank is the STORED draft, so a change that is not saved must be saved before it is sent.
 */
import { fmt } from '../../kit.jsx';

const formatDateOnly = fmt.date;
const formatNumber = (n) => fmt.num(n);
const plural = (n, one, many) => `${formatNumber(n)} ${n === 1 ? one : many}`;

/** The texts of the editor: one per part of an answer, '' for a part the draft does not have. */
export function draftForm(evidence) {
  const stored = evidence?.draft?.fields || {};
  return Object.fromEntries((evidence?.fields || []).map((f) => [f.key, stored[f.key] || '']));
}

/** The parts with text, as the route stores them (PUT /evidence { fields, version }). */
export const draftFields = (form) =>
  Object.fromEntries(
    Object.entries(form || {})
      .map(([key, text]) => [key, String(text || '').trim()])
      .filter(([, text]) => text),
  );

/** Does the editor hold something the stored draft does not? */
export function draftChanged(form, evidence) {
  const before = draftFields(draftForm(evidence));
  const now = draftFields(form);
  const keys = new Set([...Object.keys(before), ...Object.keys(now)]);
  return [...keys].some((key) => before[key] !== now[key]);
}

/**
 * The parts a bank expects for this kind of dispute that the editor leaves empty. `still_needed` is worked out by
 * the API from the stored draft: a part filled in since then is no longer missing.
 */
export function draftMissing(form, evidence) {
  const filled = draftFields(form);
  return (evidence?.still_needed || []).filter((f) => !filled[f.key]);
}

/** Why the model did not word the draft, when it did not (POST …/draft `not_by_model`). */
export const NOT_BY_MODEL = Object.freeze({
  switched_off: 'Drafting with the assistant is switched off, so the draft holds the recorded facts only.',
  no_credits: 'The workspace has no credits left, so the draft holds the recorded facts only.',
  model_failed: 'The assistant could not word the draft this time, so it holds the recorded facts only.',
});

/** What the page holds about the disputed payment, as short lines; a part that was not read is said, never left out. */
export function factLines(evidence, money) {
  const lines = [];
  const p = evidence?.payment;
  if (p) {
    const day = p.paid_at ? ` on ${formatDateOnly(p.paid_at)}` : '';
    const card = p.card?.last4 ? `, ${p.card.brand || 'card'} ending in ${p.card.last4}` : '';
    lines.push(`Paid ${money(p.amount, p.currency)}${day}${card}.`);
  }
  const who = evidence?.customer;
  if (who?.email || who?.name) lines.push(`Customer: ${[who.name, who.email].filter(Boolean).join(', ')}.`);
  const sold = (evidence?.sold || []).filter((l) => l.description);
  if (sold.length) lines.push(`Sold: ${sold.map((l) => `${l.quantity > 1 ? `${l.quantity} x ` : ''}${l.description}`).join('; ')}.`);
  const earlier = evidence?.earlier_payments;
  if (earlier)
    lines.push(
      `${plural(earlier.count, 'other payment', 'other payments')}${earlier.more ? ' or more' : ''} by this customer, ${formatNumber(earlier.disputed)} disputed.`,
    );
  if (Number.isInteger(evidence?.messages_read))
    lines.push(`${plural(evidence.messages_read, 'support message', 'support messages')} with this customer read.`);
  (evidence?.not_read || []).forEach((part) => lines.push(`Not read: ${part}.`));
  return lines;
}

/** A part over its length: the bank refuses it, so the page says it before the save. */
export function draftTooLong(form, evidence) {
  return (evidence?.fields || []).find((f) => String(form?.[f.key] || '').trim().length > f.max) || null;
}

/** Who wrote the stored draft, in words. */
export function draftByline(draft) {
  if (!draft) return '';
  const by =
    draft.edited || draft.written_by === 'owner'
      ? 'Edited by you'
      : draft.written_by === 'model'
        ? 'Written by the assistant from the facts below'
        : 'Filled in from the facts below';
  return `${by}. Version ${formatNumber(draft.version)}.`;
}
