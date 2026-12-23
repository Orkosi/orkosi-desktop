/**
 * _campaign.jsx — one ad campaign, opened: its state and why it is paused, what it did (the numbers, three charts,
 * what each ad did), going live and stopping, its form (name, budget, who sees it), and its ad sets with their ads.
 * Before it can spend, the server is asked what is true now and the same terms are sent back with the yes
 * (_campaign-golive.jsx); a dry run says what the publish would do without doing it (_campaign-menu.jsx).
 *
 *   GET|PATCH|DELETE /api/marketing/ads/campaigns/:id        with `ad_sets` and `ads`
 *   POST /api/marketing/ads/campaigns/:id/pause | sync | duplicate
 *   (the numbers: _campaign-metrics.jsx; the ad sets and ads: _campaign-ads.jsx; the form: _campaign-form.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Facts, Icon, Load, Page, Panel, Skeleton, StatusBadge, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import AdSets from './_campaign-ads.jsx';
import CampaignForm from './_campaign-form.jsx';
import GoLive from './_campaign-golive.jsx';
import { DryRun } from './_campaign-menu.jsx';
import Metrics from './_campaign-metrics.jsx';
import { GENDERS, countryName, genderOf, isImported, pausedWords } from './_campaign-model.js';
import { budgetWords, goalWords, money, networkWords } from './_parts.jsx';

/** The campaign's state as a word, with why it is paused when that is its spending limit. */
export function CampaignState({ campaign: c }) {
  const label = c.status === 'paused' && c.paused_reason === 'spend_cap' ? 'Paused at its limit' : undefined;
  return <StatusBadge status={c.status} label={label} />;
}

export default function Campaign({ id, onBack, onOpen }) {
  const [open, setOpen] = useState(null); // 'publish' | 'resume' | 'edit' | 'dry-run'
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(`/marketing/ads/campaigns/${id}`), [id]);
  const c = itemOf(read.data);
  const back = { label: 'Campaigns', onClick: onBack };
  if (!c)
    return (
      <Page title="Campaign" back={back}>
        <Load state={read} skeleton={<Skeleton tiles={4} />}>
          {() => null}
        </Load>
      </Page>
    );
  const network = networkWords(c.provider);
  const reload = () => read.reload(true);
  const post = async (path, words) => {
    const out = await run(() => api.post(`/marketing/ads/campaigns/${id}/${path}`, {}), words);
    if (out) reload();
    return out;
  };
  const pause = async () => {
    const body = 'Its ads stop being shown and it stops spending. You can resume it later.';
    if (await confirm({ title: `Pause "${c.name}"?`, body, yes: 'Pause it' })) post('pause', 'Paused. It has stopped spending.');
  };
  const copy = async () => {
    const words = 'Copied as a draft, with its ad sets and ads. Nothing was sent.';
    const out = itemOf(await run(() => api.post(`/marketing/ads/campaigns/${id}/duplicate`, {}), words));
    if (!out) return;
    if (onOpen && out.id) onOpen(String(out.id));
    else onBack();
  };
  const remove = async () => {
    const body = c.external_id ? `It is removed on ${network} too, and its ads stop.` : 'The draft and its ads are removed.';
    if (!(await confirm({ title: `Delete "${c.name}"?`, body: `${body} This cannot be undone.`, yes: 'Delete', danger: true }))) return;
    if (await run(() => api.del(`/marketing/ads/campaigns/${id}`), 'Campaign deleted.')) onBack();
  };
  const t = c.targeting || {};
  const live = c.status === 'active' || c.status === 'pending';
  const resumes = c.status === 'paused' && c.external_id;
  const imported = isImported(c);
  const warning = c.sync_error || pausedWords(c);
  const gender = GENDERS.find((g) => g.id === genderOf(t.genders));
  return (
    <Page
      title={c.name}
      hint={`${network}, ${goalWords(c.objective).toLowerCase()}, ${budgetWords(c)}`}
      back={back}
      actions={
        <>
          <CampaignState campaign={c} />
          {c.external_id && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => post('sync', 'The numbers were read again.')}>
              <Icon name="refresh-cw" /> Read again
            </button>
          )}
          {!c.external_id && !imported && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen('dry-run')}>
              <Icon name="flask-conical" /> Dry run
            </button>
          )}
          {!imported && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen('edit')}>
              <Icon name="pencil" /> Edit
            </button>
          )}
          {!imported &&
            (live ? (
              <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={pause}>
                <Icon name="pause" /> Pause
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy}
                onClick={() => setOpen(resumes ? 'resume' : 'publish')}
              >
                <Icon name="play" /> {resumes ? 'Resume' : 'Publish'}
              </button>
            ))}
        </>
      }
    >
      {asking}
      {(open === 'publish' || open === 'resume') && <GoLive campaign={c} action={open} onClose={() => setOpen(null)} onDone={reload} />}
      {open === 'dry-run' && <DryRun campaign={c} onClose={() => setOpen(null)} />}
      {open === 'edit' && <CampaignForm campaign={c} onClose={() => setOpen(null)} onSaved={reload} />}
      {imported && (
        <p className="ad-banner is-note">
          <Icon name="circle-alert" /> Imported from {network}: its numbers are read here; it is changed there.
        </p>
      )}
      {warning && (
        <p className="ad-banner" role="status">
          <Icon name="circle-alert" /> {warning}
        </p>
      )}
      <Metrics campaign={c} />
      {!imported && <AdSets campaign={c} onChanged={reload} />}
      <Panel title="About it">
        <Facts
          items={[
            ['Ad account', c.ad_account?.name || c.ad_account_name || 'None yet'],
            ['Shown in', (t.countries || []).map((code) => countryName(code)).join(', ') || null],
            ['Ages', t.age_min || t.age_max ? `${t.age_min || 13} to ${t.age_max || 65}` : null],
            ['Gender', gender && gender.id !== 'all' ? gender.label : null],
            ['Interests', Array.isArray(t.interests) && t.interests.length ? t.interests.map((i) => i.name || i).join(', ') : null],
            ['Pixel', c.tracking_pixel_name || null],
            ['Starts', fmt.date(c.start_at)],
            ['Ends', fmt.date(c.end_at)],
            ['Never spends more than', money(c.spend_cap_cents, c.currency)],
            ['Numbers read', c.last_synced_at ? fmt.ago(c.last_synced_at) : 'Not yet'],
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
