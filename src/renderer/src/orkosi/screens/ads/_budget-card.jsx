/**
 * _budget-card.jsx — one campaign on the Budget tab: what it may spend, three bars (spent against its cap, against
 * its lifetime budget, today against its daily budget), its pace (run rate, projected, days), what the pacing
 * warns about, and the Cap and Pause buttons. Pressing the card chooses it for the spend chart beside the list.
 *
 *   POST /api/marketing/ads/campaigns/:id/pause     stops the spending at once; a resume is asked on the campaign's own page
 */
import { api } from '../../api.js';
import { Badge, Icon, Meter, useAct, useConfirm } from '../../kit.jsx';
import { Status, money } from './_parts.jsx';
import { alertTone, barOf, budgetLine, daysWords, projectedLabel } from './_budget-model.js';

/** A bar with its words: what it measures, spent of total, and the share. */
export function Bar({ label, spent, total, currency, alertPct = 80, suffix = '' }) {
  const bar = barOf(spent, total, alertPct);
  if (!bar) return null;
  return (
    <div className="adb-bar">
      <div className="adb-bar-head">
        <span className="muted">{label}</span>
        <span>
          <strong>{money(spent ?? 0, currency)}</strong>{' '}
          <span className="muted">
            of {money(total, currency)}
            {suffix}
          </span>{' '}
          <span className="muted">· {bar.round}%</span>
        </span>
      </div>
      <Meter value={bar.pct} of={100} tone={bar.tone || 'ok'} />
    </div>
  );
}

export default function BudgetCard({ c, selected, onSelect, onCap, onOpen, onChanged }) {
  const cur = c.currency || 'USD';
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const pausedByCap = c.paused_reason === 'spend_cap';
  const alertPct = c.budget_alert_pct || 80;
  const live = Boolean(c.external_id);
  const pause = async () => {
    if (!(await confirm({ title: `Pause "${c.name}"?`, body: 'It stops spending at once. You can resume it any time.', yes: 'Pause it' })))
      return;
    if (await run(() => api.post(`/marketing/ads/campaigns/${c.id}/pause`, {}), 'Paused. It has stopped spending.')) onChanged();
  };
  const stop = (e) => e.stopPropagation();
  return (
    <article
      className={`adb-card ${selected ? 'is-on' : ''}`}
      data-campaign={c.id}
      tabIndex={0}
      onClick={() => onSelect(c)}
      onKeyDown={(e) => e.key === 'Enter' && onSelect(c)}
      aria-pressed={selected}
    >
      {asking}
      <div className="adb-card-head">
        <div>
          <strong>{c.name}</strong>
          <span className="muted">{budgetLine(c, money)}</span>
        </div>
        <div className="ok-actions" onClick={stop} onKeyDown={stop} role="presentation">
          {pausedByCap ? <Badge tone="warn">Paused at the cap</Badge> : <Status value={c.status} />}
          <button type="button" className="btn btn-sm" onClick={() => onCap(c)} aria-label={`Cap of ${c.name}`}>
            <Icon name="settings-2" /> Cap
          </button>
          {live && c.status === 'active' && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={pause} aria-label={`Pause ${c.name}`}>
              <Icon name="pause" /> Pause
            </button>
          )}
          {live && c.status === 'paused' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpen(c.id)}
              title={
                pausedByCap && c.cap_reached && c.auto_pause_at_cap
                  ? 'Raise the cap or turn the pause at the cap off first'
                  : 'Resume it on its page'
              }
              aria-label={`Resume ${c.name}`}
            >
              <Icon name="play" /> Resume
            </button>
          )}
        </div>
      </div>
      <div className="adb-bars">
        <Bar label="Spent of the cap" spent={c.spent_total_cents} total={c.spend_cap_cents} currency={cur} alertPct={alertPct} />
        <Bar
          label="Spent of the lifetime budget"
          spent={c.spent_total_cents}
          total={c.budget?.lifetime_cents}
          currency={cur}
          alertPct={alertPct}
        />
        <Bar
          label="Today of the daily budget"
          spent={c.spent_today_cents}
          total={c.budget?.daily_cents}
          currency={cur}
          alertPct={125}
          suffix=" a day"
        />
        {!c.spend_cap_cents && !c.budget?.lifetime_cents && !c.budget?.daily_cents && (
          <p className="muted ad-problems">No budget yet. Open the campaign to set one.</p>
        )}
      </div>
      <div className="adb-figures">
        <div>
          <span className="muted">Spent in all</span>
          <strong>{live ? money(c.spent_total_cents ?? 0, cur) : 'Not live yet'}</strong>
        </div>
        <div>
          <span className="muted">Run rate</span>
          <strong>
            {live && c.run_rate_cents_per_day !== null && c.run_rate_cents_per_day !== undefined
              ? `${money(c.run_rate_cents_per_day, cur)} a day`
              : '—'}
          </strong>
        </div>
        <div>
          <span className="muted">{projectedLabel(c)}</span>
          <strong>
            {live && c.projected_spend_cents !== null && c.projected_spend_cents !== undefined ? money(c.projected_spend_cents, cur) : '—'}
          </strong>
        </div>
        <div>
          <span className="muted">Days</span>
          <strong>{live ? daysWords(c) : '—'}</strong>
        </div>
      </div>
      {Array.isArray(c.alerts) && c.alerts.length > 0 && (
        <ul className="adb-alerts">
          {c.alerts.map((a) => (
            <li key={a.kind} className={`is-${alertTone(a.kind)}`}>
              <Icon name="triangle-alert" size={12} /> {a.message}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
