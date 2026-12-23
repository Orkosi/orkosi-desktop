/**
 * _radar-setup.jsx — what the Brand radar looks for, where, and how often. A schedule spends each time it finds
 * something new, so the form says what a month can cost at most.
 *
 *   PUT /api/marketing/brand-radar/monitor   the whole radar; 201 the first time
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Modal, Toggle, fmt, useAct } from '../../kit.jsx';
import { linesOf } from './_parts.jsx';
import { SCHEDULES, monthlyMost } from './_radar-words.js';

export default function Setup({ radar, onClose, onSaved }) {
  const { product } = useOrkosi();
  const { monitor: m, suggested, sources = [], limits, price } = radar;
  const [form, setForm] = useState({
    url: m?.url || suggested?.url || '',
    brand_name: m?.brand_name || suggested?.brand_name || '',
    terms: (m?.terms || []).join('\n'),
    excluded_terms: (m?.excluded_terms || []).join('\n'),
    ignored_domains: (m?.ignored_domains || []).join('\n'),
    sources: m ? m.sources || [] : sources.filter((s) => s.default && s.available !== false).map((s) => s.id),
    schedule: m?.schedule || 'weekly',
    is_active: m ? m.is_active !== false : true,
    alert_harmful: m ? m.alert_harmful !== false : true,
  });
  const { run, busy } = useAct();
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const flip = (id) =>
    setForm({ ...form, sources: form.sources.includes(id) ? form.sources.filter((x) => x !== id) : [...form.sources, id] });
  const most = monthlyMost(form.schedule, price?.credits);
  const tooMany = limits?.max_terms && linesOf(form.terms).length > limits.max_terms;
  const save = async () => {
    const body = {
      ...form,
      product_slug: product.slug,
      url: form.url.trim(),
      brand_name: form.brand_name.trim(),
      terms: linesOf(form.terms),
      excluded_terms: linesOf(form.excluded_terms),
      ignored_domains: linesOf(form.ignored_domains),
    };
    if (!(await run(() => api.put('/marketing/brand-radar/monitor', body), m ? 'Saved.' : 'The radar is set up.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal
      title={m ? 'Radar settings' : 'Set up the radar'}
      onClose={onClose}
      onSubmit={save}
      yes={m ? 'Save' : 'Set it up'}
      busy={busy}
      disabled={!form.url.trim() || form.brand_name.trim().length < 2 || !form.sources.length || tooMany}
      wide
    >
      <div className="ok-form-row">
        <Field label="Your website">
          <input className="input" value={form.url} placeholder="example.com" onChange={put('url')} />
        </Field>
        <Field label="Name people use for the business">
          <input className="input" value={form.brand_name} onChange={put('brand_name')} />
        </Field>
      </div>
      <div className="ok-form-row">
        <Field
          label="Other names to look for"
          hint="One per line: products, short names, misspellings."
          error={tooMany ? `At most ${limits.max_terms}.` : undefined}
        >
          <textarea className="input" rows={3} value={form.terms} onChange={put('terms')} />
        </Field>
        <Field label="Leave out texts with these words" hint="One per line, when others share your name.">
          <textarea className="input" rows={3} value={form.excluded_terms} onChange={put('excluded_terms')} />
        </Field>
      </div>
      <Field label="Websites to leave out" hint="One per line.">
        <textarea className="input" rows={2} value={form.ignored_domains} onChange={put('ignored_domains')} />
      </Field>
      <fieldset className="se-fields">
        <legend>Places to read</legend>
        {sources.map((s) => (
          <label key={s.id} className="se-choice">
            <input type="checkbox" checked={form.sources.includes(s.id)} disabled={s.available === false} onChange={() => flip(s.id)} />
            <span className="se-two">
              <span>
                {s.label}
                {s.paid && s.price?.credits
                  ? ` (${s.price.basis === 'from' ? 'from' : 'at most'} ${fmt.num(s.price.credits)} credits a scan)`
                  : ''}
              </span>
              <span className="muted">{s.available === false ? s.unavailable_reason || 'Not available yet.' : s.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field
        label="How often"
        hint={
          most
            ? `${fmt.num(price.credits)} credits a scan, only when it finds something new: at most ${fmt.num(most)} credits a month.`
            : 'It costs nothing until you start a scan.'
        }
      >
        <select className="input select" value={form.schedule} onChange={put('schedule')}>
          {SCHEDULES.map(([id, words]) => (
            <option key={id} value={id}>
              {words}
            </option>
          ))}
        </select>
      </Field>
      <Toggle
        checked={form.alert_harmful}
        label="Tell me when something harmful is found"
        onChange={(on) => setForm({ ...form, alert_harmful: on })}
      />
      {m && <Toggle checked={form.is_active} label="The radar is on" onChange={(on) => setForm({ ...form, is_active: on })} />}
    </Modal>
  );
}
