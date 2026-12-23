/**
 * _price.jsx — the ONE price gate of the Organic SEO screens (SEO, Blog, Brand radar): a button that waits for its
 * price, re-reads it at the press, says on the screen when the price could not be read, and asks with what the
 * press does, what it costs and what is left. Nothing spends unless the person pressed a button that states its
 * price. Modelled on the website's seo/prices/PricedButton.jsx, useSeoPaidAsk.jsx and priceWords.js; the pure words
 * are in ./_price-words.js.
 *
 *   const prices = useSeoPrices(site.id);                       // ./_parts.jsx: { loading, failed, rereading, balance, action, report, reload, recount }
 *   const paid = usePaidAsk(prices);                            // the question before a press that spends
 *   <PricedButton prices={prices} price={prices.action('audit')} label="Run audit" icon="clipboard-check" primary
 *     onPress={async () => {
 *       // the price is read again at the press: only what THIS press read is stated and asked
 *       const yes = await paid.askAtPress({ pick: (p) => p.actions?.audit, title: 'Run a new audit?', yes: 'Run audit',
 *                                           effects: ['The website is read again, page by page, and scored'] });
 *       if (yes) run();
 *     }} />
 *   {paid.asking}
 *
 *   paid.ask({ title, effects, yes, price, balance?, danger?, body? })  → Promise<boolean>: asks with the price given;
 *                                 with none to state it says so (a toast) and answers false, so nothing is spent behind it
 *   paid.askAtPress({ pick, …the same })  reads the prices again, `pick(fresh)` finds the price in the answer
 *   usePricedPress(prices, price)  the gate of a form whose Enter key starts the work: `press.run(go)`; hand it to
 *                                 the button as `press`
 *   <PriceNote press={press} />    the line under a button whose price could not be read and is not being read again
 *
 * What a button does follows where it stands with its price (priceGate):
 *   priced     "Run audit · about 51 credits": the press goes on
 *   reading    "Run audit", disabled, hover text: the price is being read
 *   unpriced   the server has no price to state: disabled, the hover text says so
 *   unread     "Run audit · price not read, trying again" while the page reads again by itself, "Run audit · price not
 *              read" once it stopped; the press reads the prices again and starts nothing
 */
import { useCallback, useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Icon, Modal } from '../../kit.jsx';
import { NO_PRICE, askCost, balanceWords, buttonParts, priceGate, unreadPriceText } from './_price-words.js';
import './price.css';

/**
 * @param {{ loading?: boolean, failed?: boolean, rereading?: boolean, reload?: () => Promise<object|null> }|null} prices
 * @param {object|null|undefined} price the price one press states; null while it is not read
 * @returns {{ state: 'priced'|'reading'|'unpriced'|'unread', price: object|null, waits: boolean, hint: string|null,
 *             rereading: boolean, run: (go: () => unknown) => Promise<unknown> }}
 */
export function usePricedPress(prices, price) {
  const { toast } = useOrkosi();
  const state = priceGate(price, Boolean(prices?.loading));
  const reload = prices?.reload;
  const [again, setAgain] = useState(false);
  const run = useCallback(
    async (go) => {
      if (state === 'priced') return go?.();
      // being read, or no price set: the button is disabled, and the Enter key of its form ends here too
      if (state !== 'unread' || again) return undefined;
      setAgain(true);
      try {
        const fresh = reload ? await reload() : null;
        toast(fresh ? NO_PRICE.shown : NO_PRICE.unread, fresh ? 'ok' : 'error');
      } finally {
        setAgain(false);
      }
      return undefined;
    },
    [state, again, reload, toast],
  );
  return {
    state,
    price: state === 'priced' ? price : null,
    waits: state === 'reading' || state === 'unpriced' || again,
    hint: state === 'priced' ? null : NO_PRICE[state],
    rereading: state === 'unread' && Boolean(prices?.rereading),
    run,
  };
}

/**
 * @param {object} props
 * @param {object|null} [props.prices] what reads the prices (useSeoPrices)
 * @param {object|null} [props.price] the price this press states
 * @param {ReturnType<typeof usePricedPress>|null} [props.press] the gate of a form that owns the press
 * @param {string} props.label the words of the button; the price follows them
 * @param {string} [props.icon] a glyph before the words
 * @param {boolean} [props.bare] the label stands alone: the work is on its way ("Running…"), or nothing is priced yet
 * @param {() => unknown} [props.onPress] runs only when the button states its price
 * @param {boolean} [props.disabled] the caller's own reasons (busy, nothing typed)
 * @param {boolean} [props.primary] @param {boolean} [props.danger] @param {boolean} [props.ghost] @param {boolean} [props.small]
 * @param {string} [props.title] the hover text once the price is on the button
 */
