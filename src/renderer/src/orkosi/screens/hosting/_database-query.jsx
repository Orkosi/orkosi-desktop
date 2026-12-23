/**
 * _database-query.jsx — asking the database a question in SQL. The server runs it on a connection that can only
 * read, so nothing typed here can change a row.
 *
 *   POST /api/customer-apps/:appId/hosting/environments/:env/database/query   { sql }
 *   POST …/database/query/export   { sql, format: 'csv' | 'json' }   the answer as a file, kept on this computer
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Icon, Panel, fmt } from '../../kit.jsx';
import { Note } from './_parts.jsx';
import { Encrypted, Grid, SaveAs, encryptedOf } from './_database-table.jsx';
import { took } from './_words.js';

export function Query({ app, env }) {
  const [sql, setSql] = useState('');
  const [out, setOut] = useState(null); // { data, sql } or { error }
  const [busy, setBusy] = useState(false);
  const at = `${app.hub}/hosting/environments/${env}/database`;
  const ask = async () => {
    if (!sql.trim() || busy) return;
    const asked = sql.trim();
    setBusy(true);
    try {
      setOut({ data: itemOf(await api.post(`${at}/query`, { sql: asked })), sql: asked });
    } catch (error) {
      setOut({ error: error.message }); // (the database says what is wrong with the statement: kept beside it)
    } finally {
      setBusy(false);
    }
  };
  const data = out?.data;
  const columns = (data?.columns || []).map((c) => (typeof c === 'string' ? c : c.name));
  return (
    <>
      <Panel title="Ask in SQL" hint="It can only read: a statement that would change something is refused. Up to 200 rows are shown.">
        <form
          className="ok-stack"
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
        >
          <textarea
            className="input ho-sql"
            aria-label="SQL"
            spellCheck={false}
            value={sql}
            placeholder="select * from orders order by created_at desc limit 20"
            onChange={(e) => setSql(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                ask();
              }
            }}
          />
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy || !sql.trim()}>
              <Icon name={busy ? 'loader-circle' : 'play'} className={busy ? 'spin' : ''} /> Run
            </button>
            <span className="muted">Or press Command and Enter</span>
          </div>
        </form>
      </Panel>
      {out?.error && <Note tone="bad">{out.error}</Note>}
      {data && (
        <Panel
          title={`${fmt.num(data.rowCount ?? data.rows.length)} ${(data.rowCount ?? data.rows.length) === 1 ? 'row' : 'rows'}`}
          hint={[took(data.durationMs) && `In ${took(data.durationMs)}`, data.truncated && 'Only the first rows are shown.']
            .filter(Boolean)
            .join('. ')}
          flush
          actions={
            // (the statement that gave this answer, not what is being typed now)
            data.rows.length > 0 && <SaveAs at={at} send={(format) => api.saveDrawn(`${at}/query/export`, { sql: out.sql, format })} />
          }
        >
          <Encrypted names={encryptedOf(data)} />
          <Grid label="Answer" columns={columns} rows={data.rows} />
        </Panel>
      )}
    </>
  );
}
