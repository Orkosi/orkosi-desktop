/**
 * _editor-files.jsx — the files of the branch: open one, change it, save it (each save is a commit), add, rename,
 * delete, bring files from the computer, and find or replace words across all of them.
 *
 *   GET  /api/customer-apps/:app/editor/tree?branch=…
 *   GET  /api/customer-apps/:app/editor/file?path=…&branch=…
 *   PUT  /api/customer-apps/:app/editor/file          { path, content, sha, branch }: refused when it changed since
 *   POST /api/customer-apps/:app/editor/commit        { files: [{ path, action, content, before_sha }], message, branch }
 *   POST /api/customer-apps/:app/editor/move          { from, to, branch }
 *   POST /api/customer-apps/:app/editor/upload        { dir, files: [{ name, data_base64 }], branch }
 *   and finding: _editor-find.jsx
 */
import { useMemo, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Load, Modal, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { CodePane, appPath } from './_parts.jsx';
import { Find } from './_editor-find.jsx';

/** What fits in one upload: the server takes a body of 17 MB, and base64 is a third longer than the file. */
const MOST_BYTES = 11 * 1024 * 1024;

/** The rows the tree shows: every folder that is open, folders first. */
function rowsOf(entries, open) {
  const kids = new Map();
  const add = (parent, row) => (kids.has(parent) ? kids.get(parent).push(row) : kids.set(parent, [row]));
  const seen = new Set();
  for (const e of entries) {
    if (e.type === 'tree' || e.type === 'dir') continue;
    const parts = e.path.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const dir = parts.slice(0, i).join('/');
      if (seen.has(dir)) continue;
      seen.add(dir);
      add(parts.slice(0, i - 1).join('/'), { path: dir, name: parts[i - 1], dir: true, deep: i - 1 });
    }
    add(parts.slice(0, -1).join('/'), { ...e, name: parts.at(-1), dir: false, deep: parts.length - 1 });
  }
  const out = [];
  const walk = (dir) => {
    const list = (kids.get(dir) || []).sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
    for (const row of list) {
      out.push(row);
      if (row.dir && open.has(row.path)) walk(row.path);
    }
  };
  walk('');
  return out;
}

const base64Of = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error(`${file.name} could not be read.`));
    reader.readAsDataURL(file);
  });

function NameModal({ title, hint, label, start = '', yes, busy, onClose, onDone }) {
  const [name, setName] = useState(start);
  const clean = name.trim().replace(/^\/+/, '');
  return (
    <Modal
      title={title}
      hint={hint}
      onClose={onClose}
      onSubmit={() => onDone(clean)}
      yes={yes}
      busy={busy}
      disabled={!clean || clean === start}
    >
      <Field label={label} hint="With its folder: client/src/pages/Menu.jsx">
        <input className="input mono" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function OpenFile({ app, branch, path, line, writable, dirty, onDirty, onRename, onDelete }) {
  const { run, busy } = useAct();
  const editor = useRef(null);
  const file = useLoad(() => api.get(`${appPath(app)}/editor/file`, { path, branch }).then(itemOf), [app.id, branch, path]);
  const sha = useRef(null);
  const [said, setSaid] = useState('');
  if (file.data && sha.current === null) sha.current = file.data.sha;
  const save = async () => {
    if (!writable || !editor.current) return;
    const out = await run(
      () => api.put(`${appPath(app)}/editor/file`, { path, content: editor.current.text(), sha: sha.current, branch }).then(itemOf),
      'Saved.',
    );
    if (!out) return;
    sha.current = out.file?.sha || sha.current;
    editor.current?.markSaved();
    setSaid(`Saved to ${out.commit?.branch || branch} as version ${String(out.commit?.sha || '').slice(0, 7)}.`);
  };
  return (
    <Load state={file}>
      {(f) => (
        <>
          <div className="pd-file-head">
            <span className="mono">{path}</span>
            {dirty && <span className="muted">Not saved</span>}
            {writable && (
              <>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => onRename(path)}>
                  Rename
                </button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => onDelete(path, sha.current)}>
                  Delete
                </button>
                <button type="button" className="btn btn-sm btn-primary" disabled={busy || !dirty} onClick={save}>
                  {busy ? 'Saving…' : 'Save'}
                </button>
              </>
            )}
          </div>
          {f.binary || typeof f.content !== 'string' ? (
            <Empty icon="file" title="This file is not text">
              It can be replaced by adding a file with the same name.
            </Empty>
          ) : (
            <CodePane path={path} text={f.content} line={line} readOnly={!writable} handle={editor} onChange={onDirty} onSave={save} />
          )}
          <p className="pd-file-foot">{said || `${fmt.bytes(f.size)}. Every save is a version you can go back to.`}</p>
        </>
      )}
    </Load>
  );
}

