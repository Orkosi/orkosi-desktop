/**
 * _parts.jsx — what the Organic SEO screens share: the price of a press that spends, in credits as the website says
 * it and stated before it is pressed; a score as a number with its tone; and a few words for the states shown.
 *
 *   GET /api/marketing/seo/prices             before the website is analysed: `{ balance_credits, actions, reports }`
 *   GET /api/marketing/seo/sites/:id/prices   for this website (its plan, its keywords, its questions)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Icon, fmt, useConfirm } from '../../kit.jsx';
import { priceText } from './_price-words.js';

/** The waits before each read of the series that follows a failed read: 12 in the first minute, 8 in the four after. */
const REREAD_WAITS_MS = [...Array(12).fill(5000), ...Array(8).fill(30000)];

/**
 * The prices of a website's actions, read once per screen: `prices.action('audit')`, `prices.report('backlinks')`.
 *   ready / loading   the first read (or the one after `recount`) is on its way: a paid button waits for it
 *   failed            the last read could not be made; `rereading`: the page reads again by itself, a few times
 *   reload()          reads again; resolves to the fresh `{ balance_credits, actions, reports }`, null when it failed
 *   recount()         what a price counts changed (a keyword tracked): the prices leave the page and are read again
 * A paid button is drawn with `PricedButton` of ./_price.jsx, which reads these.
 */
export function useSeoPrices(siteId) {
  const path = siteId ? `/marketing/seo/sites/${siteId}/prices` : '/marketing/seo/prices';
  const [state, setState] = useState({ data: null, loading: true, failed: false });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = (turn.current += 1);
    try {
      const data = itemOf(await api.get(path)) || null;
      if (mine === turn.current) setState({ data, loading: false, failed: false });
      return data;
    } catch {
      if (mine === turn.current) setState((s) => ({ ...s, loading: false, failed: true }));
      return null;
    }
  }, [path]);
  useEffect(() => {
    setState({ data: null, loading: true, failed: false });
    reload();
  }, [reload]);
  const recount = useCallback(() => {
    setState({ data: null, loading: true, failed: false });
    return reload();
  }, [reload]);
  // after a failed read the page reads again by itself, a few times and only while it is in front
  const { failed, loading } = state;
  const [rereading, setRereading] = useState(false);
  useEffect(() => {
    if (!failed || loading) return undefined;
    let over = false;
    let step = 0;
    let timer = null;
    const next = () => {
      if (over || step >= REREAD_WAITS_MS.length) return setRereading(false);
      setRereading(true);
      timer = setTimeout(async () => {
        step += 1;
        if (over) return;
        if (document.hasFocus()) await reload();
        next();
      }, REREAD_WAITS_MS[step]);
      return undefined;
    };
    next();
    return () => {
      over = true;
      clearTimeout(timer);
      setRereading(false);
    };
  }, [failed, loading, reload]);
  const data = state.data || {};
  return {
    ready: !state.loading,
    loading: state.loading,
    failed: state.failed,
    rereading: state.failed && rereading,
    data: state.data,
    balance: data.balance_credits ?? null,
    action: (key) => data.actions?.[key] || null,
    report: (key) => data.reports?.[key] || null,
    reload,
    recount,
  };
}

/**
 * "4 credits", "about 4 credits", "from 2 credits" (it depends on what is found), "at most 6 credits" (a ceiling the
 * charge is held to), "free", or "" while the price is not known (./_price-words.js priceText).
 */
export const creditWords = priceText;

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
