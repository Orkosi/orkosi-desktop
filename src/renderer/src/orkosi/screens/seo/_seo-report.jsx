/**
 * _seo-report.jsx — what the Backlinks and Competitors tabs share: one bought report (what is kept of it, or the
 * priced button that buys it), the calm words of a refusal, and the gate that reads whether the explorer is
 * switched on at all before any report is asked for.
 *
 *   GET /api/marketing/seo/explorer/options?site_id=   `{ configured, countries, cache_hours, max_competitors, site }`
 *   GET /api/marketing/seo/explorer/<path>?site_id=    `missing: true` when nothing is kept; `fetch=true` buys it,
 *                                                       `refresh=true` buys it anew
 */
import { api, itemOf } from '../../api.js';
import { Empty, Icon, Load, Panel, Skeleton, fmt, useAct, useLoad } from '../../kit.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { REFUSAL_WORDS, errorKind, freshnessWords } from './_seo-explorer-model.js';
import './seo-b.css';

/** A report the data source refused: the calm words of that refusal, and a retry only when one makes sense. */
export function Refused({ error, onRetry }) {
  const kind = errorKind(error);
  const words = REFUSAL_WORDS[kind] || REFUSAL_WORDS.other;
  return (
    <div className="se-refused" role="alert" data-state="error" data-kind={kind}>
      <p>
        <strong>{words.title}</strong>
      </p>
      <p className="muted">{words.words || error?.message || 'Something went wrong while reading it.'}</p>
      {words.retry && (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          <Icon name="refresh-cw" /> Try again
        </button>
      )}
    </div>
  );
}

/**
 * Whether the link and ranking reports are switched on for this Orkosi, read once before anything is asked for.
 * `children(options)` draws the tab with what the server allows (countries, how many competitors, the site).
 */
export function ExplorerGate({ site, children }) {
  const read = useLoad(() => api.get('/marketing/seo/explorer/options', { site_id: site.id }), [site.id]);
  if (read.error) return <Refused error={read.error} onRetry={() => read.reload()} />;
  return (
    <Load state={read} skeleton={<Skeleton tiles={3} />}>
      {(body) => {
        const options = itemOf(body) || {};
        if (!options.configured)
          return (
            <Panel title="Not switched on">
              <Empty icon="search" title={REFUSAL_WORDS.gate.title}>
                {REFUSAL_WORDS.gate.words}
              </Empty>
            </Panel>
          );
        return children(options);
      }}
    </Load>
  );
}

/**
 * One bought report: what is kept of it, or the button that buys it. `children(body)` draws it. `prices` and
 * `priceKey` name the price of a new read; the press re-reads the prices and asks with what it read. `query` is
 * what the read depends on besides the site (the country of the results).
 */
export function Report({ site, title, hint, path, query = {}, prices, priceKey, flush = false, skeleton, actions = null, children }) {
  const asked = JSON.stringify(query);
  const read = useLoad(() => api.get(`/marketing/seo/explorer/${path}`, { site_id: site.id, ...query }), [site.id, path, asked]);
  const paid = usePaidAsk(prices);
  const { run, busy } = useAct();
  const meta = read.data?.meta || itemOf(read.data) || {};
  const missing = Boolean(meta.missing || itemOf(read.data)?.missing);
  const price = prices.report(priceKey);
  const buy = async () => {
    const what = missing ? 'fetch' : 'refresh';
    const yes = await paid.askAtPress({
      pick: (p) => p.reports?.[priceKey],
      title: `Read ${title.toLowerCase()}?`,
      yes: missing ? 'Read it' : 'Read again',
      effects: [
        'Orkosi asks its search data source once and keeps the answer',
        missing ? 'Opening the report again later is free' : 'The kept report is replaced by the new one; opening it again later is free',
      ],
    });
    if (!yes) return;
    const out = await run(() => api.get(`/marketing/seo/explorer/${path}`, { site_id: site.id, ...query, [what]: true }));
    if (!out) return;
    read.setData(out);
    prices.reload(true);
  };
  const old = freshnessWords(meta);
  const when = meta.fetched_at ? `Read ${fmt.ago(meta.fetched_at)}.` : hint;
  return (
    <Panel
      title={title}
      hint={old ? `${when} ${old}` : when}
      flush={flush && !missing && !read.error}
      actions={
        <>
          {actions}
          {!missing && read.data !== undefined && (
            <PricedButton prices={prices} price={price} label="Read again" icon="refresh-cw" disabled={busy} onPress={buy} />
          )}
        </>
      }
    >
      {paid.asking}
      {read.error ? (
        <Refused error={read.error} onRetry={() => read.reload()} />
      ) : (
        <Load
          state={read}
          skeleton={skeleton}
          isEmpty={() => missing}
          empty={
            <div className="se-buy" data-state="empty">
              <p className="muted">Not read yet. Nothing is charged until you press the button.</p>
              <PricedButton prices={prices} price={price} label="Read it" primary disabled={busy} onPress={buy} />
            </div>
          }
        >
          {children}
        </Load>
      )}
    </Panel>
  );
}
