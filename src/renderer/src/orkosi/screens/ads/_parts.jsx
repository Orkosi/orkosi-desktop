/**
 * _parts.jsx — what the Paid Ads screens share: an amount typed in whole money and kept in cents, the names of the
 * networks and of a campaign's states, what a paid writing costs, and the call that puts a campaign live, which the
 * server answers in steps until it is done.
 *
 *   GET /api/marketing/prices   the list prices by key (`ads.creative_copy`, `ads.creative_image` …), in USD
 */
import { api, listOf } from '../../api.js';
import { Badge, Icon, fmt, useLoad } from '../../kit.jsx';

const NETWORKS = {
  meta: 'Meta',
  google: 'Google Ads',
  linkedin: 'LinkedIn Ads',
  pinterest: 'Pinterest Ads',
  x: 'X Ads',
  reddit: 'Reddit Ads',
  microsoft: 'Microsoft Advertising',
  tiktok: 'TikTok Ads',
  openai: 'OpenAI Ads',
  snapchat: 'Snapchat Ads',
  amazon: 'Amazon Ads',
  tradedesk: 'The Trade Desk',
};
export const networkWords = (id) => NETWORKS[id] || fmt.words(id);

const STATUS = {
  draft: ['muted', 'Draft'],
  pending: ['warn', 'Being reviewed'],
  active: ['ok', 'Running'],
  paused: ['warn', 'Paused'],
  completed: ['muted', 'Finished'],
  archived: ['muted', 'Archived'],
  error: ['bad', 'Has a problem'],
};
export function Status({ value }) {
  const [tone, words] = STATUS[value] || ['muted', fmt.words(value)];
  return <Badge tone={tone}>{words}</Badge>;
}

/** What a campaign is for, without the network's code word (`OUTCOME_TRAFFIC` → Traffic). */
export const goalWords = (id) =>
  fmt.words(
    String(id || '')
      .replace(/^OUTCOME_/, '')
      .toLowerCase(),
  );
/** A button of an ad, as people read it (`LEARN_MORE` → Learn more). */
export const ctaWords = (id) => (id === 'NO_BUTTON' ? 'No button' : fmt.words(String(id || '').toLowerCase()));

export const isSet = (v) => v !== null && v !== undefined && v !== '';
/** The currency the ad accounts share (a sum over them is in it); undefined when they differ or none is known. */
export const adsCurrencyOf = (accounts) => {
  const codes = [...new Set((accounts || []).map((a) => String(a?.currency || '').toUpperCase()).filter(Boolean))];
  return codes.length === 1 ? codes[0] : undefined;
};
export const money = (cents, currency) => (isSet(cents) ? fmt.money(cents, currency) : '');
/** An amount for the side of a chart, where cents have no room. */
export const roundMoney = (cents, currency) => fmt.money(Number(cents) || 0, currency, { round: true });
export const count = (v) => (isSet(v) ? fmt.num(v) : '0');

/** Cents as the text of a field ("12.5"), and the text back as cents (null when it is empty or not a number). */
export const toText = (cents) => (isSet(cents) ? String(Number(cents) / 100) : '');
export function toCents(text) {
  const s = String(text ?? '')
    .replace(',', '.')
    .trim();
  return s && Number.isFinite(Number(s)) ? Math.round(Number(s) * 100) : null;
}

/** A field for an amount of money. */
export function Amount({ value, onChange, currency = 'USD', label, placeholder }) {
  return (
    <span className="ad-amount">
      <input
        className="input"
        type="number"
        min={0}
        step="0.01"
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="muted">{currency}</span>
    </span>
  );
}

/** What a campaign may spend, in words. */
export function budgetWords(c) {
  if (Number(c.daily_budget_cents) > 0) return `${money(c.daily_budget_cents, c.currency)} a day`;
  if (Number(c.lifetime_budget_cents) > 0) return `${money(c.lifetime_budget_cents, c.currency)} in total`;
  const sets = c.ad_set_budgets;
  if (Number(sets?.daily_cents) > 0) return `${money(sets.daily_cents, c.currency)} a day over its ad sets`;
  return 'No budget yet';
}

/** The price of a paid piece of work, in cents, or null while it is not known. */
export function usePrices() {
  const read = useLoad(() => api.get('/marketing/prices'), []);
  return (key) => {
    const row = listOf(read.data).find((p) => p?.key === key);
    return isSet(row?.usd) ? Math.round(Number(row.usd) * 100) : null;
  };
}
export const costWords = (cents) =>
  cents === null ? 'It is paid from your credits.' : `It costs about ${fmt.money(cents)}, from your credits.`;

/**
 * Putting a campaign live is done by the server in steps (`partial: true` while ad sets or ads are left): the same
 * call is sent until nothing is left. Bounded, so a step that never ends is not asked for ever.
 */
export async function untilDone(send) {
  for (let step = 0; step < 400; step += 1) {
    const out = await send();
    if (!out?.partial) return out;
  }
  throw new Error('The network is still taking the campaign. Look again in a few minutes.');
}

/** A small button of a table's row; pressing it never opens the row. */
export function RowButton({ icon, label, onClick, disabled }) {
  return (
    <button
      type="button"
      className="btn btn-sm btn-ghost"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Icon name={icon} />
    </button>
  );
}

export const linesOf = (text) => [
  ...new Set(
    String(text || '')
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];
