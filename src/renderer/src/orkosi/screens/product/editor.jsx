/**
 * Product › Editor: two tabs. "Page" is the product's own site in the app's browser pane, where a text is clicked
 * and changed in place and the assistant is asked for the rest (_visual.jsx). "Files" is the shared repository: a
 * file opened and committed, every edit carrying the exact blob revision read on this device.
 */
import { useRef, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Out, Page, Panel, Tabs, useAct, useLoad, useTab } from '../../kit.jsx';
import { webPathOf } from '../../nav.js';
import { CodePane } from './_parts.jsx';
import { BranchChoice } from './_branch-choice.jsx';
import { VisualEditor } from './_visual.jsx';
import { editChoice, locallyChosen, rememberChoice, validWorkingName } from './editor-choice.js';

const TABS = [
  { id: 'page', label: 'Page' },
  { id: 'files', label: 'Files' },
];

export default function Editor() {
  const { product, go } = useOrkosi();
  const [tab, setTab] = useTab(TABS, 'page');
  if (!product.appId)
    return (
      <Page>
        <Empty title="No repository yet" icon="folder">
          Open this page after the product is set up.
        </Empty>
      </Page>
    );
  return (
    <Page
      hint={
        tab === 'page'
          ? 'Your site as it is on Development. Click a text to change it in place, or ask the assistant for the rest.'
          : 'The files of your product’s shared repository. Each saved change creates a commit.'
      }
      actions={<Tabs label="Edit" items={TABS} value={tab} onChange={setTab} />}
    >
      {tab === 'page' ? (
        <VisualEditor key={product.appId} app={{ id: product.appId }} />
      ) : (
        <Repository key={product.appId} base={'/customer-apps/' + seg(product.appId) + '/editor'} go={go} />
      )}
    </Page>
  );
}

function Repository({ base, go }) {
  const { origin, page, product, params, me, role } = useOrkosi();
  const memory = 'orkosi.editor.branch.' + JSON.stringify([origin, me?.active_tenant_id || me?.tenant_id, me?.id, product.appId]);
  const canEdit = ['owner', 'admin', 'member'].includes(role);
  const [path, open] = useState(null);
  const [direct, setDirect] = useState(false);
  const [chosen, setBranch] = useState(params.branch || '');
  const [name, setName] = useState('');
  const { run, busy } = useAct();
  const branches = useLoad(async () => {
    const [list, preference] = await Promise.all([api.get(base + '/branches').then(itemOf), api.get(base + '/settings').then(itemOf)]);
    if (!list.dev || !list.prod || !preference.settings) throw new Error('Refresh to check the branch settings.');
    return { ...list, settings: preference.settings };
  }, [base]);
  async function savePreference(body) {
    const { settings } = itemOf(await api.patch(base + '/settings', body));
    if (!settings) throw new Error('The saved preference could not be confirmed.');
    branches.setData((current) => ({ ...current, settings }));
  }
  async function choose(target, remember) {
    const { dev, prod, branches: rows } = branches.data;
    if (!canEdit || busy || (target === null ? dev === prod : !validWorkingName(target, dev, prod))) return;
    await run(async () => {
      if (target === null) {
        if (remember) await savePreference({ branch_mode: 'direct' });
        setDirect(true);
        return;
      }
      if (!rows.some((b) => b.name === target)) {
        try {
          const created = itemOf(await api.post(base + '/branches', { name: target, from: dev }));
          if (created?.branch?.name !== target) throw new Error('Could not confirm the new working branch.');
        } catch (error) {
          if (error.code !== 'BRANCH_EXISTS') throw error;
          const list = itemOf(await api.get(base + '/branches'));
          if (!list.branches.some((b) => b.name === target)) throw error;
        }
        branches.setData((current) => ({ ...current, branches: [...current.branches, { name: target }] }));
      }
      if (remember) {
        await savePreference({ branch_mode: 'branch', working_branch: target });
        rememberChoice(memory, target);
      }
      setBranch(target);
    });
  }
  async function create(from) {
    const created = await run(() => api.post(base + '/branches', { from, name: name.trim() }).then(itemOf), 'Branch created.');
    if (created) {
      await branches.reload();
      setBranch(created.branch.name);
      setName('');
    }
  }
  return (
    <Load state={branches}>
      {({ branches: rows, dev, prod, settings }) => {
        const branch = chosen || dev;
        const names = rows.map((b) => b.name);
        const plan = editChoice(dev, prod, settings, locallyChosen(memory), names);
        const prompt = canEdit && branch === dev && !plan.direct && !direct;
        const openFile = (next) => {
          if (next && prompt && plan.reuse) setBranch(plan.reuse);
          open(next);
        };
        return (
          <>
            <Panel
              title="Working branch"
              actions={<Out href={origin + webPathOf(page, product) + '?branch=' + seg(branch)}>Open this branch on web</Out>}
            >
              <div className="row">
                <select
                  aria-label="Working branch"
                  className="input select"
                  disabled={busy}
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                >
                  {[...new Set([branch, ...rows.map((row) => row.name)])].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
                {branch === prod && <Badge>Read only</Badge>}
                {canEdit && (settings.branch_mode !== 'ask' || direct) && (
                  <button
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await savePreference({ branch_mode: 'ask' });
                        rememberChoice(memory, '');
                        setDirect(false);
                      }, 'You will be asked on the first edit.')
                    }
                  >
                    Ask on first edit
                  </button>
                )}
                <button className="btn btn-sm" onClick={() => go('code', { tab: 'commits', branch })}>
                  History
                </button>
                <button className="btn btn-sm" onClick={() => go('preview')}>
                  Preview
                </button>
              </div>
              {canEdit && (
                <div className="row">
                  <input
                    aria-label="New branch name"
                    className="input"
                    placeholder="New branch name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <button className="btn" disabled={busy || !name.trim()} onClick={() => create(branch)}>
                    Create branch
                  </button>
                </div>
              )}
            </Panel>
            <Tree
              key={branch}
              base={base}
              branch={branch}
              readOnly={!canEdit || branch === prod || prompt}
              path={path}
              open={openFile}
              preparing={busy}
              choice={prompt && <BranchChoice dev={dev} prod={prod} offer={plan.offered} names={names} busy={busy} choose={choose} />}
            />
          </>
        );
      }}
    </Load>
  );
}

