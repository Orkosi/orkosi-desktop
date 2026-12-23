/**
 * _editor-versions.jsx — every version of the branch, what each one changed against now, and the way back to it.
 *
 *   GET  /api/customer-apps/:app/editor/versions?branch=…&page=…&limit=20
 *   GET  /api/customer-apps/:app/editor/versions/:sha/changes?branch=…     the files going back would change
 *   POST /api/customer-apps/:app/editor/versions/:sha/restore              { branch, expected_head }
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Out, Panel, Rows, fmt, useAct, useLoad } from '../../kit.jsx';
import { appPath, commitTitle, usePages } from './_parts.jsx';

const ACTION = { create: 'Added again', delete: 'Removed', update: 'Changed' };

function GoBack({ app, branch, version, writable, onClose, onDone }) {
  const { run, busy } = useAct();
  const path = `${appPath(app)}/editor/versions/${seg(version.sha)}`;
  const changes = useLoad(() => api.get(`${path}/changes`, { branch }).then(itemOf), [app.id, branch, version.sha]);
  const d = changes.data;
  const may = writable && d?.restorable && d.files?.length > 0;
  const restore = async () => {
    const out = await run(
      () => api.post(`${path}/restore`, { branch, ...(d.head ? { expected_head: d.head } : {}) }),
      'You are back at that version. The ones after it are still in the list.',
    );
    if (out) onDone();
  };
  return (
    <Modal
      title={`Go back to "${commitTitle(version)}"?`}
      hint="A new version is saved with the files as they were. Nothing is lost: you can come forward again."
      onClose={onClose}
      onSubmit={may ? restore : undefined}
      yes="Go back to it"
      busy={busy}
    >
      <Load state={changes}>
        {(data) => (
          <>
            {data.reason && <p className="pd-note is-warn">{data.reason}</p>}
            {data.files?.length ? (
              <>
                <p>
                  {fmt.num(data.total ?? data.files.length)} {(data.total ?? data.files.length) === 1 ? 'file changes' : 'files change'}:
                </p>
                <ul className="pd-list">
                  {data.files.slice(0, 12).map((f) => (
                    <li key={f.path}>
                      <span className="mono">{f.path}</span> <span className="muted">{ACTION[f.action] || 'Changed'}</span>
                    </li>
                  ))}
                  {data.files.length > 12 && <li className="muted">And {data.files.length - 12} more.</li>}
                </ul>
              </>
            ) : (
              <p className="muted">The files are the same as now.</p>
            )}
          </>
        )}
      </Load>
    </Modal>
  );
}

export function Versions({ app, branch, writable, onChanged }) {
  const { go } = useOrkosi();
  const [opened, setOpened] = useState(null);
  const { state, older, next } = usePages(
    (page) => api.get(`${appPath(app)}/editor/versions`, { branch, page, limit: 20 }).then(itemOf),
    [app.id, branch],
  );
  return (
    <Panel title="Versions" hint={`Every change saved on ${branch}, newest first.`} flush>
      {opened && (
        <GoBack
          app={app}
          branch={branch}
          version={opened}
          writable={writable}
          onClose={() => setOpened(null)}
          onDone={() => {
            setOpened(null);
            onChanged();
          }}
        />
      )}
      <Load state={state} isEmpty={(d) => !older.length && !d?.versions?.length} empty={<Empty icon="history" title="No version yet" />}>
        {(data) => (
          <>
            <Rows
              items={[...older, ...(data.versions || [])].map((v) => ({
                id: v.sha,
                icon: 'history',
                title: commitTitle(v),
                sub: [v.by, fmt.time(v.at)].filter(Boolean).join(' · '),
                right: (
                  <>
                    {v.task_id && (
                      <button type="button" className="ok-out" onClick={() => go('tasks', { task: Number(v.task_id) })}>
                        Task #{v.task_id}
                      </button>
                    )}
                    {v.url && <Out href={v.url}>{v.short}</Out>}
                    {v.is_head ? (
                      <Badge tone="ok">Now</Badge>
                    ) : (
                      <button type="button" className="btn btn-sm" onClick={() => setOpened(v)}>
                        <Icon name="undo-2" /> Go back
                      </button>
                    )}
                  </>
                ),
              }))}
            />
            {data.has_more && (
              <div className="pd-foot">
                <button type="button" className="btn btn-sm" onClick={() => next(data.versions)}>
                  Show older versions
                </button>
              </div>
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}
