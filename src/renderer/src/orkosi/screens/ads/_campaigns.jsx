/**
 * _campaigns.jsx — the Campaigns tab of Ads: the last 30 days in numbers, what Orkosi found worth doing, the
 * campaigns, and a new one (a draft, which spends nothing until it is published).
 *
 *   GET  /api/marketing/ads/campaigns?product&status    the campaigns with their last 7 days
 *   POST /api/marketing/ads/campaigns                   a draft
 *   GET  /api/marketing/ads/metrics/overview?product    impressions, clicks, results, spend by day
 *   GET  /api/marketing/ads/check?product               findings, each with one thing to do; POST …/check/dismiss
 *   GET  /api/marketing/ads/objectives | accounts | icps
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Field, Icon, Load, Modal, Panel, Stats, Table, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Amount, Status, budgetWords, count, goalWords, linesOf, money, networkWords, roundMoney, toCents } from './_parts.jsx';

const STATES = [
  { id: '', label: 'All' },
  { id: 'active', label: 'Running' },
  { id: 'paused', label: 'Paused' },
  { id: 'draft', label: 'Drafts' },
];

function NewCampaign({ onClose, onCreated }) {
  const { product } = useOrkosi();
  const [form, setForm] = useState({
    name: '',
    objective: 'OUTCOME_TRAFFIC',
    account: '',
    icp: '',
    kind: 'daily',
    budget: '10',
    end: '',
    countries: '',
    from: '18',
    to: '65',
    cap: '',
  });
  const { run, busy } = useAct();
  const goals = useLoad(() => api.get('/marketing/ads/objectives'), []);
  const accounts = useLoad(() => api.get('/marketing/ads/accounts', { product_slug: product.slug }), [product.slug]);
  const icps = useLoad(() => api.get('/marketing/ads/icps', { product: product.slug }), [product.slug]);
  const usable = listOf(accounts.data).filter((a) => a.can_create_campaigns);
  const account = usable.find((a) => String(a.id) === String(form.account || accounts.data?.default_account_id)) || usable[0];
  const goal = listOf(goals.data).find((g) => g.id === form.objective);
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const cents = toCents(form.budget);
  const countries = linesOf(form.countries).map((c) => c.toUpperCase());
  const wrongCountry = countries.find((c) => !/^[A-Z]{2}$/.test(c));
  const ready = form.name.trim() && cents >= 100 && countries.length && !wrongCountry && (form.kind === 'daily' || form.end);

  const create = async () => {
    const body = {
      product_slug: product.slug,
      name: form.name.trim(),
      objective: form.objective,
      targeting: { countries, age_min: Number(form.from), age_max: Number(form.to) },
      [form.kind === 'daily' ? 'daily_budget_cents' : 'lifetime_budget_cents']: cents,
    };
    if (account) body.ad_account_id = Number(account.id);
    if (form.end) body.end_at = new Date(`${form.end}T23:59:00`).toISOString();
    if (toCents(form.cap)) body.spend_cap_cents = toCents(form.cap);
    if (form.icp) body.icp_id = Number(form.icp);
    const out = itemOf(
      await run(() => api.post('/marketing/ads/campaigns', body), 'The campaign is a draft. Add its ads, then publish it.'),
    );
    if (out) onCreated(out.id);
  };
  return (
    <Modal
      title="New campaign"
      hint="It is kept as a draft. Nothing is spent until you publish it."
      onClose={onClose}
      onSubmit={create}
      yes="Create the draft"
      busy={busy}
      disabled={!ready}
      wide
    >
      <div className="ok-form-row">
        <Field label="Name">
          <input className="input" autoFocus value={form.name} onChange={put('name')} placeholder="Spring brunch" />
        </Field>
        <Field label="What it is for" hint={goal?.description}>
          <select className="input select" value={form.objective} onChange={put('objective')}>
            {listOf(goals.data).map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field
        label="Ad account"
        hint={
          !account
            ? 'Connect one under Ad accounts, or publish later.'
            : account.source === 'platform'
              ? 'Orkosi pays the network, and you pay with your credits.'
              : 'The network bills you directly.'
        }
      >
        <select className="input select" value={account?.id || ''} onChange={put('account')} disabled={!usable.length}>
          {!usable.length && <option value="">None yet</option>}
          {usable.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({networkWords(a.provider)})
            </option>
          ))}
        </select>
      </Field>
      <div className="ok-form-row">
        <Field label="Budget" hint={cents !== null && cents < 100 ? 'At least 1.00.' : undefined}>
          <Amount value={form.budget} currency={account?.currency} label="Budget" onChange={(v) => setForm({ ...form, budget: v })} />
        </Field>
        <Field label="Counted">
          <select className="input select" value={form.kind} onChange={put('kind')}>
            <option value="daily">Each day</option>
            <option value="lifetime">In total</option>
          </select>
        </Field>
        <Field label="Last day" hint={form.kind === 'daily' ? 'Left empty, it runs until you pause it.' : 'Needed for a budget in total.'}>
          <input className="input" type="date" value={form.end} onChange={put('end')} />
        </Field>
      </div>
      <div className="ok-form-row">
        <Field
          label="Countries"
          hint="Two letters each, with commas: PT, ES."
          error={wrongCountry ? `"${wrongCountry}" is not a two-letter country.` : undefined}
        >
          <input className="input" value={form.countries} onChange={put('countries')} />
        </Field>
        <Field label="From age">
          <input className="input" type="number" min={13} max={65} value={form.from} onChange={put('from')} />
        </Field>
        <Field label="To age">
          <input className="input" type="number" min={13} max={65} value={form.to} onChange={put('to')} />
        </Field>
      </div>
      <div className="ok-form-row">
        <Field label="Never spend more than" hint="Optional. It is paused when it gets there.">
          <Amount
            value={form.cap}
            currency={account?.currency}
            label="Never spend more than"
            onChange={(v) => setForm({ ...form, cap: v })}
          />
        </Field>
        {listOf(icps.data).length > 0 && (
          <Field label="Ideal customer">
            <select className="input select" value={form.icp} onChange={put('icp')}>
              <option value="">Nobody in particular</option>
              {listOf(icps.data).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
    </Modal>
  );
}

const KIND = {
  fix: ['bad', 'Fix'],
  cut: ['warn', 'Stop'],
  refresh: ['info', 'Refresh'],
  restart: ['info', 'Restart'],
  scale: ['ok', 'Grow'],
};

/** What Orkosi found in the numbers. A change is made only after a question; the rest opens the right place. */
function Check({ onOpen, onChanged, show }) {
  const { product, go } = useOrkosi();
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get('/marketing/ads/check', { product: product.slug }), [product.slug]);
  const found = read.data?.findings || itemOf(read.data)?.findings || [];
  if (!found.length) return null;
  const act = async (f) => {
    const a = f.action;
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
  return (
    <Panel title="Worth doing" hint="Read from the numbers of your campaigns." flush>
      {asking}
      {found.map((f) => (
        <div key={f.key} className="ad-finding">
          <Badge tone={KIND[f.kind]?.[0]}>{KIND[f.kind]?.[1] || fmt.words(f.kind)}</Badge>
          <span className="ad-two">
            <strong>{f.title}</strong>
            <span className="muted">{f.fact}</span>
          </span>
          <span className="ad-inline">
            {f.action?.label && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(f)}>
                {f.action.label}
              </button>
            )}
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => dismiss(f)}>
              Not now
            </button>
          </span>
        </div>
      ))}
    </Panel>
  );
}

