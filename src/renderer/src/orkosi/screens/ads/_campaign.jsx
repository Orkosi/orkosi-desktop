/**
 * _campaign.jsx — one ad campaign, opened: its state and what it spent, going live and stopping, its budget, and
 * its ad sets (who sees it) with their ads. Before it can spend, the server is asked what is true now (the account,
 * who pays, the budget, what is missing), that is said, and the same terms are sent back with the yes.
 *
 *   GET|PATCH|DELETE /api/marketing/ads/campaigns/:id        with `ad_sets` and `ads`
 *   GET  /api/marketing/ads/campaigns/:id/go-live            the terms; `problems` is what to fix first
 *   POST /api/marketing/ads/campaigns/:id/publish | resume   `{ confirm }`: starts spending, in steps
 *   POST /api/marketing/ads/campaigns/:id/pause | sync | duplicate
 *   GET  /api/marketing/ads/campaigns/:id/metrics            by day
 *   (ad sets and ads: _campaign-ads.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Chart, Facts, Field, Icon, Load, Modal, Page, Panel, Stats, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import AdSets from './_campaign-ads.jsx';
import { Amount, Status, budgetWords, count, goalWords, money, networkWords, toCents, toText, untilDone } from './_parts.jsx';

/** The one question before a campaign spends. */
function GoLive({ campaign, action, onClose, onDone }) {
  const network = networkWords(campaign.provider);
  const read = useLoad(() => api.get(`/marketing/ads/campaigns/${campaign.id}/go-live`), [campaign.id]);
  const { run, busy } = useAct();
  const terms = itemOf(read.data);
  const problems = (terms?.problems || []).map((p) => p.message);
  if (terms && !terms.account) problems.push('Connect an ad account under Ad accounts first.');
  const ready = terms && terms.ready !== false && !problems.length && !terms.refused;
  const b = terms?.budget || {};
  const go = async () => {
    const send = () => api.post(`/marketing/ads/campaigns/${campaign.id}/${action}`, { confirm: terms.confirm });
    if (!(await run(() => untilDone(send), `"${campaign.name}" is live on ${network}. It can spend from now.`))) {
      read.reload(); // (the terms changed since they were read: they are shown again)
      return;
    }
    onDone();
    onClose();
  };
  return (
    <Modal
      title={action === 'resume' ? `Resume "${campaign.name}"?` : `Publish "${campaign.name}" to ${network}?`}
      onClose={onClose}
      onSubmit={go}
      yes={action === 'resume' ? 'Resume and start spending' : 'Publish and start spending'}
      busy={busy}
      disabled={!ready}
    >
      <Load state={read}>
        {() => (
          <>
            <Facts
              items={[
                ['Ad account', terms.account?.name || 'None'],
                [
                  'Budget',
                  b.daily_cents > 0
                    ? `${money(b.daily_cents, b.currency)} a day`
                    : b.lifetime_cents > 0
                      ? `${money(b.lifetime_cents, b.currency)} in total`
                      : 'None',
                ],
              ]}
            />
            <p className="muted">
              {terms.paid_from === 'credits'
                ? `Orkosi pays ${network} and you pay with your credits: each day the campaign runs, that day's budget is taken before the ads start, and you get back what they did not spend.`
                : `${network} bills you directly for what the ads spend. None of it is taken from your credits.`}
            </p>
            {ready ? (
              <p>
                <strong>It starts spending as soon as you confirm.</strong>
              </p>
            ) : (
              <div className="ad-problems" role="alert">
                <strong>{terms.refused?.message || 'Not ready to go live. Fix this first:'}</strong>
                <ul>
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Load>
    </Modal>
  );
}

function EditCampaign({ campaign, onClose, onSaved }) {
  const daily = !(Number(campaign.lifetime_budget_cents) > 0);
  const [form, setForm] = useState({
    name: campaign.name,
    budget: toText(daily ? campaign.daily_budget_cents : campaign.lifetime_budget_cents),
    cap: toText(campaign.spend_cap_cents),
    alert: campaign.budget_alert_pct ? String(campaign.budget_alert_pct) : '',
    stop: campaign.auto_pause_at_cap !== false,
  });
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const save = async () => {
    const was = daily ? campaign.daily_budget_cents : campaign.lifetime_budget_cents;
    const cents = toCents(form.budget);
    const body = {
      name: form.name.trim(),
      spend_cap_cents: toCents(form.cap),
      budget_alert_pct: form.alert ? Number(form.alert) : null,
      auto_pause_at_cap: form.stop,
    };
    if (cents !== null && cents !== Number(was)) {
      body[daily ? 'daily_budget_cents' : 'lifetime_budget_cents'] = cents;
      if (campaign.status === 'active') {
        const what = `It is running: from now it can spend ${money(cents, campaign.currency)} ${daily ? 'a day' : 'in total'}, instead of ${money(was, campaign.currency) || 'its ad sets’ budgets'}.`;
        if (!(await confirm({ title: 'Change the budget?', body: what, yes: 'Change it' }))) return;
      }
    }
    if (!(await run(() => api.patch(`/marketing/ads/campaigns/${campaign.id}`, body), 'Saved.'))) return;
    onSaved();
    onClose();
  };
  if (asking) return asking;
  return (
    <Modal title="Name and budget" onClose={onClose} onSubmit={save} busy={busy} disabled={!form.name.trim()}>
      <Field label="Name">
        <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <div className="ok-form-row">
        <Field label={daily ? 'Budget each day' : 'Budget in total'}>
          <Amount value={form.budget} currency={campaign.currency} label="Budget" onChange={(v) => setForm({ ...form, budget: v })} />
        </Field>
        <Field label="Never spend more than" hint="Left empty, there is no limit in all.">
          <Amount
            value={form.cap}
            currency={campaign.currency}
            label="Never spend more than"
            onChange={(v) => setForm({ ...form, cap: v })}
          />
        </Field>
      </div>
      <Field label="Tell me at" hint="Percent of the limit.">
        <input
          className="input"
          type="number"
          min={1}
          max={100}
          value={form.alert}
          onChange={(e) => setForm({ ...form, alert: e.target.value })}
        />
      </Field>
      <Toggle checked={form.stop} label="Pause it when it reaches the limit" onChange={(on) => setForm({ ...form, stop: on })} />
    </Modal>
  );
}

function Numbers({ campaign }) {
  const read = useLoad(() => api.get(`/marketing/ads/campaigns/${campaign.id}/metrics`), [campaign.id, campaign.last_synced_at]);
  return (
    <Load state={read}>
      {(body) => {
        const t = body.totals || {};
        return (
          <>
            <Stats
              items={[
                { label: 'Spent', value: fmt.money(t.spend_cents || 0, campaign.currency) },
                { label: 'Times shown', value: count(t.impressions) },
                {
                  label: 'Clicks',
                  value: count(t.clicks),
                  hint: t.cpc_cents ? `${money(t.cpc_cents, campaign.currency)} each` : undefined,
                },
                {
                  label: 'Results',
                  value: count(t.conversions),
                  hint: t.cpa_cents ? `${money(t.cpa_cents, campaign.currency)} each` : undefined,
                },
              ]}
            />
            {body.series?.length > 1 && (
              <Panel title="Clicks by day">
                <Chart
                  label="Clicks by day"
                  height={150}
                  series={[{ label: 'Clicks', points: body.series.map((d) => ({ x: d.date, y: d.clicks })) }]}
                />
              </Panel>
            )}
          </>
        );
      }}
    </Load>
  );
}

export default function Campaign({ id, onBack }) {
  const [open, setOpen] = useState(null); // 'publish' | 'resume' | 'edit'
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(`/marketing/ads/campaigns/${id}`), [id]);
  const c = itemOf(read.data);
  const back = { label: 'Campaigns', onClick: onBack };
  if (!c)
    return (
      <Page title="Campaign" back={back}>
        <Load state={read}>{() => null}</Load>
      </Page>
    );
  const post = async (path, words) => {
    const out = await run(() => api.post(`/marketing/ads/campaigns/${id}/${path}`, {}), words);
    if (out) read.reload(true);
    return out;
  };
  const pause = async () => {
    const body = 'Its ads stop being shown and it stops spending. You can resume it later.';
    if (await confirm({ title: `Pause "${c.name}"?`, body, yes: 'Pause it' })) post('pause', 'Paused. It has stopped spending.');
  };
  const copy = async () => {
    const out = await run(() => api.post(`/marketing/ads/campaigns/${id}/duplicate`, {}), 'Copied as a draft. It is in the list.');
    if (out) onBack();
  };
  const remove = async () => {
    const body = c.external_id
      ? `It is removed on ${networkWords(c.provider)} too, and its ads stop.`
      : 'The draft and its ads are removed.';
    if (!(await confirm({ title: `Delete "${c.name}"?`, body: `${body} This cannot be undone.`, yes: 'Delete', danger: true }))) return;
    if (await run(() => api.del(`/marketing/ads/campaigns/${id}`), 'Campaign deleted.')) onBack();
  };
  const t = c.targeting || {};
  const live = c.status === 'active' || c.status === 'pending';
  return (
    <Page
      title={c.name}
      hint={`${networkWords(c.provider)}, ${goalWords(c.objective).toLowerCase()}, ${budgetWords(c)}`}
      back={back}
      actions={
        <>
          <Status value={c.status} />
          {c.external_id && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => post('sync', 'The numbers were read again.')}>
              <Icon name="refresh-cw" /> Read again
            </button>
          )}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen('edit')}>
            <Icon name="wallet" /> Budget
          </button>
          {live ? (
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={pause}>
              <Icon name="pause" /> Pause
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              onClick={() => setOpen(c.status === 'paused' && c.external_id ? 'resume' : 'publish')}
            >
              <Icon name="play" /> {c.status === 'paused' && c.external_id ? 'Resume' : 'Publish'}
            </button>
          )}
        </>
      }
    >
      {asking}
      {(open === 'publish' || open === 'resume') && (
        <GoLive campaign={c} action={open} onClose={() => setOpen(null)} onDone={() => read.reload(true)} />
      )}
      {open === 'edit' && <EditCampaign campaign={c} onClose={() => setOpen(null)} onSaved={() => read.reload(true)} />}
      {(c.sync_error || c.paused_reason) && (
        <p className="ad-banner">
          <Icon name="circle-alert" /> {c.sync_error || fmt.words(c.paused_reason)}
        </p>
      )}
      <Numbers campaign={c} />
      <AdSets campaign={c} onChanged={() => read.reload(true)} />
      <Panel title="About it">
        <Facts
          items={[
            ['Ad account', c.ad_account?.name || c.ad_account_name || 'None yet'],
            ['Shown in', (t.countries || []).join(', ')],
            ['Ages', t.age_min || t.age_max ? `${t.age_min || 13} to ${t.age_max || 65}` : null],
            ['Starts', fmt.date(c.start_at)],
            ['Ends', fmt.date(c.end_at)],
            ['Never spends more than', money(c.spend_cap_cents, c.currency)],
            ['Numbers read', fmt.ago(c.last_synced_at)],
          ]}
        />
        <div className="ad-inline">
          <button type="button" className="btn btn-sm" disabled={busy} onClick={copy}>
            <Icon name="copy" /> Make a copy
          </button>
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
            <Icon name="trash-2" /> Delete
          </button>
        </div>
      </Panel>
    </Page>
  );
}
