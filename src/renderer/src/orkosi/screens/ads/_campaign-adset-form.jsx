/**
 * _campaign-adset-form.jsx — an ad set made or changed (its name, who sees it: the countries by name, ages, gender,
 * and a budget of its own when the campaign carries none), and an ad changed (its name and the creative it shows).
 *
 *   POST  /api/marketing/ads/campaigns/:id/adsets           `{ name, targeting, daily_budget_cents? }`
 *   PATCH /api/marketing/ads/campaigns/:id/adsets/:sid      the same fields
 *   PATCH /api/marketing/ads/campaigns/:id/ads/:aid         `{ name, creative_id }`
 *   GET   /api/marketing/ads/creatives?product
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Modal, useAct, useLoad } from '../../kit.jsx';
import { GENDERS, genderOf } from './_campaign-model.js';
import { CountryPicker } from './_campaign-pickers.jsx';
import { creativeLabel } from './_creative-model.js';
import { Amount, toCents, toText } from './_parts.jsx';

/** A budget belongs to the campaign or to its ad sets, never to both. */
export const setsCarryBudget = (campaign) => !(Number(campaign.daily_budget_cents) > 0) && !(Number(campaign.lifetime_budget_cents) > 0);

export function AdSetForm({ campaign, adSet = null, onClose, onSaved }) {
  const editing = Boolean(adSet);
  const t = adSet?.targeting || campaign.targeting || {};
  const [form, setForm] = useState({
    name: adSet?.name || '',
    countries: (t.countries || []).map((c) => String(c).toUpperCase()),
    from: String(t.age_min || 18),
    to: String(t.age_max || 65),
    gender: genderOf(t.genders),
    budget: toText(adSet?.daily_budget_cents),
  });
  const { run, busy } = useAct();
  const own = setsCarryBudget(campaign);
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const set = (key, value) => setForm({ ...form, [key]: value });
  const save = async () => {
    const targeting = {
      ...t,
      countries: form.countries,
      age_min: Number(form.from),
      age_max: Number(form.to),
      genders: form.gender === 'all' ? [] : [form.gender],
    };
    const body = { name: form.name.trim(), targeting };
    if (own) body.daily_budget_cents = toCents(form.budget);
    const base = `/marketing/ads/campaigns/${campaign.id}/adsets`;
    const send = editing ? () => api.patch(`${base}/${adSet.id}`, body) : () => api.post(base, body);
    if (!(await run(send, editing ? 'Ad set saved.' : 'Ad set added.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal
      title={editing ? adSet.name : 'New ad set'}
      hint={
        editing && adSet.external_id
          ? 'It is on the network: what you change here is sent there when you save.'
          : 'An ad set is a group of people the ads are shown to.'
      }
      onClose={onClose}
      onSubmit={save}
      yes={editing ? 'Save' : 'Add'}
      busy={busy}
      disabled={!form.name.trim() || !form.countries.length || (own && !(toCents(form.budget) >= 100))}
    >
      <Field label="Name">
        <input className="input" autoFocus value={form.name} onChange={put('name')} placeholder="Locals, 25 to 45" />
      </Field>
      <Field label="Countries" hint="Where these ads are shown. At least one.">
        <CountryPicker value={form.countries} onChange={(v) => set('countries', v)} />
      </Field>
      <div className="ok-form-row">
        <Field label="From age">
          <input className="input" type="number" min={13} max={65} value={form.from} onChange={put('from')} />
        </Field>
        <Field label="To age">
          <input className="input" type="number" min={13} max={65} value={form.to} onChange={put('to')} />
        </Field>
        <Field label="Gender">
          <select className="input select" value={form.gender} onChange={put('gender')}>
            {GENDERS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {own && (
        <Field label="Budget each day" hint="At least 1.00. The campaign spends what its ad sets add up to.">
          <Amount value={form.budget} currency={campaign.currency} label="Budget each day" onChange={(v) => set('budget', v)} />
        </Field>
      )}
    </Modal>
  );
}

export function AdForm({ campaign, ad, onClose, onSaved }) {
  const { product } = useOrkosi();
  const [form, setForm] = useState({ name: ad.name || '', creative: String(ad.creative_id || '') });
  const { run, busy } = useAct();
  const creatives = useLoad(() => api.get('/marketing/ads/creatives', { product: product.slug, limit: 100 }), [product.slug]);
  const list = listOf(creatives.data).filter((c) => !c.parent_id);
  const onNetwork = Boolean(ad.external_id);
  const save = async () => {
    const body = { name: form.name.trim() };
    if (form.creative && String(form.creative) !== String(ad.creative_id || '')) body.creative_id = Number(form.creative);
    if (!(await run(() => api.patch(`/marketing/ads/campaigns/${campaign.id}/ads/${ad.id}`, body), 'Saved.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal
      title={ad.name || 'The ad'}
      hint={onNetwork ? 'It is on the network: a new creative makes a new version of it there.' : undefined}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!form.name.trim()}
    >
      <Field label="Name of the ad" hint="Only you see it.">
        <input className="input" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label="Creative" hint="The picture and words it shows.">
        <select className="input select" value={form.creative} onChange={(e) => setForm({ ...form, creative: e.target.value })}>
          {!list.some((c) => String(c.id) === String(ad.creative_id)) && (
            <option value={String(ad.creative_id || '')}>{ad.creative_headline || ad.creative_name || 'As it is'}</option>
          )}
          {list.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {creativeLabel(c)}
            </option>
          ))}
        </select>
      </Field>
    </Modal>
  );
}
