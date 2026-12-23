/**
 * _seo-settings.jsx — the website's settings (its sitemap, its Search Console property, how many pages an audit
 * reads, within the plan's ceiling; its country and language) and the website leaving SEO; and the work Orkosi
 * repeats on its own (positions checked, the audit run, the assistants asked), each with its own sentence and its
 * price read again at the press. Everything that repeats spends each time, so switching one on asks first.
 *
 *   PATCH  /api/marketing/seo/sites/:id            only what changed: { name?, sitemap_url?, gsc_property?, settings? }
 *   DELETE /api/marketing/seo/sites/:id            the audits and keywords go; the website itself is not touched
 *   GET    /api/marketing/seo/limits               { pages_per_audit, … }: the plan's ceiling
 *   GET    /api/marketing/seo/sites/:id/schedules  { positions, ai_answers, audit }: on, how often, when next
 *   PUT    /api/marketing/seo/sites/:id/schedules  the same three, only what changed
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Icon, Load, Modal, Panel, Skeleton, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { creditWords, hostOf, useSeoPrices } from './_parts.jsx';
import { usePaidAsk, usePricedPress } from './_price.jsx';

const OFTEN = [
  ['off', 'Never on its own'],
  ['daily', 'Every day'],
  ['weekly', 'Every week'],
  ['monthly', 'Every month'],
];
const EVERY = { daily: 'every day', weekly: 'every week', monthly: 'every month' };

/** The sentence beside a schedule: off says nothing runs by itself; on states the rhythm and the price of each run. */
export function scheduleWords(which, schedule, price, next) {
  const cost = creditWords(price);
  if (which === 'positions') {
    if (!schedule?.on) return 'Off. Nothing is searched or charged by itself: positions are checked when you press Check now.';
    const every = EVERY[schedule.frequency] || 'every week';
    const n = Number(price?.count) || 0;
    const forWhom = n > 0 ? `for the ${n} ${n === 1 ? 'keyword' : 'keywords'} followed now` : 'for the keywords followed now';
    const said = !cost
      ? `Check positions ${every}: one search for each followed keyword each time, taken from your credits without asking again.`
      : price.free
        ? `Check positions ${every}: free while they come from your Search Console.`
        : `Check positions ${every}: ${cost} each time ${forWhom}, taken from your credits without asking again.`;
    return next ? `${said} Next check: ${next}.` : said;
  }
  if (which === 'audit') {
    if (!schedule?.on) return 'Off. Nothing is audited or charged by itself: your website is audited when you press Run audit.';
    const every = EVERY[schedule.frequency] || 'every week';
    const said =
      cost && !price.free
        ? `Audited again ${every}: ${cost} each time, taken from your credits without asking again.`
        : `Audited again ${every}: charged as one audit each time, taken from your credits without asking again.`;
    return next ? `${said} Next audit: ${next}.` : said;
  }
  if (!schedule?.on) return 'Off. Nothing is asked or charged by itself: the questions are asked when you press Ask now.';
  const d = schedule.every_days || price?.every_days || 7;
  const days = `every ${d} ${d === 1 ? 'day' : 'days'}`;
  if (!cost || price.free)
    return `Asked again ${days}: one answer for each question and assistant each round, taken from your credits without asking again.`;
  const n = Number(price?.count) || 0;
  const forWhat = n > 0 ? `for the ${n} ${n === 1 ? 'answer' : 'answers'} of the questions watched now` : 'for the questions watched now';
  return `Asked again ${days}: ${cost} each round ${forWhat}, taken from your credits without asking again.`;
}

const ASKS = {
  positions: (f, p) => ({
    title: `Check positions ${EVERY[f]}?`,
    effects: [
      `Google is searched once for each of your ${p?.count || 0} followed ${p?.count === 1 ? 'keyword' : 'keywords'} ${EVERY[f]}, with no button to press`,
      'Each check costs what the line below says. The price follows the number of keywords you follow',
      'Nothing is charged now. You can switch it off here at any time',
    ],
  }),
  audit: (f) => ({
    title: `Audit your website ${EVERY[f]}?`,
    effects: [
      `Your website is read again, page by page, and scored ${EVERY[f]}, with no button to press`,
      'Each audit costs what the line below says',
      'Nothing is charged now. You can switch it off here at any time',
    ],
  }),
  ai_answers: (f, p) => ({
    title: `Ask the assistants every ${p?.every_days || 7} days?`,
    effects: [
      `Every ${p?.every_days || 7} days each watched question is put to each assistant again, with no button to press: ${p?.count || 0} ${p?.count === 1 ? 'answer' : 'answers'} a round today`,
      'Each round costs what the line below says. The price follows the number of questions you watch',
      'Nothing is charged now. You can switch it off here at any time',
    ],
  }),
};
const PRICE_KEY = { positions: 'rank_refresh', audit: 'audit', ai_answers: 'ai_schedule' };

