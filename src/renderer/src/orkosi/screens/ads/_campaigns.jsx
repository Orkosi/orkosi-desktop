/**
 * _campaigns.jsx — the Campaigns tab of Ads: the last 30 days in numbers, what Orkosi found worth doing, the
 * campaigns (by state and by network, each row with its numbers and its actions: _campaign-table.jsx), and a new
 * one (a draft, which spends nothing until it is published: _campaign-form.jsx).
 *
 *   GET  /api/marketing/ads/campaigns?product&status&provider   the campaigns with their last 7 days and pacing
 *   GET  /api/marketing/ads/metrics/overview?product            impressions, clicks, results, spend by day
 *   GET  /api/marketing/ads/check?product                       findings, each with one thing to do; POST …/check/dismiss
 *   GET  /api/marketing/ads/accounts?product_slug               which networks have an account here (the filter)
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Icon, Load, Panel, Skeleton, Stats, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import CampaignForm from './_campaign-form.jsx';
import CampaignTable from './_campaign-table.jsx';
import { adsCurrencyOf, count, money, networkWords, roundMoney } from './_parts.jsx';

const STATES = [
  { id: '', label: 'All' },
  { id: 'active', label: 'Running' },
  { id: 'paused', label: 'Paused' },
  { id: 'draft', label: 'Drafts' },
];

const KIND = {
  fix: ['bad', 'Needs fixing'],
  cut: ['warn', 'Stop the waste'],
  refresh: ['info', 'Wearing out'],
  restart: ['info', 'Paused too early'],
  scale: ['ok', 'Room to grow'],
};

/** The numbers of a finding as one line, only the ones that say something. */
function numbersLine(n) {
  if (!n) return '';
  const parts = [`Spent ${money(n.spend_cents, n.currency)}`, `${count(n.results)} ${Number(n.results) === 1 ? 'result' : 'results'}`];
  if (n.cost_per_result_cents !== null && n.cost_per_result_cents !== undefined)
    parts.push(`${money(n.cost_per_result_cents, n.currency)} for each`);
  if (n.roas) parts.push(`${Number(n.roas).toFixed(2)}× its cost came back`);
  return parts.join(', ');
}

/** What Orkosi found in the numbers. A change is made only after a question; the rest opens the right place. */
function Check({ onOpen, onChanged, show }) {
  const { product, go } = useOrkosi();
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const [all, setAll] = useState(false);
  const read = useLoad(() => api.get('/marketing/ads/check', { product: product.slug }), [product.slug]);
  const found = read.data?.findings || itemOf(read.data)?.findings || [];
  const act = async (f, a) => {
    if (!a) return undefined;
    if (a.type === 'open_tracking') return go('ads-tracking');
    if (a.type === 'refresh_creative') return show('creatives');
    // (going live again asks its own question on the campaign's page)
    if (!['pause_campaign', 'pause_ad', 'set_budget'].includes(a.type)) return onOpen(a.campaign_id);
    const body =
      a.type === 'set_budget' ? `The daily budget becomes ${money(a.after_cents, f.campaign?.currency)}.` : 'It stops spending at once.';
    if (!(await confirm({ title: `${a.label}?`, body: `${f.title}. ${body}`, yes: a.label }))) return undefined;
    const base = `/marketing/ads/campaigns/${a.campaign_id}`;
    const send = () =>
      a.type === 'pause_campaign'
        ? api.post(`${base}/pause`, {})
        : a.type === 'pause_ad'
          ? api.patch(`${base}/ads/${a.ad_id}`, { status: 'paused' })
          : api.patch(base, { daily_budget_cents: a.after_cents });
    if (await run(send, 'Done.')) {
      read.reload(true);
      onChanged();
    }
    return undefined;
  };
  const dismiss = async (f) => {
    if (await run(() => api.post('/marketing/ads/check/dismiss', { key: f.key }), 'Left out for now.')) read.reload(true);
  };
  const shown = all ? found : found.slice(0, 3);
  return (
    <Panel title="Worth doing" hint="Read from the numbers of your campaigns." flush>
      {asking}
      <Load state={read} skeleton={<Skeleton rows={2} cols={3} />}>
        {() =>
          !found.length ? (
            <p className="ok-none muted">Nothing needs your attention.</p>
          ) : (
            <>
              {shown.map((f) => (
                <div key={f.key} className="ad-finding">
                  <Badge tone={KIND[f.kind]?.[0]}>{KIND[f.kind]?.[1] || fmt.words(f.kind)}</Badge>
                  <span className="ad-two">
                    <strong>{f.title}</strong>
                    <span className="muted ad-wrap">{f.fact}</span>
                    {f.action?.change && <span className="muted ad-wrap">Suggested: {f.action.change}</span>}
                    {f.numbers && <span className="muted ad-wrap">{numbersLine(f.numbers)}</span>}
                  </span>
                  <span className="ad-inline">
                    {f.action?.label && (
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(f, f.action)}>
                        {f.action.label}
                      </button>
                    )}
                    {f.alternative?.label && (
                      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => act(f, f.alternative)}>
                        {f.alternative.label}
                      </button>
                    )}
                    <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => dismiss(f)}>
                      Not now
                    </button>
                  </span>
                </div>
              ))}
              {found.length > 3 && !all && (
                <div className="ad-more">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAll(true)}>
                    {found.length - 3} more {found.length - 3 === 1 ? 'finding' : 'findings'}
                  </button>
                </div>
              )}
            </>
          )
        }
      </Load>
    </Panel>
  );
}

