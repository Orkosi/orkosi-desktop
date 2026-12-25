/**
 * chat-meter.js — the words of the small meter by the message box: how much of what the model can hold is in use
 * and what the conversation has cost, both from the tool's own figures only. A figure the tool never gave is not
 * shown at all; nothing is estimated here.
 */
import { fmt } from './orkosi/format.js';

/** 45200 → "45k". */
export const short = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/**
 * The cost in the person's words: the tool reports it in dollars; under a cent it is said so.
 * @param {unknown} cost dollars, as the tool reported it
 * @returns {string|null} null when the tool gave no figure
 */
export function costWords(cost) {
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) return null;
  if (cost === 0) return fmt.money(0, 'USD');
  if (cost < 0.01) return `under ${fmt.money(1, 'USD')}`;
  return fmt.money(Math.round(cost * 100), 'USD');
}

/**
 * The meter of the context: its share and its words, or null when the tool gave no limit.
 * @param {{ tokens?: number|null, window?: number|null, model?: string|null }|null} usage
 */
export function contextWords(usage) {
  if (!usage?.window || typeof usage.tokens !== 'number' || !(usage.tokens >= 0)) return null;
  const share = Math.max(0, Math.min(1, usage.tokens / usage.window));
  const percent = Math.round(share * 100);
  return {
    share,
    percent,
    tone: percent >= 90 ? 'full' : percent >= 70 ? 'high' : '',
    words: `${percent}% of what the tool can hold is in use (${short(usage.tokens)} of ${short(usage.window)} tokens)`,
  };
}
