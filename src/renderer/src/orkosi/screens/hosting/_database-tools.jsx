/**
 * _database-tools.jsx — what could be better in the database, what an agent may read in it and has read, and the
 * files the product keeps.
 *
 *   GET  /api/customer-apps/:appId/database-tools?environment=           who may read, how many files
 *   PUT  /api/customer-apps/:appId/database-tools/access                 { access }
 *   GET  /api/customer-apps/:appId/database-tools/advisor?environment=   the last look, or null
 *   POST /api/customer-apps/:appId/database-tools/advisor                { environment } looks now
 *   GET  /api/customer-apps/:appId/database-tools/queries?before=        what agents asked
 *   GET  /api/customer-apps/:appId/database-tools/storage?environment=&folder=&cursor=
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Field, Load, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, Pick, useCanManage } from './_parts.jsx';
import { took } from './_words.js';

const CHOICES = { all: 'The Orkosi assistant and your own agents', assistant: 'The Orkosi assistant only', off: 'No agent' };

function Advisor({ app, environment }) {
  const { run, busy } = useAct();
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/database-tools/advisor`, { environment })), [app.id, environment]);
  const look = async () => {
    if (await run(() => api.post(`${app.hub}/database-tools/advisor`, { environment }), 'The database was looked at.')) state.reload(true);
  };
  const last0 = state.data;
  return (
    <Panel
      title="Advice"
      hint={
        last0
          ? `${fmt.num(last0.tables_checked)} tables looked at ${fmt.ago(last0.ran_at)}`
          : 'Looks for tables that are open to too many, and for slow spots. It is free and changes nothing.'
      }
      actions={
        <Btn icon="search" busy={busy} onClick={look}>
          {last0 ? 'Look again' : 'Look now'}
        </Btn>
      }
    >
      <Load state={state}>
        {(last) =>
          !last ? (
            <p className="ok-none muted">Nobody has looked yet.</p>
          ) : !last.findings.length ? (
            <p className="ok-none">Nothing to improve was found.</p>
          ) : (
            <div className="ok-stack">
              {last.findings.map((f, n) => (
                <div key={n} className="ho-box">
                  <span className="ho-box-head">
                    <span>{f.title}</span>
                    <Badge tone={f.level === 'warn' ? 'warn' : 'info'}>{f.kind === 'security' ? 'Security' : 'Speed'}</Badge>
                  </span>
                  <span>{f.detail}</span>
                  {f.fix && <small className="ho-value">{f.fix}</small>}
                </div>
              ))}
            </div>
          )
        }
      </Load>
    </Panel>
  );
}

function Asked({ app }) {
  const [before, setBefore] = useState([null]);
  const at = before.at(-1);
  const state = useLoad(() => api.get(`${app.hub}/database-tools/queries`, { limit: 20, ...(at ? { before: at } : {}) }), [app.id, at]);
  return (
    <Panel title="What agents asked" flush>
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="What agents asked"
              rows={listOf(body)}
              empty="No agent has asked this database anything."
              cols={[
                { key: 'statement', label: 'Question', render: (q) => <span className="mono ho-value">{q.statement}</span> },
                {
                  key: 'outcome',
                  label: 'Result',
                  render: (q) => (
                    <Badge tone={q.outcome === 'ok' ? 'ok' : 'bad'}>
                      {q.outcome === 'ok' ? `${fmt.num(q.row_count)} ${Number(q.row_count) === 1 ? 'row' : 'rows'}` : fmt.words(q.outcome)}
                    </Badge>
                  ),
                },
                {
                  key: 'by',
                  label: 'By',
                  render: (q) => q.asked_by?.name || (q.asked_by?.source === 'assistant' ? 'Orkosi assistant' : 'An agent'),
                },
                { key: 'when', label: 'When', render: (q) => fmt.ago(q.asked_at) },
                { key: 'took', label: 'Took', align: 'right', render: (q) => took(q.duration_ms) },
              ]}
            />
            {(before.length > 1 || body.page?.has_more) && (
              <div className="ho-pager">
                <Btn icon="arrow-left" disabled={before.length < 2} onClick={() => setBefore(before.slice(0, -1))}>
                  Newer
                </Btn>
                <Btn icon="arrow-right" disabled={!body.page?.has_more} onClick={() => setBefore([...before, body.page.next_cursor])}>
                  Older
                </Btn>
              </div>
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}

function Files({ app, environment }) {
  const [folder, setFolder] = useState('');
  const [cursors, setCursors] = useState([null]);
  const cursor = cursors.at(-1);
  const state = useLoad(
    async () =>
      itemOf(
        await api.get(`${app.hub}/database-tools/storage`, { environment, ...(folder ? { folder } : {}), ...(cursor ? { cursor } : {}) }),
      ),
    [app.id, environment, folder, cursor],
  );
  const go = (next) => {
    setFolder(next);
    setCursors([null]);
  };
  const nameOf = (path) => String(path).slice(folder.length) || path;
  return (
    <Panel
      title="Files"
      hint={folder ? `In ${folder}` : 'Pictures and documents your product keeps beside its database.'}
      flush
      actions={
        folder && (
          <Btn icon="arrow-left" onClick={() => go(folder.replace(/[^/]+\/$/, ''))}>
            Up
          </Btn>
        )
      }
    >
      <Load state={state}>
        {(data) => (
          <>
            <Table
              label="Files"
              rows={[
                ...(data.folders || []).map((f) => ({ id: `f-${f.folder ?? f}`, folder: f.folder ?? f })),
                ...(data.objects || []).map((o) => ({ ...o, id: o.key })),
              ]}
              empty="No file is kept here."
              cols={[
                {
                  key: 'name',
                  label: 'Name',
                  render: (r) =>
                    r.folder ? (
                      <button type="button" className="ok-out" onClick={() => go(r.folder)}>
                        {nameOf(r.folder)}
                      </button>
                    ) : (
                      <span className="mono ho-value">{nameOf(r.key)}</span>
                    ),
                },
                { key: 'bytes', label: 'Size', align: 'right', render: (r) => (r.folder ? '' : fmt.bytes(r.bytes)) },
                { key: 'at', label: 'Changed', render: (r) => (r.folder ? 'Folder' : fmt.ago(r.modified_at)) },
              ]}
            />
            {(cursors.length > 1 || data.next_cursor) && (
              <div className="ho-pager">
                <Btn disabled={cursors.length < 2} onClick={() => setCursors(cursors.slice(0, -1))}>
                  Back
                </Btn>
                <Btn disabled={!data.next_cursor} onClick={() => setCursors([...cursors, data.next_cursor])}>
                  More
                </Btn>
              </div>
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}

export function DatabaseTools({ app, env }) {
  const environment = env === 'prod' ? 'production' : 'dev';
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/database-tools`, { environment })), [app.id, environment]);
  const allow = async (choice) => {
    const said = state.data.access_choices.find((c) => c.access === choice.access)?.words;
    if (!(await confirm({ title: 'Change who may read this database?', body: said, yes: 'Change it' }))) return;
    if (await run(() => api.put(`${app.hub}/database-tools/access`, choice), 'Saved.')) state.reload(true);
  };
  return (
    <>
      {asking}
      <Advisor app={app} environment={environment} />
      <Load state={state}>
        {(data) => (
          <Panel title="Agents that may read it" hint={data.access?.words}>
            <Field
              label="Who may read"
              hint={`They can only read, up to ${fmt.num(data.limits?.max_rows)} rows at a time. ${fmt.num(data.asked_today)} of ${fmt.num(data.limits?.daily_queries)} questions asked in the last 24 hours.`}
            >
              <Pick
                value={data.access?.access}
                disabled={!can || busy}
                onChange={(access) => allow({ access })}
                items={data.access_choices.map((c) => [c.access, CHOICES[c.access] || c.words])}
              />
            </Field>
          </Panel>
        )}
      </Load>
      <Asked app={app} />
      <Files app={app} environment={environment} />
    </>
  );
}
