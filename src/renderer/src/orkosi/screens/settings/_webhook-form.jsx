/**
 * _webhook-form.jsx — a webhook made or changed: its name and address, the events it is told about, extra headers.
 * Routes: POST /settings/webhooks, PATCH /settings/webhooks/:id (only what changed).
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Field, Modal, Toggle, useAct } from '../../kit.jsx';
import { basicsProblems, changesOf, headersBody, headersProblem } from './_webhooks.js';

const NO_EVENT = 'Choose at least one event, or every event.';

/** @param {{ endpoint?: any, catalogue: any, onSaved: (endpoint: any) => void, onClose: () => void }} props */
export function WebhookForm({ endpoint = null, catalogue, onSaved, onClose }) {
  const { run, busy } = useAct();
  const [name, setName] = useState(endpoint?.name || '');
  const [url, setUrl] = useState(endpoint?.url || '');
  const [all, setAll] = useState(Boolean(endpoint?.all_events));
  const [chosen, setChosen] = useState(endpoint?.events || []);
  const [rows, setRows] = useState(endpoint ? null : []); // null: the headers stay as they are
  const [wrong, setWrong] = useState({});
  const names = endpoint?.header_names || [];
  const save = async () => {
    const found = basicsProblems({ name, url });
    if (!all && !chosen.length) found.events = NO_EVENT;
    const headers = rows ? headersProblem(rows, catalogue?.refused_headers) : '';
    if (headers) found.headers = headers;
    setWrong(found);
    if (Object.keys(found).length) return;
    const body = endpoint
      ? changesOf(endpoint, { name, url, all, chosen, rows })
      : { name: name.trim(), url: url.trim(), all_events: all, events: all ? [] : chosen, headers: headersBody(rows) };
    if (endpoint && !Object.keys(body).length) {
      onClose();
      return;
    }
    const out = await run(
      () => (endpoint ? api.patch(`/settings/webhooks/${seg(endpoint.id)}`, body) : api.post('/settings/webhooks', body)),
      endpoint ? 'Saved. It applies to the next delivery.' : undefined,
    );
    if (out !== undefined) onSaved(itemOf(out));
  };
  return (
    <Modal
      title={endpoint ? 'Edit webhook' : 'Create webhook'}
      wide
      busy={busy}
      yes={endpoint ? 'Save changes' : 'Create webhook'}
      onSubmit={save}
      onClose={onClose}
    >
      <Field label="Name" hint="Only you see it. For example: Order system." error={wrong.name}>
        <input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label="Address"
        hint="A public https address on your server. Orkosi sends each event there as a POST with a JSON body."
        error={wrong.url}
      >
        <input
          className="input"
          value={url}
          placeholder="https://example.com/hooks/orkosi"
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
        />
      </Field>
      <Toggle checked={all} onChange={setAll} label="Every event, including ones added later" />
      {!all && <Events groups={catalogue?.groups} chosen={chosen} onChosen={setChosen} />}
      {wrong.events && !all && !chosen.length && <span className="ok-field-error">{wrong.events}</span>}
      {rows ? (
        <Headers rows={rows} onRows={setRows} error={wrong.headers} />
      ) : (
        <div className="row between">
          <span className="muted">
            {names.length
              ? `Extra headers sent with every delivery: ${names.join(', ')}. The values are hidden; replacing starts from an empty list.`
              : 'No extra headers are sent.'}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => setRows([{ name: '', value: '' }])}>
            {names.length ? 'Replace the headers' : 'Add headers'}
          </button>
        </div>
      )}
    </Modal>
  );
}

function Events({ groups = [], chosen, onChosen }) {
  const [q, setQ] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = groups
    .map((g) => ({
      ...g,
      events: g.events.filter(
        (e) =>
          (e.wired || chosen.includes(e.name)) && words.every((w) => `${e.name} ${e.description} ${g.label}`.toLowerCase().includes(w)),
      ),
    }))
    .filter((g) => g.events.length);
  const flip = (names, on) => onChosen([...chosen.filter((n) => !names.includes(n)), ...(on ? names : [])]);
  return (
    <>
      <input
        className="input"
        type="search"
        value={q}
        placeholder="Find an event"
        aria-label="Find an event"
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="st-events" role="group" aria-label="Events">
        {shown.map((g) => {
          const names = g.events.map((e) => e.name);
          const every = names.every((n) => chosen.includes(n));
          return (
            <section key={g.key}>
              <div className="row between">
                <h4>{g.label}</h4>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => flip(names, !every)}>
                  {every ? 'None of these' : 'All of these'}
                </button>
              </div>
              {g.events.map((e) => (
                <label key={e.name} className="st-check">
                  <input type="checkbox" checked={chosen.includes(e.name)} onChange={(ev) => flip([e.name], ev.target.checked)} />
                  <span className="st-words">
                    <span>{e.description}</span>
                    <code className="muted">{e.name}</code>
                  </span>
                </label>
              ))}
            </section>
          );
        })}
        {!shown.length && <p className="muted">No event matches.</p>}
      </div>
    </>
  );
}

function Headers({ rows, onRows, error }) {
  const set = (n, patch) => onRows(rows.map((r, i) => (i === n ? { ...r, ...patch } : r)));
  return (
    <div className="ok-stack">
      <div className="row between">
        <span className="muted">Extra headers. Add them only if your server asks for them.</span>
        <button type="button" className="btn btn-sm" onClick={() => onRows([...rows, { name: '', value: '' }])}>
          Add a header
        </button>
      </div>
      {rows.map((r, n) => (
        <div key={n} className="row">
          <input
            className="input"
            value={r.name}
            placeholder="Name"
            aria-label={`Header ${n + 1} name`}
            onChange={(e) => set(n, { name: e.target.value })}
          />
          <input
            className="input"
            value={r.value}
            placeholder="Value"
            aria-label={`Header ${n + 1} value`}
            onChange={(e) => set(n, { value: e.target.value })}
          />
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onRows(rows.filter((_, i) => i !== n))}>
            Remove
          </button>
        </div>
      ))}
      {error && <span className="ok-field-error">{error}</span>}
    </div>
  );
}