function Tree({ base, branch, readOnly, path, open, choice, preparing }) {
  const [filter, set] = useState('');
  const tree = useLoad(async () => {
    const list = itemOf(await api.get(base + '/tree', { branch }));
    if (list.branch !== branch) throw new Error('The branch changed. Open it again.');
    return list;
  }, [base, branch]);
  return (
    <Panel
      title="Files"
      actions={
        <button className="btn btn-sm" onClick={() => tree.reload()}>
          Refresh
        </button>
      }
    >
      <div className="ok-stack">
        <input
          className="input"
          placeholder="Find a file by name"
          aria-label="Find a file by name"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
        <Load state={tree}>
          {({ entries, truncated }) => {
            const files = entries.filter((f) => f.type === 'file' && f.path.toLowerCase().includes(filter.trim().toLowerCase()));
            return (
              <>
                {(truncated || files.length > 200) && (
                  <p className="muted">
                    Showing the first {Math.min(files.length, 200)} matching files. Narrow your search or use the full web editor.
                  </p>
                )}
                {files.length === 0 && <p>No matching files.</p>}
                <div>
                  {files.slice(0, 200).map((f) => (
                    <button key={f.path} className="pd-tree-row" disabled={preparing} onClick={() => open(f.path)}>
                      <Icon name="file" />
                      <span>{f.path}</span>
                    </button>
                  ))}
                </div>
              </>
            );
          }}
        </Load>
      </div>
      {path && (
        <File
          choice={choice}
          preparing={preparing}
          base={base}
          path={path}
          branch={branch}
          readOnly={readOnly}
          close={() => open(null)}
          refresh={() => tree.reload()}
        />
      )}
    </Panel>
  );
}

function File({ base, path, branch, readOnly, close, refresh, choice, preparing }) {
  const state = useLoad(async () => {
    const file = itemOf(await api.get(base + '/file', { path, branch }));
    if (file.path !== path) throw new Error('The file changed. Open it again.');
    return file;
  }, [base, branch, path]);
  const handle = useRef(null);
  const [dirty, setDirty] = useState(false);
  const saved = useRef(null);
  const [message, set] = useState('');
  const [saving, setSaving] = useState(false);
  const { toast, wall } = useOrkosi();
  const [error, setError] = useState('');
  function leave() {
    if (!saving && (!dirty || window.confirm('Discard your changes to ' + path + '?'))) close();
  }
  async function save() {
    if (saving || !dirty || !state.data?.sha || readOnly) return;
    const content = handle.current.text();
    setSaving(true);
    setError('');
    try {
      const out = itemOf(
        await api.put(base + '/file', { path, branch, sha: state.data.sha, content, message: message.trim() || 'Update ' + path }),
      );
      if (!out?.file?.sha || out.file.path !== path || out.commit?.branch !== branch)
        throw new Error('The saved revision is unknown. Check the file on the web before trying again.');
      toast('Committed to ' + branch + '.', 'ok');
      refresh();
      // Preserve typing that happened while the server was saving.
      if (handle.current?.text() === content) close();
      else {
        saved.current = content;
        state.setData((f) => ({ ...f, sha: out.file.sha }));
        setDirty(true);
      }
    } catch (err) {
      if (!wall?.(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      title={path}
      hint={branch}
      size="full"
      busy={saving || preparing}
      onClose={leave}
      actions={
        !readOnly && (
          <button className="btn btn-primary" disabled={saving || !dirty} onClick={save}>
            Commit change
          </button>
        )
      }
    >
      <Load state={state}>
        {(file) =>
          file.binary || typeof file.content !== 'string' ? (
            <p>This file is binary or too large to edit.</p>
          ) : (
            <>
              {choice}
              <CodePane
                handle={handle}
                path={path}
                text={file.content}
                readOnly={readOnly || !file.sha}
                onChange={(changed) => setDirty(saved.current === null ? changed : handle.current.text() !== saved.current)}
              />
              {!readOnly && (
                <Field label="Commit message">
                  <input className="input" placeholder={'Update ' + path} value={message} onChange={(e) => set(e.target.value)} />
                </Field>
              )}
              {error && <p role="alert">{error}</p>}
            </>
          )
        }
      </Load>
    </Modal>
  );
}