function Overview({ slug, currency }) {
  const read = useLoad(() => api.get('/marketing/ads/metrics/overview', { product: slug }), [slug]);
  return (
    <Load state={read} skeleton={<Skeleton tiles={4} />}>
      {(body) => {
        // (the totals are in the currency of the ad accounts; without one, the account's)
        const t = { ...(body.totals || {}), currency: body.totals?.currency || currency };
        const measured = body.series?.length > 0;
        return (
          <>
            <Stats
              items={[
                {
                  label: 'Spent, 30 days',
                  value: measured ? fmt.money(t.spend_cents || 0, t.currency) : 'Nothing yet',
                  hint: measured ? undefined : 'Nothing has run yet.',
                },
                { label: 'Times shown', value: measured ? count(t.impressions) : '—' },
                {
                  label: 'Clicks',
                  value: measured ? count(t.clicks) : '—',
                  hint: t.ctr ? `${fmt.pct(t.ctr, true)} of the times shown` : undefined,
                },
                {
                  label: 'Results',
                  value: measured ? count(t.conversions) : '—',
                  hint: t.cpa_cents ? `${money(t.cpa_cents, t.currency)} each` : undefined,
                },
              ]}
            />
            {body.series?.length > 1 && (
              <Panel title="Spent by day">
                <Chart
                  label="Spent by day"
                  kind="bars"
                  height={150}
                  format={(v) => roundMoney(v, t.currency)}
                  series={[{ label: 'Spent', points: body.series.map((d) => ({ x: d.date, y: d.spend_cents })) }]}
                />
              </Panel>
            )}
          </>
        );
      }}
    </Load>
  );
}

export default function CampaignsTab({ onOpen, show }) {
  const { product } = useOrkosi();
  const [status, setStatus] = useState('');
  const [network, setNetwork] = useState('');
  const [form, setForm] = useState(null); // 'new' | a campaign to edit
  const query = { product: product.slug, limit: 100, ...(status ? { status } : {}), ...(network ? { provider: network } : {}) };
  const read = useLoad(() => api.get('/marketing/ads/campaigns', query), [product.slug, status, network]);
  const accounts = useLoad(() => api.get('/marketing/ads/accounts', { product_slug: product.slug }), [product.slug]);
  const networks = [
    ...new Set([
      'meta',
      ...listOf(accounts.data)
        .map((a) => a.provider)
        .filter(Boolean),
    ]),
  ];
  const filtered = Boolean(status || network);
  return (
    <div className="ok-stack">
      {form && (
        <CampaignForm
          campaign={form === 'new' ? null : form}
          onClose={() => setForm(null)}
          onSaved={(id) => (form === 'new' ? onOpen(id) : read.reload(true))}
        />
      )}
      <Overview slug={product.slug} currency={adsCurrencyOf(listOf(accounts.data))} />
      <Check onOpen={onOpen} show={show} onChanged={() => read.reload(true)} />
      <Panel
        title="Campaigns"
        flush
        actions={
          <>
            <Tabs items={STATES} value={status} onChange={setStatus} label="Which campaigns" />
            {networks.length > 1 && (
              <select
                className="input select select-sm"
                aria-label="Of which network"
                value={network}
                onChange={(e) => setNetwork(e.target.value)}
              >
                <option value="">All networks</option>
                {networks.map((n) => (
                  <option key={n} value={n}>
                    {networkWords(n)}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm('new')}>
              <Icon name="plus" /> New campaign
            </button>
          </>
        }
      >
        <Load
          state={read}
          skeleton={<Skeleton rows={4} cols={6} />}
          isEmpty={(b) => !listOf(b).length}
          empty={
            filtered ? (
              <p className="ok-none muted">
                {network && network !== 'meta' && network !== 'tiktok'
                  ? `No campaign of ${networkWords(network)} here. Import them from its ad account under Ad accounts.`
                  : 'None like that.'}
              </p>
            ) : (
              <Empty
                icon="megaphone"
                title="No campaign yet"
                action={
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm('new')}>
                    <Icon name="plus" /> New campaign
                  </button>
                }
              >
                Create one as a draft, add its ads, and publish it when it is right. Nothing is spent before that.
              </Empty>
            )
          }
        >
          {(body) => (
            <CampaignTable
              rows={listOf(body)}
              onOpen={onOpen}
              onChanged={() => read.reload(true)}
              onEdit={setForm}
              onAccounts={() => show('accounts')}
            />
          )}
        </Load>
      </Panel>
    </div>
  );
}
