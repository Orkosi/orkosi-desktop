/** The shared editor uses the product's hosted repository. Every edit carries the exact blob revision read on this device. */
import { useRef, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Out, Page, Panel, useAct, useLoad } from '../../kit.jsx';
import { webPathOf } from '../../nav.js';
import { CodePane } from './_parts.jsx';

export default function Editor() {
  const { product, go } = useOrkosi();
  if (!product.appId)
    return (
      <Page>
        <Empty title="No repository yet" icon="folder">
          Open this page after the product is set up.
        </Empty>
      </Page>
    );
  return (
    <Page hint="This editor works on your product’s shared repository. Each saved change creates a commit.">
      <Repository key={product.appId} base={'/customer-apps/' + seg(product.appId) + '/editor'} go={go} />
    </Page>
  );
}

function Repository({ base, go }) {
  const { origin, page, product, params } = useOrkosi();
  const [chosen, setBranch] = useState(params.branch || '');
  const [name, setName] = useState('');
  const { run, busy } = useAct();
  const branches = useLoad(() => api.get(base + '/branches').then(itemOf), [base]);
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
      {({ branches: rows, dev, prod }) => {
        const branch = chosen || dev;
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
                <button className="btn btn-sm" onClick={() => go('code', { tab: 'commits', branch })}>
                  History
                </button>
                <button className="btn btn-sm" onClick={() => go('preview')}>
                  Preview
                </button>
              </div>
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
            </Panel>
            <Tree key={branch} base={base} branch={branch} readOnly={branch === prod} />
          </>
        );
      }}
    </Load>
  );
}

function Tree({ base, branch, readOnly }) {
  const [filter, set] = useState('');
  const [path, open] = useState(null);
  const tree = useLoad(() => api.get(base + '/tree', { branch }).then(itemOf), [base, branch]);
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
                    <button key={f.path} className="pd-tree-row" onClick={() => open(f.path)}>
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
      {path && <File base={base} path={path} branch={branch} readOnly={readOnly} close={() => open(null)} refresh={() => tree.reload()} />}
    </Panel>
  );
}

function File({ base, path, branch, readOnly, close, refresh }) {
  const state = useLoad(() => api.get(base + '/file', { path, branch }).then(itemOf), [base, branch, path]);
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
      if (!out?.file?.sha) throw new Error('The saved revision is unknown. Check the file on the web before trying again.');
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
      busy={saving}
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
