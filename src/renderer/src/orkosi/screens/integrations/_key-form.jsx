/**
 * _key-form.jsx — a new API key: its name, what it may do, until when, and (where the workspace has the creative API)
 * the most it may spend in a month. The key itself is in the answer, once.
 *
 *   GET  /api/settings/api-keys/scopes            POST /api/organizations/:orgId/api-keys
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Load, Modal, Out, Toggle, useAct, useLoad } from '../../kit.jsx';
import { scopeGroups } from './_key-words.js';

/** Tomorrow, as the date field writes it. */
const tomorrow = () => new Date(Date.now() + 86_400_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

const Scopes = ({ groups, chosen, onTurn }) => (
  <div className="in-scopes">
    {groups.map((g) => (
      <fieldset key={g.area}>
        <legend>{g.label}</legend>
        {g.scopes.map((s) => (
          <label key={s.id} className="row" title={s.id}>
            <input type="checkbox" name="scopes" value={s.id} checked={chosen.includes(s.id)} onChange={() => onTurn(s.id)} /> {s.label}
          </label>
        ))}
      </fieldset>
    ))}
  </div>
);

export function NewKey({ path, onClose, onMade }) {
  const { origin } = useOrkosi();
  const state = useLoad(() => api.get('/settings/api-keys/scopes'), []);
  const { run, busy } = useAct();
  const [form, setForm] = useState({ name: '', description: '', expires: '', cap: '', terms: false });
  const [scopes, setScopes] = useState([]);
  const put = (patch) => setForm({ ...form, ...patch });
  const turn = (id) => setScopes(scopes.includes(id) ? scopes.filter((s) => s !== id) : [...scopes, id]);

  const body = itemOf(state.data);
  const creative = body?.creative?.open && body.creative.scopes?.length ? body.creative : null;
  const needsTerms = Boolean(creative?.terms && !creative.terms.accepted && !form.terms && scopes.some((s) => creative.scopes.includes(s)));
  const cap = form.cap.trim();
  const capWrong = Boolean(cap) && (!/^\d+$/.test(cap) || (creative?.max_spend_cap_cents && Number(cap) > creative.max_spend_cap_cents));
  const make = async () => {
    const out = await run(
      () =>
        api.post(path, {
          name: form.name.trim(),
          scopes,
          ...(form.description.trim() ? { description: form.description.trim() } : {}),
          ...(form.expires ? { expires_at: form.expires } : {}),
          ...(creative && cap ? { monthly_spend_cap_cents: Number(cap) } : {}),
          ...(creative && form.terms ? { accept_creative_terms: creative.terms?.version } : {}),
        }),
      'API key created.',
    );
    if (out) onMade(out.key || itemOf(out).key);
  };
  return (
    <Modal
      wide
      title="New API key"
      hint="A key can do only what you choose here."
      yes="Create API key"
      busy={busy}
      disabled={!form.name.trim() || !scopes.length || needsTerms || capWrong}
      onClose={onClose}
      onSubmit={make}
    >
      <div className="ok-form-row">
        <Field label="Name">
          <input
            className="input"
            name="key-name"
            placeholder="e.g. CI/CD pipeline"
            value={form.name}
            onChange={(e) => put({ name: e.target.value })}
          />
        </Field>
        <Field label="Last day it works (optional)" hint="Leave empty for no expiration.">
          <input
            className="input"
            type="date"
            name="key-expires"
            min={tomorrow()}
            value={form.expires}
            onChange={(e) => put({ expires: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Description (optional)">
        <input className="input" name="key-description" value={form.description} onChange={(e) => put({ description: e.target.value })} />
      </Field>
      <strong>What it may do</strong>
      <Load state={state}>{() => <Scopes groups={scopeGroups(body.scopes || [])} chosen={scopes} onTurn={turn} />}</Load>
      {creative && (
        <section className="ok-stack">
          <strong>Creative API (early access)</strong>
          <span className="muted">
            Images and videos by API for this workspace. Each result is paid from your credits at the same price as in the studio.
          </span>
          {creative.scopes.map((s) => (
            <label key={s} className="row">
              <input type="checkbox" checked={scopes.includes(s)} onChange={() => turn(s)} /> {s}
            </label>
          ))}
          {creative.terms && !creative.terms.accepted && (
            <>
              <Toggle
                label="I accept the terms of the creative API for this workspace"
                checked={form.terms}
                onChange={(terms) => put({ terms })}
              />
              {creative.terms.url && <Out href={new URL(creative.terms.url, origin).href}>Read the terms</Out>}
            </>
          )}
          <Field
            label="Monthly limit for this key, in credits (optional)"
            hint="The most this key may spend on creative work in a calendar month. A request past it is refused and not charged."
            error={capWrong && 'Enter a whole number of credits, or leave it empty for no limit.'}
          >
            <input className="input" inputMode="numeric" value={form.cap} onChange={(e) => put({ cap: e.target.value })} />
          </Field>
        </section>
      )}
    </Modal>
  );
}
