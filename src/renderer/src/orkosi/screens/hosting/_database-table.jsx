/**
 * _database-table.jsx — one table: its columns and its rows, by pages, in the order the person asks; kept on this
 * computer as a file when they want it. Also the grid any answer of the database is drawn in.
 *
 *   GET /api/customer-apps/:appId/hosting/environments/:env/database/tables/:table
 *   GET …/tables/:table/rows?limit=&offset=&orderBy=&desc=
 *   GET …/database/export                          may this person export, and how much
 *   GET …/tables/:table/export?format=csv|json&orderBy=&desc=   the file
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Load, Panel, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { Btn, Note, Pager } from './_parts.jsx';

/** A value of a cell as text: an object as JSON, nothing as NULL. */
export const cellText = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/**
 * "Save as CSV / JSON": the file is written by the server and named by it; `send(format)` asks for it. A file ends at
 * the server's own limits, so they are said beside the buttons.
 */
export function SaveAs({ at, send }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const may = useLoad(async () => itemOf(await api.get(`${at}/export`)), [at]);
  if (!may.data) return null;
  if (!may.data.can_export) return <span className="muted">Only an owner or admin of this workspace can export data.</span>;
  const keep = async (format) => {
    const out = await run(() => send(format));
    if (out?.saved) toast('Saved on this computer.', 'ok');
  };
  return (
    <span className="ho-acts">
      <span className="muted">
        Up to {fmt.num(may.data.max_rows)} rows or {fmt.num(may.data.max_mb)} MB in one file
      </span>
      {may.data.formats.map((f) => (
        <Btn key={f} icon="download" busy={busy} onClick={() => keep(f)}>
          Save as {f.toUpperCase()}
        </Btn>
      ))}
    </span>
  );
}

/** The rows of a table or an answer: any number of columns, scrolled inside its own box. */
export function Grid({ columns, rows, sort, onSort, label }) {
  if (!rows.length) return <p className="ok-none muted">No rows.</p>;
  return (
    <div className="ho-grid">
      <table aria-label={label}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} aria-sort={sort?.by === c ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                {onSort ? (
                  <button type="button" className="ok-out" onClick={() => onSort(c)}>
                    {c} {sort?.by === c && <Icon name={sort.desc ? 'arrow-down' : 'arrow-up'} size={11} />}
                  </button>
                ) : (
                  c
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, n) => (
            <tr key={n}>
              {columns.map((c, i) => {
                const v = Array.isArray(row) ? row[i] : row[c];
                return (
                  <td key={c} className={v === null || v === undefined ? 'muted' : ''} title={cellText(v)}>
                    {cellText(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const Encrypted = ({ names }) =>
  names?.length > 0 && (
    <Note icon="lock-keyhole">{names.join(', ')}: kept encrypted. What you see here is the encrypted text, not what was written.</Note>
  );
/** The server names the encrypted columns of an answer, as a list or as an object by column. */
export const encryptedOf = (data) =>
  Array.isArray(data?.encrypted)
    ? data.encrypted.map((e) => e?.column || e).filter((e) => typeof e === 'string')
    : Object.keys(data?.encrypted || {});

const LIMIT = 50;
export function OneTable({ app, env, table }) {
  const at = `${app.hub}/hosting/environments/${env}/database`;
  const [offset, setOffset] = useState(0);
  const [sort, setSort] = useState(null);
  const shape = useLoad(async () => itemOf(await api.get(`${at}/tables/${seg(table)}`)), [at, table]);
  const rows = useLoad(
    async () =>
      itemOf(
        await api.get(`${at}/tables/${seg(table)}/rows`, { limit: LIMIT, offset, ...(sort ? { orderBy: sort.by, desc: sort.desc } : {}) }),
      ),
    [at, table, offset, sort],
  );
  return (
    <>
      <Panel
        title="Rows"
        flush
        actions={
          <SaveAs
            at={at}
            send={(format) =>
              api.save(`${at}/tables/${seg(table)}/export`, { format, ...(sort ? { orderBy: sort.by, desc: sort.desc } : {}) })
            }
          />
        }
      >
        <Load state={rows}>
          {(data) => (
            <>
              <Encrypted names={encryptedOf(data)} />
              <Grid
                label={`Rows of ${table}`}
                columns={shape.data?.columns?.map((c) => c.column_name) || Object.keys(data.rows[0] || {})}
                rows={data.rows}
                sort={sort}
                onSort={(by) => {
                  setSort(sort?.by === by ? { by, desc: !sort.desc } : { by, desc: false });
                  setOffset(0);
                }}
              />
              <Pager offset={offset} limit={LIMIT} total={data.total} count={data.rows.length} onChange={setOffset} />
            </>
          )}
        </Load>
      </Panel>
      <Panel title="Columns" flush>
        <Load state={shape}>
          {(data) => (
            <Table
              label="Columns"
              rows={data.columns}
              keyOf={(c) => c.column_name}
              cols={[
                {
                  key: 'column_name',
                  label: 'Column',
                  render: (c) => (
                    <span className="row">
                      <span className="mono">{c.column_name}</span>
                      {data.primaryKey?.includes(c.column_name) && <Badge tone="info">Key</Badge>}
                    </span>
                  ),
                },
                { key: 'data_type', label: 'Kind' },
                { key: 'nullable', label: 'May be empty', render: (c) => (c.nullable ? 'Yes' : 'No') },
                { key: 'column_default', label: 'Starts as', mono: true, render: (c) => c.column_default || '' },
              ]}
            />
          )}
        </Load>
      </Panel>
    </>
  );
}
