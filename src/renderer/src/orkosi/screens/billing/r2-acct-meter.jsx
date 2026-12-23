/**
 * r2-acct-meter.jsx — on Billing › Plan › Meter: the month's usage alerts, each dismissed by one press, and the
 * company's monthly hosting spending limit (the plan default, or its own, in dollars). r2-acct-meter.js works out
 * the words; every number, bound and default is the server's.
 * Routes: GET /billing/meter `alerts` and `spend_cap`; POST /billing/alerts/acknowledge; PUT /billing/infra-spend-cap.
 */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Icon, Panel, useAct } from '../../kit.jsx';
import { Note } from './_parts.jsx';
import { usd } from './_words.js';
import { alertRows, capWords, fieldDollars, parseCap } from './r2-acct-meter.js';
import './r2-acct.css';

/** The alerts of the month that still stand, with the way to the plans when one is about the plan's allowances. */
export function Alerts({ alerts, meters, onChanged }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const rows = alertRows(alerts, meters);
  if (rows.length === 0) return null;
  const dismiss = async (a) => {
    if (await run(() => api.post('/billing/alerts/acknowledge', { metric: a.metric, threshold_pct: a.threshold_pct }))) onChanged();
  };
  return (
    <Note tone="warn" title="Usage alerts">
      <ul className="ra-alerts" data-testid="meter-alerts">
        {rows.map((a) => (
          <li key={`${a.metric}-${a.threshold_pct}`}>
            <span>{a.words}</span>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => dismiss(a)}>
              Dismiss
            </button>
          </li>
        ))}
      </ul>
      {rows.some((a) => a.plan) && (
        <button type="button" className="btn btn-sm" onClick={() => go('plan', { tab: 'plans' })}>
          <Icon name="arrow-up-right" size={12} /> See plans
        </button>
      )}
    </Note>
  );
}

/** The monthly hosting spending limit: read with the meter, written through its own route. */
export function SpendCap({ cap, onChanged }) {
  const { run, busy } = useAct();
  const [draft, setDraft] = useState(fieldDollars(cap?.cap_cents));
  const [error, setError] = useState('');
  useEffect(() => {
    setDraft(fieldDollars(cap?.cap_cents));
  }, [cap?.cap_cents]);
  if (!cap) return null;
  const words = capWords(cap, usd);
  const save = async (cents) => {
    setError('');
    if (
      await run(
        () => api.put('/billing/infra-spend-cap', { cap_cents: cents }),
        cents === null ? 'The plan default applies again.' : 'Limit saved.',
      )
    ) {
      onChanged();
    }
  };
  const submit = (e) => {
    e.preventDefault();
    const read = parseCap(draft, cap.max_cap_cents);
    if (read.error) return setError(read.error);
    return save(read.cents);
  };
  return (
    <Panel
      title="Hosting spending limit"
      hint="One monthly limit for your whole company. It counts hosting past a plan charged at the plan's rates, and rented machines and databases. When it is reached, every environment pauses and rented machines stop; they start again on the 1st, or at the next daily check after you raise the limit. Hosting paid from your credits as it runs, and build minutes, are not counted."
      actions={<Badge tone={words.tone || 'info'}>{words.badge}</Badge>}
      label="Hosting spending limit"
    >
      <form className="ok-form-row ra-cap" onSubmit={submit} data-testid="spend-cap">
        <Field label="Monthly limit (USD)" error={error}>
          <input
            className="input"
            inputMode="decimal"
            value={draft}
            placeholder={cap.tier_cap_cents === null || cap.tier_cap_cents === undefined ? 'No limit' : fieldDollars(cap.tier_cap_cents)}
            onChange={(e) => setDraft(e.target.value)}
          />
        </Field>
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
          Save limit
        </button>
        {cap.source === 'tenant' && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(null)}>
            Use plan default
          </button>
        )}
      </form>
      <p className="muted" data-testid="spend-cap-words">
        {words.lines.join(' ')}
      </p>
    </Panel>
  );
}
