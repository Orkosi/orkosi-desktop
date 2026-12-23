/**
 * _campaign-form.jsx — a campaign made or changed: its name and goal, the ad account (which decides the network),
 * the pixel its results are counted on, its budget (a day, in total, or on each ad set), its spending limit and
 * alert, when it starts and ends, and who sees it: an ideal customer that fills the rest, the countries by name,
 * ages, gender and Meta's interests. On edit, what the network has fixed (the account, the goal, the pixel) is
 * shown but cannot change; the targeting can.
 *
 *   POST  /api/marketing/ads/campaigns          a draft         PATCH /api/marketing/ads/campaigns/:id
 *   GET   /api/marketing/ads/objectives | accounts | icps | icps/:id/targeting     GET /api/marketing/tracking/pixels
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Modal, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import {
  AUTO_PIXEL,
  GENDERS,
  ON_AD_SETS,
  PIXEL_OBJECTIVES,
  applyIcpTargeting,
  campaignBody,
  formProblems,
  initialForm,
  toCents,
} from './_campaign-model.js';
import { CountryPicker, InterestsPicker } from './_campaign-pickers.jsx';
import { Amount, money, networkWords } from './_parts.jsx';

export default function CampaignForm({ campaign = null, onClose, onSaved }) {
  const { product } = useOrkosi();
  const editing = Boolean(campaign);
  const published = Boolean(campaign?.external_id);
  const [form, setForm] = useState(() => initialForm(campaign));
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const goals = useLoad(() => api.get('/marketing/ads/objectives'), []);
  const accounts = useLoad(() => api.get('/marketing/ads/accounts', { product_slug: product.slug }), [product.slug]);
  const icps = useLoad(() => api.get('/marketing/ads/icps', { product: product.slug }), [product.slug]);
  const pixels = useLoad(() => api.get('/marketing/tracking/pixels', { product: product.slug }), [product.slug]);
  const usable = listOf(accounts.data).filter((a) => a.can_create_campaigns !== false && !a.metadata?.awaiting_choice);
  const account =
    usable.find((a) => String(a.id) === String(form.account || campaign?.ad_account_id || accounts.data?.default_account_id)) || usable[0];
  const provider = campaign?.provider || account?.provider || 'meta';
  const meta = provider === 'meta';
  const network = networkWords(provider);
  const rules = goals.data?.networks?.[provider] || {};
  const minBudget = Number(rules.min_daily_budget_cents) > 0 ? Number(rules.min_daily_budget_cents) : 100;
  const goalList = listOf(goals.data).filter((g) => !Array.isArray(rules.objectives) || rules.objectives.includes(g.id));
  const goal = goalList.find((g) => g.id === form.objective);
  const metaPixels = listOf(pixels.data).filter((p) => p.platform === 'meta' && p.enabled !== false);
  const currency = account?.currency || campaign?.currency;
  const put = (key) => (e) => setForm((was) => ({ ...was, [key]: e.target.value }));
  const set = (key, value) => setForm((was) => ({ ...was, [key]: value }));
  const problems = formProblems(form, { minBudgetCents: minBudget });
  const cents = toCents(form.budget);

  const fillFromIcp = async (id) => {
    set('icp', id);
    if (!id) return;
    const out = await run(() => api.get(`/marketing/ads/icps/${id}/targeting`));
    if (out) setForm((was) => applyIcpTargeting(was, itemOf(out)));
  };

  const save = async () => {
    const body = campaignBody(form, { productSlug: product.slug, published, editing, provider });
    if (!editing && account) body.ad_account_id = Number(account.id);
    if (editing && campaign.status === 'active') {
      const was = campaign.lifetime_budget_cents || campaign.daily_budget_cents;
      const now = body.lifetime_budget_cents || body.daily_budget_cents;
      if (now !== null && Number(now) !== Number(was)) {
        const what = `It is running: from now it can spend ${money(now, currency)} ${body.lifetime_budget_cents ? 'in total' : 'a day'}, instead of ${money(was, currency) || 'its ad sets’ budgets'}.`;
        if (!(await confirm({ title: 'Change the budget?', body: what, yes: 'Change it' }))) return;
      }
    }
    const send = editing
      ? () => api.patch(`/marketing/ads/campaigns/${campaign.id}`, body)
      : () => api.post('/marketing/ads/campaigns', body);
    const said = editing
      ? published
        ? `Saved. The change is sent to ${network}.`
        : 'Saved.'
      : 'The campaign is a draft. Add its ads, then publish it.';
    const out = itemOf(await run(send, said));
    if (!out) return;
    onSaved(out.id);
    onClose();
  };

  if (asking) return asking;
  return (
    <Modal
      title={editing ? campaign.name : 'New campaign'}
      hint={
        published
          ? `It is on ${network}: what you change here is sent there when you save.`
          : 'It is kept as a draft. Nothing is spent until you publish it.'
      }
      onClose={onClose}
      onSubmit={save}
      yes={editing ? 'Save' : 'Create the draft'}
      busy={busy}
      disabled={problems.length > 0}
      wide
    >
      <div className="ok-form-row">
        <Field label="Name">
          <input className="input" autoFocus value={form.name} onChange={put('name')} placeholder="Spring brunch" />
        </Field>
        <Field label="What it is for" hint={published ? `Fixed on ${network} once published.` : goal?.description}>
          <select className="input select" value={form.objective} onChange={put('objective')} disabled={published}>
            {(goalList.length ? goalList : [{ id: form.objective, label: form.objective }]).map((g) => (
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
          published
            ? `The campaign stays on ${account?.name || 'its account'}.`
            : !account
              ? 'Connect one under Ad accounts, or publish later.'
              : account.source === 'platform'
                ? 'Orkosi pays the network, and you pay with your credits.'
                : 'The network bills you directly.'
        }
      >
        <select className="input select" value={account?.id || ''} onChange={put('account')} disabled={!usable.length || published}>
          {!usable.length && <option value="">None yet</option>}
          {usable.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({networkWords(a.provider)}
              {a.currency ? `, ${a.currency}` : ''})
            </option>
          ))}
        </select>
      </Field>
      {meta && (
        <Field
          label={PIXEL_OBJECTIVES.includes(form.objective) ? 'Tracking pixel' : 'Tracking pixel (for sales and leads)'}
          hint={
            published
              ? 'Fixed on Meta once published.'
              : PIXEL_OBJECTIVES.includes(form.objective) && !metaPixels.length
                ? 'A sales campaign needs a Meta pixel to count on. Add one under Pixel and tracking.'
                : 'Its results are counted on this pixel. Automatic takes the product’s, then the one for every product.'
          }
        >
          <select className="input select" value={form.pixel} onChange={put('pixel')} disabled={published}>
            <option value={AUTO_PIXEL}>
              {metaPixels.length ? `Automatic (${metaPixels[0].name || metaPixels[0].pixel_id})` : 'Automatic (no Meta pixel yet)'}
            </option>
            {metaPixels.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name || p.pixel_id}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="ok-form-row">
        <Field
          label="Counted"
          hint={
            form.kind === ON_AD_SETS ? 'Each ad set carries its own budget each day; the campaign spends what they add up to.' : undefined
          }
        >
          <select className="input select" value={form.kind} onChange={put('kind')}>
            <option value="daily" disabled={published && form.kind === ON_AD_SETS}>
              Each day
            </option>
            {(!Array.isArray(rules.budget_types) || rules.budget_types.includes('lifetime')) && (
              <option value="lifetime" disabled={published && form.kind === ON_AD_SETS}>
                In total
              </option>
            )}
            {meta && (
              <option value={ON_AD_SETS} disabled={published && form.kind !== ON_AD_SETS}>
                On each ad set
              </option>
            )}
          </select>
        </Field>
        {form.kind !== ON_AD_SETS && (
          <Field
            label={form.kind === 'daily' ? 'Budget each day' : 'Budget in total'}
            hint={cents !== null && cents < minBudget ? `At least ${money(minBudget, currency)}.` : undefined}
          >
            <Amount value={form.budget} currency={currency} label="Budget" onChange={(v) => set('budget', v)} />
          </Field>
        )}
        <Field label="Never spend more than" hint="Optional. In all, over its whole life.">
          <Amount value={form.cap} currency={currency} label="Never spend more than" onChange={(v) => set('cap', v)} />
        </Field>
      </div>
      <div className="ok-form-row">
        <Field label="Tell me at" hint="Percent of the limit, or of the total when there is no limit.">
          <input className="input" type="number" min={1} max={100} value={form.alert} onChange={put('alert')} />
        </Field>
        <Field label="Starts" hint="Left empty, as soon as it is published.">
          <input className="input" type="datetime-local" value={form.start} onChange={put('start')} />
        </Field>
        <Field label="Ends" hint={form.kind === 'lifetime' ? 'Needed for a budget in total.' : 'Left empty, it runs until you pause it.'}>
          <input className="input" type="datetime-local" value={form.end} onChange={put('end')} />
        </Field>
      </div>
      <Toggle
        checked={form.stop}
        label="Pause it when it reaches the limit"
        hint="Checked every 15 minutes. Resume it after raising the limit."
        onChange={(on) => set('stop', on)}
      />

      <p className="ada-section">Who sees it</p>
      {listOf(icps.data).length > 0 && (
        <Field label="Ideal customer" hint="Choosing one fills the countries, ages, gender and interests below.">
          <select className="input select" value={form.icp} onChange={(e) => fillFromIcp(e.target.value)} disabled={busy}>
            <option value="">Nobody in particular</option>
            {listOf(icps.data).map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Countries" hint="Where the ads are shown. At least one.">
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
      {meta && (
        <Field label="Interests" hint="Meta's own list, found as you type. Left empty, Meta chooses who to show it to.">
          <InterestsPicker value={form.interests} onChange={(v) => set('interests', v)} />
        </Field>
      )}
      {problems.length > 0 && form.name.trim() && <p className="ok-field-error">{problems[0]}</p>}
    </Modal>
  );
}