export function PricedButton({
  prices = null,
  price = null,
  press: given = null,
  label,
  icon,
  bare = false,
  onPress,
  disabled = false,
  primary = false,
  danger = false,
  ghost = false,
  small = true,
  title,
  className = '',
  type = 'button',
}) {
  const own = usePricedPress(prices, price);
  const press = given || own;
  const hint = bare || press.state === 'priced' ? title : press.hint;
  // no price could be read: the button says so in words, a hover text is not always there
  const unread = !bare && press.state === 'unread' ? unreadPriceText(press.rereading) : null;
  const words = bare ? { label, after: null } : buttonParts(label, press.price, unread);
  const look = ['btn', small && 'btn-sm', primary && 'btn-primary', danger && 'btn-danger', ghost && 'btn-ghost', 'se-priced', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type={type}
      className={look}
      disabled={disabled || press.waits}
      title={hint || undefined}
      data-price-state={press.state}
      onClick={type === 'submit' ? undefined : () => press.run(onPress)}
    >
      {icon && <Icon name={icon} />}
      <span className="se-priced-words">
        <span>{words.after ? `${words.label} ` : words.label}</span>
        {/* a price is a few words and never breaks: however narrow the button, it is one line under the label */}
        {words.after && <span className={unread ? 'se-priced-unread' : 'se-priced-after'}>{words.after}</span>}
      </span>
    </button>
  );
}

/** The line under a paid button whose price could not be read and is not being read again by itself. */
export function PriceNote({ press }) {
  if (!press || press.state !== 'unread' || press.rereading) return null;
  return (
    <p className="se-note" role="status">
      We could not read the price of this, so it cannot be started yet. Nothing was started and nothing was charged. Press the button to
      read the price again; if it still shows none, come back in a few minutes.
    </p>
  );
}

/** The cost and the balance, as the lines at the foot of the question. */
function CostLines({ cost, price }) {
  const note = price?.ceiling
    ? 'You are charged what the work costs, and never more than this.'
    : price?.open
      ? 'Part of this price is set by the data source when it answers, so the charge can be higher.'
      : null;
  return (
    <dl className="se-cost">
      <div>
        <dt>Cost</dt>
        <dd>{cost.words}</dd>
      </div>
      {cost.balance !== null && (
        <div>
          <dt>Balance</dt>
          <dd className={cost.short ? 'se-warn' : ''}>
            {balanceWords(cost.balance)}
            {cost.short ? '. That is less than this costs.' : '.'}
          </dd>
        </div>
      )}
      {note && <p className="muted se-cost-note">{note}</p>}
    </dl>
  );
}

/**
 * The question a paid press asks: what it does (`effects`, one line each), what it costs and what is left. The
 * request leaves only on the dialog's own button; one press never spends.
 * @param {ReturnType<typeof import('./_parts.jsx').useSeoPrices>|null} prices
 */
export function usePaidAsk(prices) {
  const { toast } = useOrkosi();
  const [asked, setAsked] = useState(null);
  const balanceNow = prices?.balance;
  const ask = useCallback(
    ({ title, body = '', effects = [], yes = 'Yes', price, balance, danger = false }) => {
      const cost = price === undefined ? null : price;
      // no figure to state: no question, and nothing can be spent behind it
      if (priceGate(cost) !== 'priced') {
        toast(NO_PRICE.unread);
        return Promise.resolve(false);
      }
      return new Promise((resolve) =>
        setAsked({
          title,
          body,
          effects,
          yes,
          danger,
          price: cost,
          cost: askCost(cost, balance === undefined ? balanceNow : balance),
          resolve,
        }),
      );
    },
    [toast, balanceNow],
  );
  const reload = prices?.reload;
  const askAtPress = useCallback(
    async ({ pick, ...rest }) => {
      const fresh = reload ? await reload() : null;
      // only what this press read: a read that failed states nothing, whatever the page read before it
      const now = fresh ? pick(fresh) || null : null;
      return ask({ ...rest, price: priceGate(now) === 'priced' ? now : null, balance: fresh ? (fresh.balance_credits ?? null) : null });
    },
    [ask, reload],
  );
  const answer = (yes) => {
    asked?.resolve(yes);
    setAsked(null);
  };
  const asking = asked ? (
    <Modal title={asked.title} onClose={() => answer(false)} onSubmit={() => answer(true)} yes={asked.yes} danger={asked.danger}>
      {asked.body && <p>{asked.body}</p>}
      {asked.effects.length > 0 && (
        <ul className="se-effects">
          {asked.effects.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <CostLines cost={asked.cost} price={asked.price} />
    </Modal>
  ) : null;
  return { ask, askAtPress, asking };
}
