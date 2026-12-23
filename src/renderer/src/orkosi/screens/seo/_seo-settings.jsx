/**
 * _seo-settings.jsx — the website's settings (its name, how many pages an audit reads, its country and language) and
 * what Orkosi does on its own: how often positions are checked, the audit is run and the assistants are asked.
 * Everything that repeats spends each time, so switching one on asks first.
 *
 *   PATCH /api/marketing/seo/sites/:id            `{ name, settings: { max_pages, country, language } }`
 *   GET   /api/marketing/seo/sites/:id/schedules  `{ positions, ai_answers, audit }`: on, how often, when next
 *   PUT   /api/marketing/seo/sites/:id/schedules  the same three, only what changed
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Load, Modal, Panel, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { creditWords, useSpend } from './_parts.jsx';

const OFTEN = [
  ['off', 'Never on its own'],
  ['daily', 'Every day'],
  ['weekly', 'Every week'],
  ['monthly', 'Every month'],
];

export default function SiteSettings({ site, onClose, onSaved }) {
  const now = site.settings || {};
  const [form, setForm] = useState({
    name: site.name || '',
    max_pages: String(now.max_pages || ''),
    country: now.country || '',
    language: now.language || '',
  });
  const { run, busy } = useAct();
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async () => {
    const settings = {};
    if (form.max_pages) settings.max_pages = Number(form.max_pages);
    if (form.country) settings.country = form.country.trim().toUpperCase();
    if (form.language) settings.language = form.language.trim().toLowerCase();
    const out = await run(() => api.patch(`/marketing/seo/sites/${site.id}`, { name: form.name.trim(), settings }), 'Settings saved.');
    if (!out) return;
    onSaved();
    onClose();
  };
  return (
    <Modal title="Website settings" hint={site.url} onClose={onClose} onSubmit={save} busy={busy} disabled={!form.name.trim()}>
      <Field label="Name">
        <input className="input" value={form.name} onChange={put('name')} />
      </Field>
      <Field label="Pages an audit reads" hint="At most. More pages take longer.">
        <input className="input" type="number" min={1} value={form.max_pages} onChange={put('max_pages')} />
      </Field>
      <div className="ok-form-row">
        <Field label="Country" hint="Two letters, like PT. Where its customers search.">
          <input className="input" maxLength={2} value={form.country} onChange={put('country')} />
        </Field>
        <Field label="Language" hint="Two letters, like en.">
          <input className="input" maxLength={5} value={form.language} onChange={put('language')} />
        </Field>
      </div>
    </Modal>
  );
}

/** What repeats on its own, with when it comes next. */
export function Schedules({ site, prices }) {
  const plans = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/schedules`), [site.id]);
  const [ask, asking] = useSpend();
  const { run, busy } = useAct();
  const change = async (body, on, what, price) => {
    if (on) {
      const yes = await ask({
        title: `${what} on its own?`,
        body: 'It is paid each time it runs.',
        yes: 'Switch it on',
        price,
        balance: prices.balance,
      });
      if (!yes) return;
    }
    if (await run(() => api.put(`/marketing/seo/sites/${site.id}/schedules`, body), 'Saved.')) plans.reload();
  };
  const next = (at, price) =>
    at ? `Next on ${fmt.time(at)}.` : creditWords(price) ? `Each time: ${creditWords(price)}.` : 'Paid each time it runs.';
  return (
    <Panel title="On its own" hint="What Orkosi repeats without being asked.">
      {asking}
      <Load state={plans}>
        {(body) => {
          const { positions, audit, ai_answers: ai } = itemOf(body);
          const often = (label, key, value, price) => (
            <Field label={label} hint={next(value?.next_at, price)}>
              <select
                className="input select"
                value={value?.on ? value.frequency : 'off'}
                disabled={busy}
                onChange={(e) => change({ [key]: { frequency: e.target.value } }, e.target.value !== 'off', label, price)}
              >
                {OFTEN.map(([id, words]) => (
                  <option key={id} value={id}>
                    {words}
                  </option>
                ))}
              </select>
            </Field>
          );
          return (
            <div className="ok-form">
              <div className="ok-form-row">
                {often('Check the positions', 'positions', positions, prices.action('rank_refresh'))}
                {often('Run the audit', 'audit', audit, prices.action('audit'))}
              </div>
              <Toggle
                checked={ai?.on}
                disabled={busy}
                label="Ask the AI assistants"
                hint={`${ai?.every_days ? `Every ${ai.every_days} days. ` : ''}${next(ai?.next_at, prices.action('ai_schedule'))}`}
                onChange={(on) => change({ ai_answers: { on } }, on, 'Ask the AI assistants', prices.action('ai_schedule'))}
              />
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}