export function EditorFiles({ app, branch, writable, dirty, onDirty, leave }) {
  const base = `${appPath(app)}/editor`;
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(() => new Set());
  const [at, setAt] = useState({ path: '', line: undefined });
  const [folder, setFolder] = useState('');
  const [asked, setAsked] = useState(null);
  const [words, setWords] = useState('');
  const picker = useRef(null);
  const tree = useLoad(() => api.get(`${base}/tree`, { branch }).then(itemOf), [app.id, branch]);
  const entries = useMemo(() => tree.data?.entries || [], [tree.data]);
  const wanted = words.trim().toLowerCase();
  const rows = useMemo(
    () =>
      wanted
        ? entries
            .filter((e) => e.type !== 'tree' && e.type !== 'dir' && e.path.toLowerCase().includes(wanted))
            .slice(0, 200)
            .map((e) => ({ ...e, name: e.path, deep: 0 }))
        : rowsOf(entries, open),
    [entries, open, wanted],
  );

  const show = (path, line) => leave(() => setAt({ path, line }));
  const toggle = (path) => {
    setFolder(path);
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  };
  const create = async (path) => {
    if (entries.some((e) => e.path === path)) return toast('A file with that name is there already.');
    const out = await run(
      () => api.post(`${base}/commit`, { files: [{ path, action: 'create', content: '' }], message: `Add ${path}`, branch }),
      'The file is added.',
    );
    if (!out) return undefined;
    setAsked(null);
    await tree.reload(true);
    return show(path);
  };
  const rename = async (to) => {
    const from = asked.path;
    if (!(await run(() => api.post(`${base}/move`, { from, to, branch }), 'Renamed.'))) return;
    setAsked(null);
    await tree.reload(true);
    if (at.path === from) setAt({ path: to, line: undefined });
  };
  const remove = async (path, sha) => {
    const yes = await confirm({
      title: `Delete ${path.split('/').at(-1)}?`,
      body: 'It leaves this branch. The versions before still have it.',
      yes: 'Delete file',
      danger: true,
    });
    if (!yes) return;
    const files = [{ path, action: 'delete', before_sha: sha }];
    if (!(await run(() => api.post(`${base}/commit`, { files, message: `Delete ${path}`, branch }), 'The file is deleted.'))) return;
    onDirty(false);
    setAt({ path: '', line: undefined });
    tree.reload(true);
  };
  const upload = async (chosen) => {
    const list = [...chosen];
    if (!list.length) return;
    if (list.reduce((n, f) => n + f.size, 0) > MOST_BYTES) {
      toast('These files are too large to add at once. Add up to 11 MB at a time.');
      return;
    }
    const prefix = folder ? `${folder}/` : '';
    const there = list.filter((f) => entries.some((e) => e.path === `${prefix}${f.name}`));
    const replace =
      there.length > 0 &&
      (await confirm({
        title: there.length === 1 ? `Replace ${there[0].name}?` : `Replace ${there.length} files?`,
        body: `${folder || 'The top folder'} has files with the same name. The ones you chose take their place.`,
        yes: 'Replace',
        danger: true,
      }));
    if (there.length && !replace) return;
    const out = await run(
      async () => {
        const files = await Promise.all(list.map(async (f) => ({ name: f.name, data_base64: await base64Of(f) })));
        return api.post(`${base}/upload`, { dir: folder, files, branch, ...(replace ? { overwrite: true } : {}) });
      },
      list.length === 1 ? 'The file is added.' : `${list.length} files are added.`,
    );
    if (out) tree.reload(true);
  };

  return (
    <>
      {asking}
      {asked?.what === 'new' && (
        <NameModal
          title="New file"
          label="Name of the file"
          start={folder ? `${folder}/` : ''}
          yes="Add file"
          busy={busy}
          onClose={() => setAsked(null)}
          onDone={create}
        />
      )}
      {asked?.what === 'rename' && (
        <NameModal
          title="Rename or move"
          label="New name"
          start={asked.path}
          yes="Rename"
          busy={busy}
          onClose={() => setAsked(null)}
          onDone={rename}
        />
      )}
      {asked?.what === 'find' && (
        <Find
          app={app}
          branch={branch}
          writable={writable}
          onClose={() => setAsked(null)}
          onOpen={(path, line) => {
            setAsked(null);
            show(path, line);
          }}
          onReplaced={(paths) => {
            tree.reload(true);
            // (the open file is read again when it was one of them)
            if (paths.includes(at.path)) setAt({ path: '', line: undefined });
          }}
        />
      )}
      <div className="pd-bar">
        {writable && (
          <>
            <button type="button" className="btn btn-sm" onClick={() => setAsked({ what: 'new' })}>
              <Icon name="file-plus" /> New file
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => picker.current.click()}>
              <Icon name="upload" /> Add files{folder ? ` to ${folder.split('/').at(-1)}` : ''}
            </button>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              aria-label="Files to add"
              onChange={(e) => {
                upload(e.target.files);
                e.target.value = '';
              }}
            />
          </>
        )}
        <button type="button" className="btn btn-sm" onClick={() => setAsked({ what: 'find' })}>
          <Icon name="search" /> Find in files
        </button>
      </div>
      <div className="pd-files">
        <div className="pd-side">
          <div className="pd-side-head">
            <input
              className="input"
              type="search"
              placeholder="Name of a file"
              aria-label="Name of a file"
              value={words}
              onChange={(e) => setWords(e.target.value)}
            />
          </div>
          <div className="pd-tree" role="tree" aria-label="Files">
            <Load state={tree}>
              {() =>
                rows.length ? (
                  rows.map((row) => (
                    <button
                      key={row.path}
                      type="button"
                      role="treeitem"
                      aria-selected={at.path === row.path}
                      aria-expanded={row.dir ? open.has(row.path) : undefined}
                      className={`pd-tree-row ${at.path === row.path ? 'is-current' : ''}`}
                      style={{ paddingLeft: 6 + row.deep * 13 }}
                      title={row.path}
                      onClick={() => (row.dir ? toggle(row.path) : show(row.path))}
                    >
                      <Icon name={row.dir ? (open.has(row.path) ? 'folder-open' : 'folder') : 'file'} size={13} />
                      <span>{row.name}</span>
                    </button>
                  ))
                ) : (
                  <p className="muted">No file has that name.</p>
                )
              }
            </Load>
          </div>
        </div>
        <div className="pd-main">
          {at.path ? (
            <OpenFile
              key={at.path}
              app={app}
              branch={branch}
              path={at.path}
              line={at.line}
              writable={writable}
              dirty={dirty}
              onDirty={onDirty}
              onRename={(path) => leave(() => setAsked({ what: 'rename', path }))}
              onDelete={remove}
            />
          ) : (
            <Empty icon="file-code" title="Choose a file to change it">
              Prefer words to code? The assistant writes the change and shows it to you first.
            </Empty>
          )}
        </div>
      </div>
    </>
  );
}
