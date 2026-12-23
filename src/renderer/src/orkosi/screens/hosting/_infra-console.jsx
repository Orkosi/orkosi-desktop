/**
 * _infra-console.jsx — the terminal of a rented machine, or the SQL console of a rented database: a line is sent,
 * what it answered is written under it. Everything run here is recorded with who ran it.
 *
 *   GET  /api/customer-infra/resources/:id/console        { prompt, banner, history }
 *   POST /api/customer-infra/resources/:id/console/exec   { command } → { stdout, stderr, exit_code }
 *   POST /api/customer-infra/resources/:id/console/sql    { sql } → { columns, rows, command, error }
 */
import { useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Load, Panel, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, LogBox } from './_parts.jsx';
import { cellText } from './_database-table.jsx';

/** The lines an answer is written in. */
function written(kind, out) {
  const plain = (text, level) =>
    String(text)
      .replace(/\n$/, '')
      .split('\n')
      .map((message) => ({ message, level }));
  if (kind !== 'database') {
    const lines = [...(out.stdout ? plain(out.stdout, 'info') : []), ...(out.stderr ? plain(out.stderr, 'error') : [])];
    if (out.exit_code) lines.push({ message: `It ended with code ${out.exit_code}`, level: 'muted' });
    return lines;
  }
  if (out.error) return plain(out.error, 'error');
  const cols = out.columns || [];
  if (!cols.length) return [{ message: [out.command || 'Done', out.row_count || ''].join(' ').trim(), level: 'muted' }];
  const cells = (out.rows || []).map((r) => (Array.isArray(r) ? r : cols.map((c) => r[c])).map(cellText));
  const wide = cols.map((c, i) => Math.max(String(c).length, ...cells.map((r) => r[i].length)));
  const row = (r) => ({ message: r.map((v, i) => String(v).padEnd(wide[i])).join(' | '), level: 'info' });
  return [
    row(cols),
    { message: wide.map((w) => '-'.repeat(w)).join('-+-'), level: 'muted' },
    ...cells.map(row),
    { message: `${cells.length} ${cells.length === 1 ? 'row' : 'rows'}`, level: 'muted' },
  ];
}

export function Console({ r }) {
  const sql = r.kind === 'database';
  const at = `/customer-infra/resources/${r.id}/console`;
  const state = useLoad(async () => itemOf(await api.get(at)), [r.id]);
  const [lines, setLines] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState(false);
  const typed = useRef({ all: [], at: -1 });
  const push = (more) => setLines((l) => [...l, ...more].slice(-2000));
  const send = async (e) => {
    e.preventDefault();
    const line = text.trim();
    if (!line || busy) return;
    setBusy(true);
    setText('');
    typed.current = { all: [line, ...typed.current.all].slice(0, 100), at: -1 };
    push([{ message: `${state.data?.prompt || (sql ? 'app=# ' : '$ ')}${line}`, level: 'cmd' }]);
    try {
      push(written(r.kind, itemOf(await api.post(`${at}/${sql ? 'sql' : 'exec'}`, sql ? { sql: line } : { command: line }))));
    } catch (err) {
      push([{ message: err.message, level: 'error' }]);
    } finally {
      setBusy(false);
    }
  };
  // (up and down bring back what was typed before, as in any terminal)
  const earlier = (e) => {
    const { all, at: n } = typed.current;
    if (!['ArrowUp', 'ArrowDown'].includes(e.key) || !all.length) return;
    e.preventDefault();
    const next = e.key === 'ArrowUp' ? Math.min(n + 1, all.length - 1) : Math.max(n - 1, -1);
    typed.current.at = next;
    setText(all[next] || '');
  };
  return (
    <Panel
      title={sql ? 'SQL console' : 'Terminal'}
      hint={
        sql
          ? 'One statement at a time, run on your own database. It can change and delete data.'
          : 'One command at a time, run on your own machine.'
      }
      actions={
        <Btn
          icon="history"
          onClick={() => {
            if (!past) state.reload(true);
            setPast(!past);
          }}
        >
          {past ? 'Hide what was run' : 'What was run'}
        </Btn>
      }
    >
      <Load state={state}>
        {(data) => (
          <>
            <LogBox label={sql ? 'SQL console' : 'Terminal'} lines={[{ message: data.banner || '', level: 'muted' }, ...lines]} />
            <form className="ho-console-in" onSubmit={send}>
              <span className="mono muted">{data.prompt}</span>
              <input
                className="input"
                aria-label={sql ? 'SQL statement' : 'Command'}
                spellCheck={false}
                autoComplete="off"
                value={text}
                placeholder={sql ? 'select version();' : 'uname -a'}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={earlier}
              />
              <button type="submit" className="btn" disabled={busy || !text.trim()}>
                Run
              </button>
            </form>
            {past && (
              <Table
                label="What was run"
                rows={data.history || []}
                empty="Nothing was run here yet."
                cols={[
                  { key: 'when', label: 'When', render: (h) => fmt.time(h.created_at) },
                  { key: 'by', label: 'By', render: (h) => h.actor_email || '' },
                  { key: 'text', label: sql ? 'Statement' : 'Command', render: (h) => <span className="mono ho-value">{h.text}</span> },
                  { key: 'ok', label: '', render: (h) => <Badge tone={h.ok ? 'ok' : 'bad'}>{h.ok ? 'Worked' : 'Failed'}</Badge> },
                ]}
              />
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}