const LABELS = { positions: 'Check the positions', audit: 'Run the audit', ai_answers: 'Ask the AI assistants' };

/** One row of what repeats: its switch or its rhythm, and the sentence that says what each run costs. */
function ScheduleRow({ which, now, prices, busy, onChange }) {
  const price = prices.action(PRICE_KEY[which]);
  const press = usePricedPress(prices, price);
  const words = scheduleWords(which, now, price, now.next_at ? fmt.date(now.next_at) : null);
  const unread =
    !now.on && press.state === 'unread'
      ? `${words} The price could not be read${press.rereading ? ' and is being read again' : ''}.`
      : words;
  const held = busy || (!now.on && press.waits);
  if (which === 'ai_answers')
    return (
      <Toggle
        checked={Boolean(now.on)}
        disabled={held}
        label={LABELS[which]}
        hint={unread}
        onChange={(on) => onChange({ ai_answers: { on } }, on)}
      />
    );
  return (
    <Field label={LABELS[which]} hint={unread}>
      <select
        className="input select"
        value={now.on ? now.frequency : 'off'}
        disabled={held}
        title={!now.on && press.waits ? press.hint : undefined}
        onChange={(e) => onChange({ [which]: { frequency: e.target.value } }, e.target.value !== 'off', e.target.value)}
      >
        {OFTEN.map(([id, w]) => (
          <option key={id} value={id}>
            {w}
          </option>
        ))}
      </select>
    </Field>
  );
}

/**
 * The rows of what repeats on its own. `rows`: which of 'positions', 'audit', 'ai_answers' to draw (each switch
 * sits where its work is: the audit in Settings, the positions and the assistants on the Overview).
 */
