/**
 * r2-mail-dash.jsx: the drawings of the e-mail dashboards: a funnel of steps, the audience as one bar of its parts,
 * the sender's state and day, the rates of what came back. Plain markup and the kit's Meter; every figure comes in
 * from r2-mail-model.js, so nothing is computed here.
 */
import { Icon, Meter, fmt } from '../../kit.jsx';
import { senderDay, senderWords } from './r2-mail-model.js';
import './email.css';
import './r2-mail.css';

/**
 * Steps that narrow: each a bar as long as its share of the first, its count and its rate.
 * @param {{ steps: { id: string, label: string, value: number, part: number|null, rate: number|null }[], label: string }} props
 */
export function Funnel({ steps, label }) {
  if (!steps.some((s) => s.value > 0)) return <p className="ok-none muted">Nothing was sent in this period yet.</p>;
  return (
    <dl className="rm-funnel" aria-label={label}>
      {steps.map((s, i) => (
        <div key={s.id} className="rm-funnel-step">
          <dt className="rm-funnel-label">{s.label}</dt>
          <dd className={`rm-funnel-bar is-${i}`} aria-hidden="true">
            <span style={{ width: `${Math.round((s.part || 0) * 1000) / 10}%` }} />
          </dd>
          <dd className="rm-funnel-num">
            <strong>{fmt.num(s.value)}</strong>
            {s.rate !== null && s.rate !== undefined && <span className="muted">{fmt.pct(s.rate)}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One bar of parts and the legend under it. */
export function Stack({ parts, total, label }) {
  if (!total) return <p className="ok-none muted">No contacts yet.</p>;
  return (
    <div>
      <div className="rm-stack" role="img" aria-label={label}>
        {parts.map((p) =>
          p.value > 0 ? (
            <span
              key={p.id}
              className={`is-part-${p.id}`}
              style={{ width: `${Math.round((p.part || 0) * 1000) / 10}%` }}
              title={`${p.label}: ${fmt.num(p.value)}`}
            />
          ) : null,
        )}
      </div>
      <ul className="rm-key">
        {parts.map((p) => (
          <li key={p.id} className={`is-part-${p.id}`}>
            {p.label} <span className="num">{fmt.num(p.value)}</span>
            {p.part !== null && <span className="muted">{fmt.pct(p.part)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The sender's state as the website says it, and the day's meter under it. */
export function SenderHealth({ sender, quota, price }) {
  const words = senderWords(sender);
  const day = senderDay(quota);
  return (
    <div className="ok-stack">
      <p className={`rm-line is-${words.tone}`} data-mode={words.mode}>
        <Icon name={words.icon} />
        <span>{words.sentence}</span>
      </p>
      {day ? (
        <div className="rm-day">
          <Meter value={day.used} of={day.daily} />
          <span className="muted">
            {fmt.num(day.used)} of {fmt.num(day.daily)} e-mails sent in the last 24 hours; {fmt.num(day.left)} can still leave today.
            {price?.credits_per_email ? ` ${price.credits_per_email} credits an e-mail.` : ''}
          </span>
        </div>
      ) : (
        <span className="muted">No daily limit is set for this sender yet.</span>
      )}
    </div>
  );
}

/** What came back, each as a count, its share of the sent and a small meter. */
export function ReturnRates({ rates }) {
  return (
    <div className="rm-rates">
      {rates.map((r) => (
        <div key={r.id} className="rm-rate">
          <span>
            <span>{r.label}</span>
            <strong className={r.tone ? `is-${r.tone}` : ''}>
              {fmt.num(r.count)}
              {r.pct !== null && r.count > 0 && <span className="muted"> · {fmt.pct(r.pct, true)}</span>}
            </strong>
          </span>
          <Meter value={r.pct ?? 0} of={100} tone={r.tone || 'ok'} />
        </div>
      ))}
    </div>
  );
}
