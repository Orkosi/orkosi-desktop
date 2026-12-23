/**
 * _editor-find.jsx — find words in every file of the branch, open the line, or replace them all in one commit.
 *
 *   GET  /api/customer-apps/:app/editor/search?q=…&branch=…&case=1&regex=1&limit=200
 *   POST /api/customer-apps/:app/editor/replace   { q, replace, case, regex, expected_matches, branch }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Load, Modal, Rows, SearchBox, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { appPath } from './_parts.jsx';

export function Find({ app, branch, writable, onClose, onOpen, onReplaced }) {
  const [q, setQ] = useState('');
  const [exact, setExact] = useState(false);
  const [regex, setRegex] = useState(false);
  const [next, setNext] = useState('');
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const rules = { ...(exact ? { case: 1 } : {}), ...(regex ? { regex: 1 } : {}) };
  const found = useLoad(
    () => api.get(`${appPath(app)}/editor/search`, { q, branch, limit: 200, ...rules }).then(itemOf),
    [app.id, branch, q, exact, regex],
    { skip: q.trim().length < 2 },
  );
  const matches = found.data?.matches || [];
  const files = new Set(matches.map((m) => m.path)).size;
  const replace = async () => {
    const yes = await confirm({
      title: `Replace in ${files} ${files === 1 ? 'file' : 'files'}?`,
      body: `"${q}" becomes ${next ? `"${next}"` : 'nothing'} on ${matches.length} ${matches.length === 1 ? 'line' : 'lines'}. It is one version you can go back from.`,
      yes: 'Replace all',
      danger: !next,
    });
    if (!yes) return;
    const out = await run(
      () =>
        api
          .post(`${appPath(app)}/editor/replace`, {
            q,
            replace: next,
            branch,
            expected_matches: matches.length,
            ...(exact ? { case: true } : {}),
            ...(regex ? { regex: true } : {}),
          })
          .then(itemOf),
      'Replaced.',
    );
    if (!out) return;
    onReplaced(out.paths || []);
    found.reload();
  };
  // (the question stands over this window, so it is drawn beside it and not inside it)
  return (
    <>
      <Modal title="Find in files" onClose={onClose} wide footer={null}>
        <div className="pd-bar">
          <SearchBox value={q} onChange={setQ} placeholder="Words to find" />
          <label className="row">
            <input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} /> Match capitals
          </label>
          <label className="row">
            <input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} /> Pattern
          </label>
        </div>
        {q.trim().length >= 2 && (
          <Load state={found} isEmpty={(d) => !d?.matches?.length} empty={<p className="muted">Nothing has these words.</p>}>
            {() => (
              <>
                <p className="muted">
                  {fmt.num(matches.length)} {matches.length === 1 ? 'line' : 'lines'} in {fmt.num(files)} {files === 1 ? 'file' : 'files'}
                  {found.data.partial ? ', and maybe more: the search stopped early' : ''}.
                </p>
                {writable && !found.data.partial && (
                  <div className="pd-bar">
                    <Field label="Replace with">
                      <input className="input" value={next} onChange={(e) => setNext(e.target.value)} />
                    </Field>
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={replace}>
                      Replace all
                    </button>
                  </div>
                )}
                <Rows
                  items={matches.map((m, i) => ({
                    id: i,
                    at: m,
                    title: <span className="pd-match">{String(m.text).trim()}</span>,
                    sub: `${m.path}, line ${m.line}`,
                  }))}
                  onOpen={(row) => onOpen(row.at.path, row.at.line)}
                />
              </>
            )}
          </Load>
        )}
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </Modal>
      {asking}
    </>
  );
}
