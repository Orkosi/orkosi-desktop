/**
 * _budget-side.jsx — beside the campaigns of the Budget tab: the spend of the chosen campaign day by day and summed
 * up, the timeline of what happened to the budgets (alerts, pauses at the cap, changes), and the daily ad allowance
 * the plan includes when the ads run on the account Orkosi shares.
 *
 *   GET /api/marketing/ads/campaigns/:id/metrics?from&to&granularity=day    `{ series: [{ date, spend_cents, … }] }`
 *   GET /api/marketing/ads/money-rail/usage?product_slug                      the caps of the day and today's use
 */
import { call } from '../../../desktop.js';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Icon, Load, Meter, Panel, Skeleton, fmt, useLoad } from '../../kit.jsx';
import { money, roundMoney } from './_parts.jsx';
import { EVENT_LABEL, EVENT_TONE, cumulative, eventSummary, railView } from './_budget-model.js';

export function SpendChart({ campaign, range, days }) {
  const read = useLoad(
    () => api.get(`/marketing/ads/campaigns/${campaign.id}/metrics`, { from: range.from, to: range.to, granularity: 'day' }),
    [campaign.id, range.from, range.to],
  );
  const cur = campaign.currency || 'USD';
  return (
    <Panel title="Spend" hint={`${campaign.name}, the last ${days} days.`}>
      <Load state={read} skeleton={<Skeleton height={180} />}>
        {(body) => {
          const rows = cumulative(body?.series);
          if (!rows.some((r) => r.spend_cents > 0))
            return (
              <Empty icon="gauge" title="No spend yet">
                The network reports what a day cost with a short delay after the campaign is live and read.
              </Empty>
            );
          const last = rows[rows.length - 1];
          return (
            <div className="ok-stack">
              <div className="adb-figures">
                <div>
                  <span className="muted">In these days</span>
                  <strong>
                    {money(
                      rows.reduce((a, r) => a + r.spend_cents, 0),
                      cur,
                    )}
                  </strong>
                </div>
                <div>
                  <span className="muted">
                    {campaign.spend_cap_cents ? `Summed up, cap ${money(campaign.spend_cap_cents, cur)}` : 'Summed up'}
                  </span>
                  <strong>{money(last.cumulative_cents, cur)}</strong>
                </div>
              </div>
              <Chart
                label="Spend by day"
                kind="bars"
                height={140}
                format={(v) => roundMoney(v, cur)}
                series={[{ label: 'A day', points: rows.map((r) => ({ x: r.date, y: r.spend_cents })) }]}
              />
              <Chart
                label="Spend summed up"
                height={140}
                format={(v) => roundMoney(v, cur)}
                series={[{ label: 'Summed up', points: rows.map((r) => ({ x: r.date, y: r.cumulative_cents })) }]}
              />
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}

export function BudgetEvents({ events, items, currency }) {
  const { go } = useOrkosi();
  return (
    <Panel
      title="What happened"
      hint={
        <>
          Alerts, pauses at the cap and changes. They are also sent to your channels under{' '}
          <button type="button" className="adb-link" onClick={() => go('marketing-connections')}>
            Connections
          </button>
          .
        </>
      }
      flush
    >
      {!events?.length ? (
        <Empty icon="history" title="Nothing yet">
          An entry appears when a line is crossed, a cap pauses a campaign, or a budget or cap is changed.
        </Empty>
      ) : (
        <ul className="adb-events">
          {events.map((e) => {
            const camp = items.find((c) => String(c.id) === String(e.campaign_id));
            return (
              <li key={e.id}>
                <div className="adb-events-head">
                  <Badge tone={EVENT_TONE[e.kind] || 'muted'}>{EVENT_LABEL[e.kind] || fmt.words(e.kind)}</Badge>
                  <strong>{e.campaign_name || camp?.name || 'A campaign'}</strong>
                  <span className="muted" title={fmt.time(e.created_at)}>
                    {fmt.ago(e.created_at)}
                  </span>
                </div>
                <span className="muted">{eventSummary(e, camp?.currency || currency, money)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Allowance({ label, used, cap, left, format }) {
  return (
    <div className="adb-bar">
      <div className="adb-bar-head">
        <span>{label}</span>
        <span className="muted">
          {format(used)} of {format(cap)}
        </span>
      </div>
      <Meter value={used} of={cap} />
      <span className="muted">{format(left)} left today</span>
    </div>
  );
}

/** The plan's daily ad allowance on the account Orkosi shares; nothing when the ads run on an account of the workspace's own. */
export function RailMeter() {
  const { product, origin } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/ads/money-rail/usage', { product_slug: product.slug }), [product.slug]);
  if (read.error) return null; // (a plan without the rails or a stage without them: the card has nothing to add)
  if (read.data === undefined) return <Skeleton card />;
  const view = railView(itemOf(read.data));
  if (!view) return null;
  return (
    <Panel title="Ad allowance today" hint="Included in your plan. It resets every day." label="Ad allowance today">
      {view.state === 'locked' && (
        <div className="ok-stack">
          <p className="muted ad-inline">
            <Icon name="lock-keyhole" size={14} /> A daily ad allowance is included in every paid plan.
          </p>
          <div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => (view.upgradeUrl ? call('open:external', `${origin}${view.upgradeUrl}`).catch(() => {}) : null)}
            >
              {view.upgrade}
            </button>
          </div>
        </div>
      )}
      {view.state === 'exempt' && <p className="muted">Your plan has no daily ad limit.</p>}
      {view.state === 'meter' && (
        <div className="ok-stack">
          <p className="muted">
            How much your plan lets you put into ads today and how many new ads you can start. What is not used does not carry over.
          </p>
          <Allowance label="Ad budget" {...view.budget} format={(n) => fmt.money(n)} />
          <Allowance label="New ads" {...view.ads} format={(n) => fmt.num(n)} />
          <p className="muted">
            {fmt.money(view.reserved)} of your credits are set aside for today's ads. What is not used comes back at the end of the day.
          </p>
        </div>
      )}
    </Panel>
  );
}
