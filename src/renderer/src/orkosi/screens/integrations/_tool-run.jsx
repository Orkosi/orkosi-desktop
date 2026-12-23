/**
 * _tool-run.jsx — a free tool that runs on Orkosi: the form its registry entry describes and what it answered. A file
 * it made is behind an address of one hour, and is kept on this computer from here.
 *
 *   POST /api/tools/run/:slug     { input } → { data: { slug, result } }
 *   GET  /api/tools/file/:slug    the file a tool made (its `download_url`)
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Field, Icon, InBrowser, Out, Panel, Stats, Table, Toggle, useAct } from '../../kit.jsx';
import { Snippet } from './_app.jsx';
import { actionOf, asText, buildInput, exampleValues, initialValues, isOptional, keep, missingOf, sayValue } from './_tool-form.js';

const MAX_ROWS = 200;

/** One field of a tool, by its kind. */
function Input({ field: f, value, onChange }) {
  if (f.type === 'boolean') return <Toggle label={f.label} hint={f.help} checked={value === true} onChange={onChange} />;
  const box = { className: 'input', name: f.name, value: value ?? '', onChange: (e) => onChange(e.target.value) };
  const wide = f.type === 'textarea' || (f.type === 'text' && (f.max || 0) > 200);
  return (
    <div className={wide ? 'in-wide' : ''}>
      <Field label={isOptional(f) ? `${f.label} (optional)` : f.label} hint={f.help}>
        {f.type === 'select' ? (
          <select {...box}>
            {(f.options || []).map((o) => (
              <option key={o.value ?? o} value={o.value ?? o}>
                {o.label ?? o}
              </option>
            ))}
          </select>
        ) : f.type === 'textarea' ? (
          <textarea {...box} className="input in-area" rows={Math.min(f.rows || 4, 10)} maxLength={f.max} placeholder={f.placeholder} />
        ) : (
          <input
            {...box}
            inputMode={f.type === 'number' ? 'decimal' : undefined}
            maxLength={f.type === 'text' ? f.max : undefined}
            placeholder={f.placeholder}
          />
        )}
      </Field>
    </div>
  );
}

export const Inputs = ({ inputs, values, onChange }) => (
  <div className="in-fields">
    {inputs.map((f) => (
      <Input key={f.name} field={f} value={values[f.name]} onChange={(v) => onChange({ ...values, [f.name]: v })} />
    ))}
  </div>
);

/** The file a tool made: Orkosi's own is kept through the app (it asks where), any other opens in the browser. */
function Made({ url, name }) {
  const { origin, toast } = useOrkosi();
  const { run, busy } = useAct();
  const at = new URL(url, origin);
  if (at.origin !== new URL(origin).origin || !at.pathname.startsWith('/api/')) return <Out href={at.href}>Open the file</Out>;
  const save = async () => {
    const out = await run(() => api.save(at.pathname.slice('/api'.length), Object.fromEntries(at.searchParams), name));
    if (out?.saved) toast('Saved on this computer.', 'ok');
  };
  return (
    <div className="row">
      <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
        <Icon name="download" /> Save the file
      </button>
      <span className="muted">Kept by Orkosi for one hour.</span>
    </div>
  );
}

function View({ view, result, tool }) {
  const value = view.key ? result[view.key] : undefined;
  if (view.type === 'stats') {
    const facts = view.fields.map((f) => ({ id: f.key, label: f.label, value: sayValue(result[f.key], f.format) }));
    const long = facts.filter((f) => f.value.length > 28);
    return (
      <>
        <Stats items={facts.filter((f) => f.value.length <= 28)} />
        {long.map((f) => (
          <p key={f.id}>
            <span className="muted">{f.label}: </span>
            {f.value}
          </p>
        ))}
      </>
    );
  }
  if (view.type === 'table') {
    const rows = Array.isArray(value) ? value : [];
    if (!rows.length) return null;
    return (
      <div className="ok-stack">
        <strong>{view.label}</strong>
        <Table
          label={view.label}
          rows={rows.slice(0, MAX_ROWS)}
          keyOf={(_row, n) => n}
          cols={view.columns.map((c) => ({ key: c.key, label: c.label, render: (row) => sayValue(row?.[c.key], c.format) }))}
        />
        {rows.length > MAX_ROWS && (
          <span className="muted">
            Showing the first {MAX_ROWS} of {rows.length} rows.
          </span>
        )}
      </div>
    );
  }
  if (view.type === 'list')
    return Array.isArray(value) && value.length ? (
      <div className="ok-stack">
        <strong>{view.label}</strong>
        <ul className="in-list">
          {value.map((entry, n) => (
            <li key={n}>{sayValue(entry)}</li>
          ))}
        </ul>
      </div>
    ) : null;
  const text = asText(value);
  if (!text) return null;
  if (view.key === 'download_url') return <Made url={text} name={result.filename || tool.slug} />;
  const file = view.filename && (
    <button type="button" className="btn btn-sm" onClick={() => keep(text, view.filename)}>
      <Icon name="download" /> Save as a file
    </button>
  );
  if (view.type === 'image')
    return text.startsWith('<svg') ? (
      <div className="ok-stack">
        <img
          className="in-made"
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`}
          alt={`${view.label} of the ${tool.name}`}
        />
        <div className="row">
          {file}
          <Copy text={text} label="Copy SVG" />
        </div>
      </div>
    ) : null;
  return (
    <div className="ok-stack">
      <Snippet title={view.label} text={text} />
      {file && <div className="row">{file}</div>}
    </div>
  );
}

export function RunTool({ tool, onRan }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const { inputs = [], output = [], example } = tool.compute;
  const [values, setValues] = useState(() => initialValues(inputs));
  const [result, setResult] = useState(null);
  const go = async (event) => {
    event.preventDefault();
    const missing = missingOf(inputs, values);
    if (missing.length) return toast(missing.map((f) => `${f.label} is required.`).join(' '));
    const out = itemOf(await run(() => api.post(`/tools/run/${seg(tool.slug)}`, { input: buildInput(inputs, values) })));
    if (out) setResult(out.result ?? out);
    onRan?.();
    return undefined;
  };
  return (
    <>
      <Panel label={tool.name}>
        <form className="ok-form" onSubmit={go}>
          <Inputs inputs={inputs} values={values} onChange={setValues} />
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy && <Icon name="loader-circle" className="spin" />} {actionOf(tool)}
            </button>
            {example && (
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setValues(exampleValues(tool.compute))}>
                Try an example
              </button>
            )}
          </div>
        </form>
      </Panel>
      {result && (
        <Panel title="Result">
          {output.map((view, n) => (
            <View key={view.key || n} view={view} result={result} tool={tool} />
          ))}
        </Panel>
      )}
    </>
  );
}

/** A document of this computer is converted by a page of Orkosi: the app cannot send a file and take one back yet. */
export const DocumentNote = ({ tool }) =>
  /^(pdf-to-word|word-to-pdf)$/.test(tool.slug) ? (
    <InBrowser what="Converting a document that is on this computer" path={`/tools/${tool.slug}`} />
  ) : null;
