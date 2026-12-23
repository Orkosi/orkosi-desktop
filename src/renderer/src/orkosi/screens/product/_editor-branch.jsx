/**
 * _editor-branch.jsx — the branch the person works on (choose, start, propose, remove, and where edits go by
 * themselves) and the live preview of it, which runs at Orkosi and opens in the browser.
 *
 *   GET    /api/customer-apps/:app/editor/branches
 *   POST   /api/customer-apps/:app/editor/branches                       { name, from }
 *   DELETE /api/customer-apps/:app/editor/branches/:name
 *   GET|POST /api/customer-apps/:app/editor/branches/:name/pull-request  propose the branch to Development
 *   PATCH  /api/customer-apps/:app/editor/settings                       { branch_mode, working_branch }
 *   GET|POST|DELETE /api/customer-apps/:app/editor/preview               { branch }
 *   POST   /api/customer-apps/:app/editor/preview/restart
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Icon, Modal, Out, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { appPath, openOut } from './_parts.jsx';

const KIND = { development: 'Development', production: 'Production' };
const MODES = [
  ['branch', 'On a branch of your own, proposed when you are ready'],
  ['ask', 'Ask each time'],
  ['direct', 'Straight to Development'],
];

function NewBranch({ app, from, onClose, onMade }) {
  const [name, setName] = useState('');
  const { run, busy } = useAct();
  const clean = name.trim().replace(/\s+/g, '-');
  const make = async () => {
    const out = await run(() => api.post(`${appPath(app)}/editor/branches`, { name: clean, from }).then(itemOf), 'The branch is ready.');
    if (out) onMade(out.branch?.name || out.name || clean);
  };
  return (
    <Modal
      title="New branch"
      hint={`A copy of ${from} to work on. Nothing changes on the product until you propose it.`}
      onClose={onClose}
      onSubmit={make}
      yes="Create branch"
      busy={busy}
      disabled={!clean}
    >
      <Field label="Name" hint="Letters, digits, dashes and slashes.">
        <input className="input" value={name} placeholder="edit/new-opening-hours" onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function EditSettings({ app, settings, onClose, onSaved }) {
  const [mode, setMode] = useState(settings?.branch_mode || 'ask');
  const { run, busy } = useAct();
  return (
    <Modal
      title="Where your edits go"
      onClose={onClose}
      busy={busy}
      onSubmit={async () =>
        (await run(() => api.patch(`${appPath(app)}/editor/settings`, { branch_mode: mode }), 'Saved.')) && onSaved(mode)
      }
    >
      {MODES.map(([id, words]) => (
        <label key={id} className="row">
          <input type="radio" name="branch-mode" checked={mode === id} onChange={() => setMode(id)} /> {words}
        </label>
      ))}
    </Modal>
  );
}

/** The pull request that proposes the branch to Development: made, checked, applied. */
function Proposal({ app, branch, turn }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const path = `${appPath(app)}/editor/branches/${seg(branch)}/pull-request`;
  const pull = useLoad(() => api.get(path).then(itemOf), [app.id, branch, turn], { every: 30000 });
  const pr = pull.data?.pull_request;
  const propose = async () => {
    const yes = await confirm({
      title: 'Propose this branch?',
      body: 'Its changes are checked and wait for a yes before they reach Development.',
      yes: 'Propose',
    });
    if (yes && (await run(() => api.post(path), 'Proposed. The checks start by themselves.'))) pull.reload();
  };
  if (!pull.data) return null;
  if (pr?.state === 'open')
    return (
      <span className="row">
        {asking}
        <Badge tone={pr.next?.state === 'ready' ? 'ok' : pr.next?.state === 'failed' ? 'bad' : 'info'}>Proposed</Badge>
        <button type="button" className="ok-out" title={pr.next?.reason} onClick={() => go('code')}>
          #{pr.number}
        </button>
      </span>
    );
  return (
    <>
      {asking}
      <button type="button" className="btn btn-sm" disabled={busy} onClick={propose}>
        <Icon name="git-pull-request" /> Propose changes
      </button>
    </>
  );
}

