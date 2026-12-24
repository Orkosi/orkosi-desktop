/**
 * _meter.jsx — Billing › Meter: what the plan includes (requests, bandwidth, storage, build minutes, credits) and how
 * much of it this month has used, for the account and for each product.
 * Route: GET /billing/meter (its alerts and spending limit: r2-acct-meter.jsx).
 */
import { api, itemOf } from '../../api.js';
import { Load, Meter, Panel, fmt, useLoad } from '../../kit.jsx';
import { count, known } from './_words.js';
import { Alerts, SpendCap } from './r2-acct-meter.jsx';

const amount = (n, unit) => {
  const v = Number(n) || 0;
  const words = v > 0 && v < 1 ? v.toFixed(2) : count(v);
  return unit === 'calls' ? words : `${words} ${unit}`;
};

function Lines({ meters }) {
  return (
    <div className="bl-bars">
      {Object.entries(meters || {}).map(([key, m]) => {
        const over = Number(m.overage?.excess ?? m.over) || 0;
        const cost = Number(m.overage?.overage_cost_usd) || 0;
        return (
          <div key={key} className="bl-bar">
            <span>{m.label}</span>
            <span className="muted">
              {m.metered === false
                ? 'not measured yet'
                : `${amount(m.used, m.unit)} of ${m.unlimited || known(m.included) === null || Number(m.included) < 0 ? 'no limit' : amount(m.included, m.unit)}`}
            </span>
            {m.metered !== false && !m.unlimited && <Meter value={m.used} of={m.included} />}
            {over > 0 && (
              <span className="muted bl-over">
                {amount(over, m.unit)} over what is included{cost > 0 ? `, ${fmt.money(cost * 100)}` : ''}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Allowances() {
  const state = useLoad(() => api.get('/billing/meter'), []);
  return (
    <Load state={state}>
      {(body) => {
        const data = itemOf(body) || {};
        const again = () => state.reload(true);
        return (
          <div className="ok-stack">
            <Alerts alerts={data.alerts} meters={data.meters} onChanged={again} />
            <Panel
              title="What your plan includes"
              hint={`${data.plan_name || 'Your plan'}: used so far this period. Past an allowance, use is paid from your credits.`}
            >
              <Lines meters={data.meters} />
            </Panel>
            {(data.products || []).map((p) => (
              <Panel key={p.product_id} title={p.name} hint={p.plan_name ? `On ${p.plan_name}` : ''}>
                <Lines meters={p.meters} />
              </Panel>
            ))}
            <SpendCap cap={data.spend_cap} onChanged={again} />
          </div>
        );
      }}
    </Load>
  );
}
