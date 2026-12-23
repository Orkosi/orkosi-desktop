/**
 * _radar-setup.jsx — set the radar up for a product, or change it: what to look for (the website, the name, other
 * words people use), what to leave out, the places to read (with what each billed on top adds), how often (with what
 * a month can cost at most), and whether a harmful mention is announced. What the form refuses is said by the field,
 * at the press, as the website does; every website is sent as its bare name.
 *
 *   PUT /api/marketing/brand-radar/monitor   the whole radar; 201 the first time
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Modal, Toggle, useAct } from '../../kit.jsx';
import { Chips } from './_radar-chips.jsx';
import { placePriceWords, scanPrice, scheduleCostWords } from './_radar-model.js';
import { FORM_LIMITS, SCHEDULES, formOf, formProblems, monitorBody } from './_radar-words.js';

export default function Setup({ radar, onClose, onSaved }) {
  const { product } = useOrkosi();
  const editing = Boolean(radar?.monitor);
  const places = Array.isArray(radar?.sources) ? radar.sources : [];
  const maxTerms = Number(radar?.limits?.max_terms) || FORM_LIMITS.terms;
  const [form, setForm] = useState(() => formOf(radar));
  const [problems, setProblems] = useState({});
  const { run, busy } = useAct();
  const set = (patch) => {
    setForm((cur) => ({ ...cur, ...patch }));
    setProblems({});
  };
  const flip = (id, on) => set({ sources: on ? [...new Set([...form.sources, id])] : form.sources.filter((s) => s !== id) });
  const save = async () => {
    const found = formProblems(form, { maxTerms });
    if (Object.keys(found).length) return setProblems(found);
    const body = { ...monitorBody(form), product_slug: product.slug };
    if (!(await run(() => api.put('/marketing/brand-radar/monitor', body), editing ? 'Saved.' : 'The radar is set up.'))) return undefined;
    onSaved();
    return onClose();
  };
  const listed = Object.values(problems);
  return (
    <Modal
      title={editing ? 'Radar settings' : 'Set up your brand radar'}
      hint="Say what to look for and where. A scan reads those places, keeps what is about you and marks what can hurt you."
      onClose={onClose}
      onSubmit={save}
      yes={editing ? 'Save' : 'Start watching'}
      busy={busy}
      wide
    >
      <div className="ok-form-row">
        <Field label="Your website" error={problems.url}>
          <input
            className="input"
            inputMode="url"
            autoComplete="url"
            placeholder="acme.com"
            maxLength={FORM_LIMITS.url}
            value={form.url}
            onChange={(e) => set({ url: e.target.value })}
          />
        </Field>
        <Field label="The name people use" error={problems.brand_name}>
          <input
            className="input"
            placeholder="Acme"
            maxLength={FORM_LIMITS.name}
            value={form.brand_name}
            onChange={(e) => set({ brand_name: e.target.value })}
          />
        </Field>
      </div>
      <Chips
        label="Other words to look for (optional)"
        value={form.terms}
        onChange={(terms) => set({ terms })}
        max={maxTerms}
        maxLength={FORM_LIMITS.word}
        placeholder="A product name, a founder, a common misspelling"
        hint={`Your website and your name are always looked for. Add up to ${maxTerms} more.`}
        error={problems.terms}
      />
      <Chips
        label="Leave out anything that says (optional)"
        value={form.excluded_terms}
        onChange={(excluded_terms) => set({ excluded_terms })}
        max={FORM_LIMITS.lists}
        maxLength={FORM_LIMITS.word}
        placeholder="A word that means it is about somebody else"
        error={problems.excluded_terms}
      />
      <Chips
        label="Websites to leave out (optional)"
        value={form.ignored_domains}
        onChange={(ignored_domains) => set({ ignored_domains })}
        max={FORM_LIMITS.lists}
        maxLength={FORM_LIMITS.word}
        placeholder="partner.com"
        hint="Your own website is never listed."
        error={problems.ignored_domains}
      />
      <fieldset className="se-fields">
        <legend>Places to read</legend>
        {places.map((place) => {
          const off = place.available === false;
          const price = place.paid && !off ? placePriceWords(place.price) : '';
          return (
            <label key={place.id} className="se-choice">
              <input
                type="checkbox"
                checked={!off && form.sources.includes(place.id)}
                disabled={off}
                onChange={(e) => flip(place.id, e.target.checked)}
              />
              <span className="se-two">
                <span className="rd-place-head">
                  {place.label}
                  {place.paid && !off && <Badge>Billed on top</Badge>}
                </span>
                <span className="muted se-wrap">
                  {off ? place.unavailable_reason || 'Not available on this platform yet.' : place.description}
                  {price ? <span className="rd-place-price"> {price}</span> : null}
                </span>
              </span>
            </label>
          );
        })}
        {problems.sources && <span className="ok-field-error">{problems.sources}</span>}
      </fieldset>
      <Field label="Scan" hint={scheduleCostWords(radar?.price, form.schedule, scanPrice(radar, form.sources))}>
        <select className="input select" value={form.schedule} onChange={(e) => set({ schedule: e.target.value })}>
          {SCHEDULES.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Toggle
        checked={form.alert_harmful}
        label="Tell me about a harmful mention"
        hint="A notification when a scan finds a complaint, an accusation, somebody passing for you or the like."
        onChange={(on) => set({ alert_harmful: on })}
      />
      {editing && (
        <Toggle
          checked={form.is_active}
          label="Scan on the schedule"
          hint="Off: the radar only scans when you start one."
          onChange={(on) => set({ is_active: on })}
        />
      )}
      {listed.length > 0 && (
        <ul className="rd-problems" role="alert">
          {listed.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
