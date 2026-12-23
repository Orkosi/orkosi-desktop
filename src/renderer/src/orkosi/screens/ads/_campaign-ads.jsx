/**
 * _campaign-ads.jsx — the ad sets of a campaign (who sees it, and a budget of their own when the campaign has none)
 * with the ads of each, and adding both.
 *
 *   POST   /api/marketing/ads/campaigns/:id/adsets          `{ name, targeting, daily_budget_cents? }`
 *   DELETE /api/marketing/ads/campaigns/:id/adsets/:sid
 *   POST   /api/marketing/ads/campaigns/:id/ads/bulk        `{ ad_set_ids, creative_ids }`
 *   PATCH|DELETE /api/marketing/ads/campaigns/:id/ads/:aid  `{ status: 'active'|'paused' }`
 *   GET    /api/marketing/ads/creatives?product
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Panel, Picture, Rows, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Amount, RowButton, Status, linesOf, money, toCents } from './_parts.jsx';

function NewAdSet({ campaign, onClose, onAdded }) {
  const t = campaign.targeting || {};
  const [form, setForm] = useState({
    name: '',
    countries: (t.countries || []).join(', '),
    from: String(t.age_min || 18),
    to: String(t.age_max || 65),
    budget: '',
  });
  const { run, busy } = useAct();
  // (a budget belongs to the campaign or to its ad sets, never to both)
  const own = !(Number(campaign.daily_budget_cents) > 0) && !(Number(campaign.lifetime_budget_cents) > 0);
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const countries = linesOf(form.countries).map((c) => c.toUpperCase());
  const add = async () => {
    const body = { name: form.name.trim(), targeting: { ...t, countries, age_min: Number(form.from), age_max: Number(form.to) } };
    if (own && toCents(form.budget)) body.daily_budget_cents = toCents(form.budget);
    if (!(await run(() => api.post(`/marketing/ads/campaigns/${campaign.id}/adsets`, body), 'Ad set added.'))) return;
    onAdded();
    onClose();
  };
  return (
    <Modal
      title="New ad set"
      hint="An ad set is a group of people the ads are shown to."
      onClose={onClose}
      onSubmit={add}
      yes="Add"
      busy={busy}
      disabled={!form.name.trim() || !countries.length || (own && !(toCents(form.budget) >= 100))}
    >
      <Field label="Name">
        <input className="input" autoFocus value={form.name} onChange={put('name')} placeholder="Locals, 25 to 45" />
      </Field>
      <Field label="Countries" hint="Two letters each, with commas.">
        <input className="input" value={form.countries} onChange={put('countries')} />
      </Field>
      <div className="ok-form-row">
        <Field label="From age">
          <input className="input" type="number" min={13} max={65} value={form.from} onChange={put('from')} />
        </Field>
        <Field label="To age">
          <input className="input" type="number" min={13} max={65} value={form.to} onChange={put('to')} />
        </Field>
      </div>
      {own && (
        <Field label="Budget each day" hint="At least 1.00.">
          <Amount
            value={form.budget}
            currency={campaign.currency}
            label="Budget each day"
            onChange={(v) => setForm({ ...form, budget: v })}
          />
        </Field>
      )}
    </Modal>
  );
}

function PickCreatives({ campaign, adSet, onClose, onAdded }) {
  const { product } = useOrkosi();
  const [picked, setPicked] = useState([]);
  const { run, busy } = useAct();
  const read = useLoad(() => api.get('/marketing/ads/creatives', { product: product.slug }), [product.slug]);
  const add = async () => {
    const body = { ad_set_ids: [Number(adSet.id)], creative_ids: picked.map(Number) };
    const words = `${picked.length} ad${picked.length === 1 ? '' : 's'} added.`;
    if (!(await run(() => api.post(`/marketing/ads/campaigns/${campaign.id}/ads/bulk`, body), words))) return;
    onAdded();
    onClose();
  };
  return (
    <Modal
      title={`Add ads to ${adSet.name}`}
      hint="Each creative you choose becomes one ad."
      onClose={onClose}
      onSubmit={add}
      yes="Add"
      busy={busy}
      disabled={!picked.length}
      wide
    >
      <Load
        state={read}
        isEmpty={(b) => !listOf(b).length}
        empty={<p className="muted">There is no creative yet. Make some under Creatives first.</p>}
      >
        {(body) => (
          <div className="ad-creatives">
            {listOf(body).map((c) => (
              <label key={c.id} className={`ad-creative is-pick ${picked.includes(c.id) ? 'is-on' : ''}`}>
                <Picture src={c.image_url} fallback={<Icon name="image" />} />
                <span className="ad-creative-words">
                  <span className="ad-inline">
                    <input
                      type="checkbox"
                      checked={picked.includes(c.id)}
                      onChange={() => setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id])}
                    />
                    <strong>{c.headline || c.name}</strong>
                  </span>
                  <span className="muted">{c.primary_text}</span>
                </span>
              </label>
            ))}
          </div>
        )}
      </Load>
    </Modal>
  );
}

export default function AdSets({ campaign, onChanged }) {
  const [adding, setAdding] = useState(null); // 'set', or the ad set ads are added to
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const base = `/marketing/ads/campaigns/${campaign.id}`;
  const sets = campaign.ad_sets || [];
  const ads = campaign.ads || [];
  const change = async (send, words) => {
    if (await run(send, words)) onChanged();
  };
  const turn = async (ad, on) => {
    if (on && campaign.status === 'active') {
      const body = 'The campaign is running: this ad can spend from its budget at once.';
      if (!(await confirm({ title: 'Show this ad?', body, yes: 'Show it' }))) return;
    }
    change(() => api.patch(`${base}/ads/${ad.id}`, { status: on ? 'active' : 'paused' }), on ? 'The ad is on.' : 'The ad is paused.');
  };
  const removeAd = async (ad) => {
    const yes = await confirm({ title: 'Remove this ad?', body: 'The creative stays under Creatives.', yes: 'Remove', danger: true });
    if (yes) change(() => api.del(`${base}/ads/${ad.id}`), 'Ad removed.');
  };
  const removeSet = async (set) => {
    const yes = await confirm({ title: `Remove "${set.name}"?`, body: 'Its ads are removed with it.', yes: 'Remove', danger: true });
    if (yes) change(() => api.del(`${base}/adsets/${set.id}`), 'Ad set removed.');
  };
  const newSet = (
    <button type="button" className="btn btn-sm" onClick={() => setAdding('set')}>
      <Icon name="plus" /> New ad set
    </button>
  );
  return (
    <div className="ok-stack">
      {asking}
      {adding === 'set' && <NewAdSet campaign={campaign} onClose={() => setAdding(null)} onAdded={onChanged} />}
      {adding && adding !== 'set' && (
        <PickCreatives campaign={campaign} adSet={adding} onClose={() => setAdding(null)} onAdded={onChanged} />
      )}
      {!sets.length && (
        <Panel title="Ad sets">
          <Empty icon="users" title="No ad set yet" action={newSet}>
            Say who the ads are for, then add the ads they see.
          </Empty>
        </Panel>
      )}
      {sets.map((set) => {
        const t = set.targeting || {};
        const mine = ads.filter((a) => String(a.ad_set_id) === String(set.id));
        const who = [
          (t.countries || []).join(', '),
          t.age_min || t.age_max ? `ages ${t.age_min || 13} to ${t.age_max || 65}` : '',
          set.daily_budget_cents ? `${money(set.daily_budget_cents, campaign.currency)} a day` : '',
        ]
          .filter(Boolean)
          .join(', ');
        return (
          <Panel
            key={set.id}
            title={set.name}
            hint={who}
            flush
            actions={
              <>
                <button type="button" className="btn btn-sm" onClick={() => setAdding(set)}>
                  <Icon name="plus" /> Add ads
                </button>
                <RowButton icon="trash-2" label={`Remove ${set.name}`} disabled={busy} onClick={() => removeSet(set)} />
              </>
            }
          >
            <Rows
              empty="No ad yet. Add one from your creatives."
              items={mine.map((ad) => ({
                id: ad.id,
                title: ad.creative_headline || ad.creative_name || ad.name,
                sub: ad.sync_error || (ad.metrics_7d ? `${fmt.num(ad.metrics_7d.clicks || 0)} clicks in 7 days` : ''),
                picture: ad.creative_image_url || undefined,
                icon: 'image',
                right: (
                  <span className="ad-inline">
                    {ad.status === 'active' && campaign.status !== 'active' ? <Badge>On</Badge> : <Status value={ad.status} />}
                    <RowButton
                      icon={ad.status === 'paused' ? 'play' : 'pause'}
                      label={ad.status === 'paused' ? 'Show this ad' : 'Pause this ad'}
                      disabled={busy}
                      onClick={() => turn(ad, ad.status === 'paused')}
                    />
                    <RowButton icon="trash-2" label="Remove this ad" disabled={busy} onClick={() => removeAd(ad)} />
                  </span>
                ),
              }))}
            />
          </Panel>
        );
      })}
      {sets.length > 0 && <div>{newSet}</div>}
    </div>
  );
}