function Overview({ slug }) {
  const read = useLoad(() => api.get('/marketing/ads/metrics/overview', { product: slug }), [slug]);
  return (
    <Load state={read}>
      {(body) => {
        const t = body.totals || {};
        return (
          <>
            <Stats
              items={[
                { label: 'Spent', value: fmt.money(t.spend_cents || 0, t.currency) },
                { label: 'Times shown', value: count(t.impressions) },
                { label: 'Clicks', value: count(t.clicks), hint: t.ctr ? `${fmt.pct(t.ctr, true)} of the times shown` : undefined },
                { label: 'Results', value: count(t.conversions), hint: t.cpa_cents ? `${money(t.cpa_cents, t.currency)} each` : undefined },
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
  const [making, setMaking] = useState(false);
  const query = { product: product.slug, limit: 100, ...(status ? { status } : {}) };
  const read = useLoad(() => api.get('/marketing/ads/campaigns', query), [product.slug, status]);
  return (
    <div className="ok-stack">
      {making && <NewCampaign onClose={() => setMaking(false)} onCreated={onOpen} />}
      <Overview slug={product.slug} />
      <Check onOpen={onOpen} show={show} onChanged={() => read.reload(true)} />
      <Panel
        title="Campaigns"
        flush
        actions={
          <>
            <Tabs items={STATES} value={status} onChange={setStatus} label="Which campaigns" />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setMaking(true)}>
              <Icon name="plus" /> New campaign
            </button>
          </>
        }
      >
        <Load
          state={read}
          isEmpty={(b) => !listOf(b).length}
          empty={
            status ? (
              <p className="ok-none muted">None like that.</p>
            ) : (
              <Empty icon="megaphone" title="No campaign yet">
                Create one as a draft, add its ads, and publish it when it is right. Nothing is spent before that.
              </Empty>
            )
          }
        >
          {(body) => (
            <Table
              label="Campaigns"
              rows={listOf(body)}
              onRow={(c) => onOpen(c.id)}
              cols={[
                {
                  key: 'name',
                  label: 'Campaign',
                  render: (c) => (
                    <span className="ad-two">
                      <span>{c.name}</span>
                      <span className="muted">
                        {networkWords(c.provider)}, {goalWords(c.objective).toLowerCase()}
                      </span>
                    </span>
                  ),
                },
                { key: 'status', label: 'State', render: (c) => <Status value={c.status} /> },
                { key: 'budget', label: 'Budget', align: 'right', render: budgetWords },
                {
                  key: 'spend',
                  label: 'Spent, 7 days',
                  align: 'right',
                  render: (c) => fmt.money(c.metrics_7d?.spend_cents || 0, c.currency),
                },
                { key: 'clicks', label: 'Clicks', align: 'right', render: (c) => count(c.metrics_7d?.clicks) },
                { key: 'results', label: 'Results', align: 'right', render: (c) => count(c.metrics_7d?.conversions) },
              ]}
            />
          )}
        </Load>
      </Panel>
    </div>
  );
}
