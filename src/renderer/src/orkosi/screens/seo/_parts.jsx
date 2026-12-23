/**
 * _parts.jsx — what the Organic SEO screens share: the price of a press that spends, in credits as the website says
 * it and stated before it is pressed; a score as a number with its tone; and a few words for the states shown.
 *
 *   GET /api/marketing/seo/prices             before the website is analysed: `{ balance_credits, actions, reports }`
 *   GET /api/marketing/seo/sites/:id/prices   for this website (its plan, its keywords, its questions)
 */
import { api, itemOf } from '../../api.js';
import { Icon, fmt, useConfirm, useLoad } from '../../kit.jsx';

/** The prices of a website's actions, read once per screen: `prices.action('audit')`, `prices.report('backlinks')`. */
export function useSeoPrices(siteId) {
  const read = useLoad(() => api.get(siteId ? `/marketing/seo/sites/${siteId}/prices` : '/marketing/seo/prices'), [siteId]);
  const data = itemOf(read.data) || {};
  return {
    ready: !read.loading,
    balance: data.balance_credits ?? null,
    action: (key) => data.actions?.[key] || null,
    report: (key) => data.reports?.[key] || null,
    reload: read.reload,
  };
}

/** "4 credits", "from 2 credits" (it depends on what is found), "free", or "" while the price is not known. */
export function creditWords(price) {
  if (!price) return '';
  if (price.free) return 'free';
  if (price.credits === null || price.credits === undefined) return '';
  const n = `${fmt.num(price.credits)} credit${Number(price.credits) === 1 ? '' : 's'}`;
  return price.open ? `from ${n}` : price.exact === false ? `about ${n}` : n;
}

/** The same for a button: " (4 credits)" or "". */
export const inBrackets = (price) => (creditWords(price) ? ` (${creditWords(price)})` : '');

/** The sentence a question ends with: what it costs and what is left. */
export function costSentence(price, balance) {
  const words = creditWords(price);
  if (words === 'free') return 'This one is free.';
  const left = balance === null || balance === undefined ? '' : ` You have ${fmt.num(balance)}.`;
  return words ? `It costs ${words}.${left}` : `It is paid from your credits.${left}`;
}

/** Asks before a press that spends: `if (await ask({ title, body, yes, price, balance })) …`; draw `asking`. */
export function useSpend() {
  const [confirm, asking] = useConfirm();
  const ask = ({ title, body = '', yes, price, balance }) =>
    confirm({ title, body: `${body} ${costSentence(price, balance)}`.trim(), yes });
  return [ask, asking, confirm];
}

/** The tone of a score out of 100. */
export const scoreTone = (score) => {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) return undefined;
  return Number(score) >= 80 ? 'ok' : Number(score) >= 50 ? 'warn' : 'bad';
};

/** A score out of 100 as a large number. */
export function Score({ value, label = 'Score' }) {
  const tone = scoreTone(value);
  return (
    <div className={`se-score ${tone ? `is-${tone}` : ''}`}>
      <strong>{tone ? Math.round(Number(value)) : 'None'}</strong>
      <span className="muted">{label}</span>
    </div>
  );
}

const isSet = (v) => v !== null && v !== undefined && v !== '';
/** A number of a table, or nothing at all when it is not known. */
export const numOr = (value, words = '') => (isSet(value) ? fmt.num(value) : words);
/** A share the server writes whole (12.4 → 12.4%). */
export const share = (value) => (isSet(value) ? (Number(value) === 0 ? '0%' : fmt.pct(value, true)) : 'Not known');

/** A keyword's position, as words: "12", "Not in the results", "Not checked yet". */
export function positionWords(kw) {
  if (isSet(kw.current_position)) return String(kw.current_position);
  if (!kw.last_checked_at) return 'Not checked yet';
  return kw.last_check_depth ? `Not in the first ${kw.last_check_depth}` : 'Not in the first 100';
}

/** How a position moved since the check before: "up 3" (a smaller position is a better one), "" when it is not known. */
export function deltaWords(kw) {
  if (!isSet(kw.current_position) || !isSet(kw.previous_position)) return '';
  const moved = Number(kw.previous_position) - Number(kw.current_position);
  return moved === 0 ? '' : moved > 0 ? `up ${moved}` : `down ${-moved}`;
}

/** The lines of a textarea as a list of distinct, trimmed words. */
export const linesOf = (text) => [
  ...new Set(
    String(text || '')
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

/** The host of an address, for a sentence. */
export const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '');
  }
};

/** A small button of a table's row, named for a screen reader. Pressing it never opens the row. */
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
