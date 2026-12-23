/**
 * _database-backups.jsx — the copies of the data kept every night, taking one now, and putting one back.
 *
 *   GET  /api/customer-apps/:appId/hosting/backups?env=
 *   POST /api/customer-apps/:appId/hosting/backups           { env }
 *   POST /api/customer-apps/:appId/hosting/backups/restore   { env, backup_id, confirm_name }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Field, Load, Modal, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, Note, useAgain } from './_parts.jsx';
import { envWord } from './_words.js';

const SOURCE = { automatic: 'Every night', manual: 'Taken by a person', before_restore: 'Taken before a restore' };
const STATE = { completed: ['Ready', 'ok'], running: ['Being taken', 'info'], failed: ['Failed', 'bad'] };
const STEP = {
  safety_backup: 'A backup of the data as it is now is taken first.',
  restoring: 'The data is being put back.',
  restarting: 'Your product is restarting.',
};

export function Backups({ app, env }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [putting, setPutting] = useState(null); // the backup being put back
  const [typed, setTyped] = useState('');
  const [all, setAll] = useState(false);
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/backups`, { env })), [app.id, env]);
  const restoring = (state.data?.restores || []).find((r) => r.status === 'running');
  useAgain(state.reload, 10_000, Boolean(restoring) || (state.data?.backups || []).some((b) => b.status === 'running'));
  const take = async () => {
    if (
      !(await confirm({
        title: 'Take a backup now?',
        body: `The data of ${envWord(env)} is copied as it is at this moment. Your product keeps running.`,
        yes: 'Take the backup',
      }))
    )
      return;
    if (await run(() => api.post(`${app.hub}/hosting/backups`, { env }), 'The backup is being taken.')) state.reload(true);
  };
  const restore = async () => {
    if (
      await run(
        () => api.post(`${app.hub}/hosting/backups/restore`, { env, backup_id: putting.id, confirm_name: typed.trim() }),
        'The restore has started.',
      )
    ) {
      setPutting(null);
      setTyped('');
      state.reload(true);
    }
  };
  return (
    <>
      {asking}
      <Load state={state}>
        {(data) => {
          const last = data.restores?.[0];
          const rows = all ? data.backups : data.backups.slice(0, 10);
          return (
            <>
              {data.storage_unavailable && <Note tone="warn">The list of backups could not be read just now. Try again in a moment.</Note>}
              {restoring && (
                <Note>
                  The backup of {fmt.time(restoring.backup_taken_at)} is being put back. {STEP[restoring.step] || ''}
                </Note>
              )}
              {!restoring && last?.status === 'failed' && (
                <Note tone="bad">
                  The restore of {fmt.time(last.started_at)} did not finish. {last.message}
                </Note>
              )}
              <Panel
                title="Backups"
                hint={
                  data.covers === 'workspace_database'
                    ? `Every night we back up your workspace's database, this product included. Backups are kept for ${data.retention_days} days.`
                    : `Every night we back up this database. Backups are kept for ${data.retention_days} days.`
                }
                flush
                actions={
                  data.can_manage && (
                    <>
                      <span className="muted">
                        {data.manual.remaining} of {data.manual.limit} left today
                      </span>
                      <Btn icon="archive" busy={busy || data.manual.remaining < 1 || data.manual.paused} onClick={take}>
                        Take a backup now
                      </Btn>
                    </>
                  )
                }
              >
                <Table
                  label="Backups"
                  rows={rows}
                  empty="No backup yet. The first is taken tonight."
                  cols={[
                    { key: 'taken_at', label: 'Taken', render: (b) => fmt.time(b.taken_at) },
                    { key: 'source', label: 'How', render: (b) => SOURCE[b.source] || fmt.words(b.source) },
                    {
                      key: 'status',
                      label: 'State',
                      render: (b) => (
                        <span className="ho-cell">
                          <span>
                            <Badge tone={STATE[b.status]?.[1]}>{STATE[b.status]?.[0] || fmt.words(b.status)}</Badge>
                          </span>
                          {b.message && <span className="muted">{b.message}</span>}
                        </span>
                      ),
                    },
                    { key: 'size', label: 'Size', align: 'right', render: (b) => (b.size_bytes ? fmt.bytes(b.size_bytes) : '') },
                    {
                      key: 'acts',
                      label: '',
                      align: 'right',
                      render: (b) =>
                        data.can_manage &&
                        data.restore?.enabled &&
                        b.status === 'completed' && (
                          <Btn icon="undo-2" busy={busy || Boolean(restoring)} onClick={() => setPutting(b)}>
                            Restore
                          </Btn>
                        ),
                    },
                  ]}
                />
                {data.backups.length > 10 && (
                  <div className="ho-pager">
                    <Btn onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${data.backups.length}`}</Btn>
                  </div>
                )}
              </Panel>
              {putting && (
                <Modal
                  title="Restore this backup?"
                  hint={`This replaces the ${envWord(env)} data of ${data.restore.confirm_name} with the backup taken on ${fmt.time(putting.taken_at)}. Everything added or changed since then is lost.`}
                  onClose={() => {
                    setPutting(null);
                    setTyped('');
                  }}
                  onSubmit={restore}
                  yes="Restore the backup"
                  danger
                  busy={busy}
                  disabled={typed.trim() !== String(data.restore.confirm_name).trim()}
                >
                  <ul className="ho-list">
                    <li>We take a backup of the current data first. If that backup fails, nothing is restored.</li>
                    <li>Your product can be unavailable for a few minutes, and it restarts when the restore is done.</li>
                  </ul>
                  <Field label="Type the product name to confirm">
                    <input
                      className="input"
                      autoComplete="off"
                      value={typed}
                      placeholder={data.restore.confirm_name}
                      onChange={(e) => setTyped(e.target.value)}
                    />
                  </Field>
                </Modal>
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}