export function Schedules({ site, prices, rows = ['positions', 'audit', 'ai_answers'], flat = false }) {
  const plans = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/schedules`), [site.id]);
  const paid = usePaidAsk(prices);
  const { run, busy } = useAct();
  const change = async (which, body, on, frequency) => {
    if (on) {
      // the price of one run is read again at the press; with none to state nothing is asked or switched on
      const key = PRICE_KEY[which];
      const yes = await paid.askAtPress({
        pick: (p) => p.actions?.[key],
        ...ASKS[which](frequency, prices.action(key)),
        yes: 'Switch it on',
      });
      if (!yes) return;
    }
    if (await run(() => api.put(`/marketing/seo/sites/${site.id}/schedules`, body), 'Saved.')) plans.reload(true);
  };
  const body = (
    <>
      {paid.asking}
      <Load state={plans} skeleton={<Skeleton lines={3} />}>
        {(data) => {
          const all = itemOf(data) || {};
          return (
            <div className="ok-form">
              {rows.map((which) => (
                <ScheduleRow
                  key={which}
                  which={which}
                  now={all[which] || {}}
                  prices={prices}
                  busy={busy}
                  onChange={(b, on, f) => change(which, b, on, f)}
                />
              ))}
            </div>
          );
        }}
      </Load>
    </>
  );
  if (flat) return body;
  return (
    <Panel title="On its own" hint="What Orkosi repeats without being asked. Each run is paid when it happens, never now.">
      {body}
    </Panel>
  );
}

const MAX_PAGES_MIN = 1;

export default function SiteSettings({ site, onClose, onSaved, onRemoved }) {
  const now = site.settings || {};
  const stored = {
    name: site.name || '',
    sitemap_url: site.sitemap_url || '',
    gsc_property: site.gsc_property || '',
    max_pages: now.max_pages ? String(now.max_pages) : '',
    country: now.country || '',
    language: now.language || '',
  };
  const [form, setForm] = useState(stored);
  const [removing, setRemoving] = useState(false);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const prices = useSeoPrices(site.id);
  const limits = useLoad(() => api.get('/marketing/seo/limits'), []);
  const ceiling = Number(itemOf(limits.data)?.pages_per_audit) > 0 ? Number(itemOf(limits.data).pages_per_audit) : null;
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const pages = Number(form.max_pages);
  const pagesChanged = form.max_pages.trim() !== stored.max_pages;
  const pagesValid = !pagesChanged || (Number.isInteger(pages) && pages >= MAX_PAGES_MIN && (ceiling === null || pages <= ceiling));
  const sitemapValid = !form.sitemap_url.trim() || /^https?:\/\//i.test(form.sitemap_url.trim());
  // only what changed is sent, so an untouched field never overwrites a server value
  const body = {};
  if (form.name.trim() !== stored.name) body.name = form.name.trim() || null;
  if (form.sitemap_url.trim() !== stored.sitemap_url) body.sitemap_url = form.sitemap_url.trim() || null;
  if (form.gsc_property.trim() !== stored.gsc_property) body.gsc_property = form.gsc_property.trim() || null;
  const settings = {};
  if (pagesChanged && pagesValid) settings.max_pages = pages;
  if (form.country.trim().toLowerCase() !== stored.country.toLowerCase()) settings.country = form.country.trim().toLowerCase();
  if (form.language.trim().toLowerCase() !== stored.language.toLowerCase()) settings.language = form.language.trim().toLowerCase();
  if (Object.keys(settings).length) body.settings = settings;
  const dirty = Object.keys(body).length > 0;

  const save = async () => {
    const out = await run(() => api.patch(`/marketing/seo/sites/${site.id}`, body), 'Settings saved.');
    if (!out) return;
    onSaved();
    onClose();
  };
  const remove = async () => {
    const yes = await confirm({
      title: 'Remove this website from SEO?',
      body: `The audits and followed keywords of ${hostOf(site.url)} are deleted. This cannot be undone. The website itself is not touched.`,
      yes: 'Remove from SEO',
      danger: true,
    });
    if (!yes) return;
    setRemoving(true);
    const out = await run(() => api.del(`/marketing/seo/sites/${site.id}`), 'The website left SEO.');
    setRemoving(false);
    if (!out) return;
    onRemoved?.();
    onClose();
  };
  const host = hostOf(site.url) || 'example.com';

  return (
    <Modal
      title="Website settings"
      hint={site.url}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!dirty || !pagesValid || !sitemapValid || !form.name.trim()}
      wide
      footer={
        <div className="row se-bar">
          <button type="button" className="btn btn-ghost se-danger" disabled={busy || removing} onClick={remove}>
            <Icon name="trash-2" /> Remove from SEO
          </button>
          <span className="row">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || !dirty || !pagesValid || !sitemapValid || !form.name.trim()}
            >
              {busy && <Icon name="loader-circle" className="spin" />} Save
            </button>
          </span>
        </div>
      }
    >
      {asking}
      <Field label="Name">
        <input className="input" value={form.name} onChange={put('name')} />
      </Field>
      <Field
        label="Sitemap address"
        hint="Used to find the pages. Leave it empty and Orkosi looks for it on the website."
        error={sitemapValid ? undefined : 'An address starts with https://'}
      >
        <input
          className="input mono"
          value={form.sitemap_url}
          placeholder={`${String(site.url || '').replace(/\/$/, '')}/sitemap.xml`}
          onChange={put('sitemap_url')}
        />
      </Field>
      <Field label="Search Console property" hint="Only needed when Google reports several properties for this website.">
        <input
          className="input mono"
          value={form.gsc_property}
          placeholder={`sc-domain:${host} or https://${host}/`}
          onChange={put('gsc_property')}
        />
      </Field>
      <Field
        label="Pages an audit reads"
        hint={
          ceiling === null
            ? 'How many pages one audit reads. More pages make a slower, more complete audit at the same price.'
            : `${MAX_PAGES_MIN} to ${ceiling} on your plan. More pages make a slower, more complete audit at the same price.`
        }
        error={pagesValid ? undefined : `A whole number from ${MAX_PAGES_MIN}${ceiling === null ? '' : ` to ${ceiling}`}.`}
      >
        <input
          className="input"
          type="number"
          min={MAX_PAGES_MIN}
          max={ceiling ?? undefined}
          value={form.max_pages}
          onChange={put('max_pages')}
        />
      </Field>
      <div className="ok-form-row">
        <Field label="Country" hint="Two letters, like PT. Where its customers search.">
          <input className="input" maxLength={2} value={form.country} onChange={put('country')} />
        </Field>
        <Field label="Language" hint="Two letters, like en.">
          <input className="input" maxLength={5} value={form.language} onChange={put('language')} />
        </Field>
      </div>
      <Schedules site={site} prices={prices} rows={['audit']} flat />
    </Modal>
  );
}
