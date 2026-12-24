/**
 * r2-acct-account.jsx — the parts the account pages draw as the website does: the activity as a timeline (a rail,
 * a round mark per kind, the sentence, then when · who · kind), the week of an agent's credits as bars, and what
 * the next product adds to the bill. r2-acct-account.js works out the words.
 * Routes: GET /persona-agents/spend/daily?days=7, GET /billing/products/quote.
 */
import { api, itemOf, listOf } from '../../api.js';
import { Chart, Icon, Load, Panel, Skeleton, fmt, useLoad } from '../../kit.jsx';
import { useCredits } from './_parts.jsx';
import { KINDS } from './_activity.js';
import { secondLine, startWords, weekOfCredits } from './r2-acct-account.js';
import { usd } from '../billing/_words.js';
import './r2-acct.css';

const kindLabel = (kind) => KINDS.find((k) => k.value === kind)?.label || fmt.words(kind);

/**
 * The activity as a timeline. `items`: [{ id, icon, tone, words, who, row, onOpen }].
 */
export function Timeline({ items, label }) {
  return (
    <ol className="ra-timeline" aria-label={label} data-testid="activity-timeline">
      {items.map((item) => (
        <li key={item.id} data-kind={item.row.kind}>
          <span className={`ra-timeline-mark ${item.tone ? `is-${item.tone}` : ''}`} aria-hidden="true">
            <Icon name={item.icon} size={14} />
          </span>
          <div className="ra-timeline-words">
            {item.onOpen ? (
              <button type="button" className="ac-line-open" onClick={item.onOpen}>
                {item.words}
              </button>
            ) : (
              <span className="ac-line-title">{item.words}</span>
            )}
            <span className="muted">
              <time dateTime={item.row.created_at} title={fmt.time(item.row.created_at)}>
                {fmt.ago(item.row.created_at)}
              </time>
              {secondLine('', item.who, kindLabel(item.row.kind)) ? ` · ${secondLine('', item.who, kindLabel(item.row.kind))}` : ''}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The last seven days of every agent's credits, on the first view: the bars, the total, the days without spend. */
export function WeekBars() {
  const credits = useCredits();
  const daily = useLoad(() => api.get('/persona-agents/spend/daily', { days: 7 }), []);
  return (
    <Load state={daily} skeleton={<Skeleton card />}>
      {(body) => {
        const week = weekOfCredits(listOf(body));
        const title = week.days > 0 ? `The last ${week.days === 7 ? 'seven' : week.days} days` : 'The last seven days';
        return (
          <Panel
            title={title}
            hint={
              week.empty ? 'No credits used by your agents in these days.' : `${credits(week.totalCents)} in ${fmt.num(week.turns)} turns.`
            }
            label="Credits per day"
          >
            <div data-testid="agents-week">
              {week.days > 0 ? (
                <Chart
                  kind="bars"
                  height={120}
                  label="Credits per day"
                  format={(v) => credits(v)}
                  series={[{ label: 'Credits', points: week.points.map((p) => ({ x: p.x, y: p.y })) }]}
                />
              ) : (
                <p className="muted">The server named no day yet.</p>
              )}
            </div>
          </Panel>
        );
      }}
    </Load>
  );
}

/** What starting the next product adds to the bill, in the server's words, beside "New product". */
export function NextProductWords() {
  const quote = useLoad(() => api.get('/billing/products/quote').catch(() => null), []);
  const words = startWords(itemOf(quote.data), usd);
  if (!words) return null;
  return (
    <p className="muted ra-next-price" data-testid="next-product-price">
      {words}
    </p>
  );
}