export function BranchBar({ app, space, turn, onBranch }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(null);
  const [mode, setMode] = useState(space.settings);
  const list = useLoad(() => api.get(`${appPath(app)}/editor/branches`).then(itemOf), [app.id, turn]);
  const branches = list.data?.branches || [];
  const here = branches.find((b) => b.name === space.branch);
  const own = here && !here.protected && !here.platform;
  const remove = async () => {
    const yes = await confirm({
      title: `Delete the branch ${space.branch}?`,
      body: 'Changes that are only on it are lost, and a proposal made from it is withdrawn.',
      yes: 'Delete branch',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${appPath(app)}/editor/branches/${seg(space.branch)}`), 'The branch is deleted.')))
      onBranch(list.data?.dev || 'dev');
  };
  return (
    <div className="pd-bar">
      {asking}
      {open === 'new' && (
        <NewBranch
          app={app}
          from={space.branch}
          onClose={() => setOpen(null)}
          onMade={(name) => {
            setOpen(null);
            list.reload();
            onBranch(name);
          }}
        />
      )}
      {open === 'settings' && (
        <EditSettings
          app={app}
          settings={mode}
          onClose={() => setOpen(null)}
          onSaved={(next) => {
            setMode({ ...mode, branch_mode: next });
            setOpen(null);
          }}
        />
      )}
      <Icon name="git-branch" />
      <select className="input" aria-label="Branch" value={space.branch} onChange={(e) => onBranch(e.target.value)}>
        {!here && <option value={space.branch}>{space.branch}</option>}
        {branches.map((b) => (
          <option key={b.name} value={b.name}>
            {KIND[b.kind] ? `${b.name} (${KIND[b.kind]})` : b.name}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-sm" onClick={() => setOpen('new')}>
        <Icon name="git-branch-plus" /> New branch
      </button>
      {own && <Proposal app={app} branch={space.branch} turn={turn} />}
      {own && (
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={remove}>
          Delete branch
        </button>
      )}
      <span className="pd-push row">
        {space.repo?.url && <Out href={space.repo.url}>Repository</Out>}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen('settings')}>
          <Icon name="settings" /> Where edits go
        </button>
      </span>
    </div>
  );
}

/** The live preview: a copy of the branch that runs at Orkosi while someone looks at it. */
export function LivePreview({ app, branch, data }) {
  const base = `${appPath(app)}/editor/preview`;
  const { run, busy } = useAct();
  const [starting, setStarting] = useState(false);
  const state = useLoad(() => api.get(base).then(itemOf), [app.id], { every: starting ? 3000 : 20000 });
  const p = state.data?.preview;
  const ws = p?.workspace;
  if (!p || data.project?.preview_supported === false) return null;
  if (!p.enabled) return p.unavailable_reason ? <p className="pd-note">{p.unavailable_reason}</p> : null;
  const act = async (how) => {
    const out = await run(() => how().then(itemOf));
    if (!out) return;
    if (out.preview) state.setData(out);
    else state.reload();
    setStarting(true);
  };
  const start = () => act(() => api.post(base, { branch }));
  return (
    <div className="pd-note pd-bar" data-preview={ws?.status || 'off'}>
      <Icon name={ws?.status === 'starting' ? 'loader-circle' : 'monitor-play'} className={ws?.status === 'starting' ? 'spin' : ''} />
      {!ws || ws.status === 'stopped' ? (
        <>
          <span>See this branch running before anyone else does.</span>
          <span className="pd-push" />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={start}>
            Start the live preview
          </button>
        </>
      ) : (
        <>
          <span>
            {ws.status === 'ready'
              ? `The live preview shows ${ws.branch}.`
              : ws.status === 'error'
                ? ws.error || 'The live preview could not start.'
                : 'The live preview is starting. It takes a minute or two.'}
            {ws.status === 'ready' && ws.last_change_at && <span className="muted"> Last change {fmt.ago(ws.last_change_at)}.</span>}
          </span>
          <span className="pd-push" />
          {ws.status === 'ready' && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => openOut(ws.url)}>
              Open it in the browser <Icon name="external-link" size={12} />
            </button>
          )}
          {ws.status !== 'starting' && ws.branch !== branch && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={start}>
              Show {branch}
            </button>
          )}
          {ws.status !== 'starting' && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(() => api.post(`${base}/restart`, { branch }))}>
              Restart
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => act(() => api.del(base))}>
            Stop
          </button>
        </>
      )}
    </div>
  );
}
