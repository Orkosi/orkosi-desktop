import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Facts, Field, Load, Out, Page, Panel, Table, Toggle, useAct, useLoad } from '../../kit.jsx';
import { webPathOf } from '../../nav.js';

const show = (v) => (v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v, null, 2));
function Result({ data, views }) {
  const blocks = views
    .map((view, i) => {
      const v = data[view.key];
      if (view.type === 'stats' && view.fields?.length)
        return <Facts key={i} items={view.fields.map((f) => [f.label, show(data[f.key])])} />;
      if (v == null) return null;
      if (view.type === 'table' && Array.isArray(v) && view.columns?.length)
        return <Table key={i} rows={v.slice(0, 200)} cols={view.columns.map((c) => ({ ...c, render: (r) => show(r[c.key]) }))} />;
      if (view.type === 'list' && Array.isArray(v))
        return (
          <ul key={i}>
            {v.map((row, n) => (
              <li key={n}>{show(row)}</li>
            ))}
          </ul>
        );
      if (view.type === 'image' && typeof v === 'string' && v.trim().startsWith('<svg'))
        return (
          <img
            key={i}
            width={280}
            alt={view.label || 'Generated picture'}
            src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(v)}
          />
        );
      if (view.key === 'download_url' && /^https:\/\//.test(v))
        return (
          <Out key={i} href={v}>
            {view.label || 'Download'}
          </Out>
        );
      return (
        <Field key={i} label={view.label || 'Output'}>
          <textarea readOnly rows={5} className="input" value={show(v)} />
        </Field>
      );
    })
    .filter(Boolean);
  return (
    <Panel title="Result" actions={<Copy text={show(data)} label="Copy result" />}>
      <div className="ok-stack">{blocks.length ? blocks : <textarea className="input" readOnly rows={8} value={show(data)} />}</div>
    </Panel>
  );
}
function Form({ tool }) {
  const { origin, page } = useOrkosi();
  const { run, busy } = useAct();
  const { compute } = tool;
  const [values, set] = useState(() =>
    Object.fromEntries((compute?.inputs || []).map((f) => [f.name, f.default ?? (f.type === 'boolean' ? false : '')])),
  );
  const [result, display] = useState(null);
  async function submit(e) {
    e.preventDefault();
    const input = {};
    for (const f of compute.inputs) {
      const v = values[f.name];
      if (f.type === 'boolean') input[f.name] = v === true;
      else if (v != null && String(v).trim())
        input[f.name] = f.type === 'number' ? Number(v) : f.type === 'textarea' ? v : String(v).trim();
    }
    display(null);
    const answer = await run(() => api.post('/tools/run/' + seg(tool.slug), { input }).then(itemOf));
    if (answer?.result) display(answer.result);
  }
  return (
    <>
      <Panel title={tool.name} hint={tool.short} actions={<Out href={origin + webPathOf(page) + '/' + seg(tool.slug)}>Full tool</Out>}>
        {!compute?.inputs ? (
          <p>Open the full tool to use it in the browser.</p>
        ) : (
          <form className="ok-stack" onSubmit={submit}>
            {compute.inputs.map((f) => {
              const v = values[f.name];
              const change = (value) => set({ ...values, [f.name]: value });
              const props = {
                className: 'input',
                disabled: busy,
                value: v ?? '',
                required: f.required,
                onChange: (e) => change(e.target.value),
              };
              if (f.type === 'boolean')
                return <Toggle key={f.name} label={f.label} hint={f.help} checked={v} disabled={busy} onChange={change} />;
              return (
                <Field key={f.name} label={f.label} hint={f.help}>
                  {f.type === 'select' ? (
                    <select {...props}>
                      <option value="">Choose</option>
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : f.type === 'textarea' ? (
                    <textarea {...props} placeholder={f.placeholder} rows={f.rows || 5} />
                  ) : (
                    <input
                      {...props}
                      type={f.type === 'number' ? 'number' : 'text'}
                      step={f.integer ? 1 : 'any'}
                      placeholder={f.placeholder}
                      min={f.min}
                      max={f.max}
                    />
                  )}
                </Field>
              );
            })}
            {compute.ai && <p className="muted">This tool sends your input to an AI model and counts toward the daily limit.</p>}
            <div className="row">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {compute.action || 'Run tool'}
              </button>
              {compute.example && (
                <button
                  className="btn"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    set({ ...values, ...compute.example });
                    display(null);
                  }}
                >
                  Use example
                </button>
              )}
            </div>
          </form>
        )}
      </Panel>
      {result && <Result data={result} views={compute.output || []} />}
    </>
  );
}
export default function FreeTools() {
  const state = useLoad(() => api.get('/tools/registry').then(itemOf), []);
  const [query, search] = useState('');
  const [tool, choose] = useState(null);
  return (
    <Page narrow back={tool ? { label: 'All tools', onClick: () => choose(null) } : undefined}>
      {tool ? (
        <Form tool={tool} />
      ) : (
        <Load state={state}>
          {({ tools }) => {
            const matches = tools.filter((t) =>
              [t.name, t.short, t.category, t.slug].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
            );
            return (
              <>
                <input
                  className="input"
                  aria-label="Find a tool"
                  placeholder="Find a tool"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <Panel title={matches.length + ' tools'}>
                  <Table
                    rows={matches}
                    keyOf={(t) => t.slug}
                    cols={[
                      {
                        key: 'name',
                        label: 'Tool',
                        render: (t) => (
                          <button className="btn btn-sm" onClick={() => choose(t)}>
                            {t.name}
                          </button>
                        ),
                      },
                      { key: 'short', label: 'Description' },
                    ]}
                  />
                </Panel>
              </>
            );
          }}
        </Load>
      )}
    </Page>
  );
}
