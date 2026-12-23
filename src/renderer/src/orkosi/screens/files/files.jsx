/**
 * Files — every file of the workspace in one place, opened in the folder of the product in front: folders, search on
 * the page, looking at one, opening or keeping it, its link, and renaming or deleting one a person uploaded.
 *
 *   GET    /api/customer-files?prefix=…&limit=100&offset=…     { files, folders, labels, meta }
 *   GET    /api/customer-files/download?key=…                  { url }: an address of storage that works for an hour
 *   PATCH  /api/customer-files                                 { key, name }
 *   DELETE /api/customer-files?key=…
 *
 *   GET    /api/customer-files/upload-url?folder=…&fileName=…  { url, key }: where one file is put (works ten minutes)
 *
 * A file is added and kept through the app itself (api.sendFile, api.save): the route says where in storage, the app
 * puts or reads the file there.
 */
import { useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Copy,
  Empty,
  Facts,
  Field,
  Icon,
  Load,
  Modal,
  Page,
  Panel,
  Picture,
  SearchBox,
  Skeleton,
  Table,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { extLabel, filterFiles, kindCounts, storageDown, viewFor } from './r2-brand-files-model.js';
import { Foot, Grid, KindBar, Shown, StorageDown, StudioNote } from './r2-brand-library.jsx';
import './files.css';

const PAGE = 100;
const ICONS = {
  image: 'file-image',
  video: 'film',
  code: 'file-code',
  document: 'file-text',
  archive: 'archive',
  data: 'file-spreadsheet',
};
const FROM = { imported: 'Imported', chat: 'Chat upload', generated: 'Generated', tasks: 'Task output' };
const KEPT = {
  tasks: 'Made by a task. It stays with the task and cannot be renamed or deleted here.',
  chat: 'Sent in a chat. It stays with the conversation and cannot be renamed or deleted here.',
  imported: 'Imported from your website. It cannot be renamed or deleted here.',
  generated: 'Made in the image or video studio. It cannot be renamed or deleted here.',
};
const mayManage = (f) => f.source === 'outputs' && f.manageable === true;

/** The folder of a product: its slug, with what storage does not take written as a dash. */
const folderOf = (slug) =>
  String(slug || '')
    .toLowerCase()
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** What a folder is called: the server's word for it, or the studio's two folders in plain words. */
function labelOf(labels, path) {
  if (labels?.[path]) return labels[path];
  if (path === 'generated') return 'Generated media';
  const parts = path.split('/');
  const last = parts.at(-1);
  if (parts.length === 3 && parts[0] === 'generated') return { generated: 'Images', generated_video: 'Clips' }[last] || last;
  return last;
}

/** Why a new name cannot be used, or ''. */
function nameProblem(typed, now) {
  const name = typed.trim();
  if (!name) return 'Give the file a name.';
  if (/[\\/]/.test(name)) return 'A file name cannot contain a slash. Folders are not changed here.';
  if (name.startsWith('.')) return 'A file name cannot start with a dot.';
  return name === now ? 'This is the name the file already has.' : '';
}

function Rename({ file, onClose, onDone }) {
  const [name, setName] = useState(file.name);
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const problem = nameProblem(name, file.name);
  const save = async () => {
    const out = await run(() => api.patch('/customer-files', { key: file.key, name: name.trim() }).then(itemOf));
    if (!out) return;
    toast(
      out.old_copy_left
        ? `Renamed to ${out.name}. The file under the old name could not be removed: delete it from its row.`
        : `Renamed to ${out.name}.`,
      'ok',
    );
    onDone();
  };
  return (
    <Modal title="Rename file" onClose={onClose} onSubmit={save} yes="Rename" busy={busy} disabled={Boolean(problem)}>
      <Field label="Name" error={name !== file.name ? problem : ''}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

/** One file: what it is, its picture, and what can be done with it. */
function FileDetail({ file, folder, mayChange, onBack, onChanged }) {
  const { go, origin, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [renaming, setRenaming] = useState(false);
  // (a file of a studio, a chat or an import has its own address; one in storage is given one that works for an hour)
  const link = useLoad(
    () => (file.url ? Promise.resolve({ url: file.url }) : api.get('/customer-files/download', { key: file.key })),
    [file.key],
  );
  const raw = link.data?.url || '';
  const url = raw.startsWith('/') ? `${origin}${raw}` : raw;
  const own = url.startsWith(`${origin}/api/`);
  // kept on this computer: a file of Orkosi's API with the session, one of storage at a fresh address, a public one as it is
  const keep = () =>
    run(async () => {
      const at = new URL(url);
      const out = own
        ? await api.save(at.pathname.slice('/api'.length), Object.fromEntries(at.searchParams), file.name)
        : file.url
          ? await api.saveFrom(url, file.name)
          : await api.save('/customer-files/download', { key: file.key }, file.name, { signed: true });
      if (out?.saved) toast(`${file.name} was saved on this computer.`, 'ok');
      return out;
    });
  const remove = async () => {
    const yes = await confirm({
      title: `Delete ${file.name}?`,
      body: `The file ${file.name} is removed from your files for everyone in this workspace. A page or message that links to it will no longer open it.`,
      yes: 'Delete file',
      danger: true,
    });
    if (yes && (await run(() => api.del('/customer-files', { key: file.key }), `${file.name} was deleted.`))) onChanged();
  };
  return (
    <Page
      title={file.name}
      hint={`In ${folder}`}
      back={{ label: 'Files', onClick: onBack }}
      actions={
        <>
          {mayManage(file) && mayChange && (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => setRenaming(true)}>
                <Icon name="pencil" /> Rename
              </button>
              <button type="button" className="btn" disabled={busy} onClick={remove}>
                <Icon name="trash-2" /> Delete
              </button>
            </>
          )}
          {url && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={keep}>
              <Icon name="download" /> Save on this computer
            </button>
          )}
        </>
      }
    >
      {asking}
      {renaming && <Rename file={file} onClose={() => setRenaming(false)} onDone={onChanged} />}
      <Load state={link}>
        {() => (
          <>
            {file.type === 'image' && (
              <Panel label="Picture">
                <Picture src={url} alt={file.name} className="fl-picture" fit="contain" fallback="This picture could not be shown." />
              </Panel>
            )}
            {file.type === 'video' && url && (
              <Panel label="Clip">
                <Shown file={file} url={url} />
              </Panel>
            )}
            <Panel title="About this file">
              <div className="ok-stack">
                {file.type !== 'image' && file.type !== 'video' && <Shown file={file} url={url} />}
                <Facts
                  items={[
                    ['Kind', `${fmt.words(file.type)}${extLabel(file) ? ` (${extLabel(file)})` : ''}`],
                    ['Size', file.size ? fmt.bytes(file.size) : null],
                    ['Changed', fmt.time(file.lastModified)],
                    ['From', FROM[file.source]],
                    [
                      'Task',
                      file.task_id && (
                        <button type="button" className="ok-out" onClick={() => go('tasks', { task: Number(file.task_id) })}>
                          {file.task_title || `Task #${file.task_id}`}
                        </button>
                      ),
                    ],
                  ]}
                />
                {url && !own && (
                  <div className="row">
                    <Copy text={url} label="Copy link" />
                    {!file.url && <span className="muted">Anyone with this link can open the file for an hour.</span>}
                  </div>
                )}
                {!mayManage(file) && (
                  <p className="muted">{KEPT[file.source] || 'Made by Orkosi. It cannot be renamed or deleted here.'}</p>
                )}
              </div>
            </Panel>
          </>
        )}
      </Load>
    </Page>
  );
}

const MOST = 200 * 1024 * 1024; // what the app sends in one go
const WHY = {
  folder: 'Files cannot be added to this folder: Orkosi keeps it for what tasks and the studio make. Open another folder and add it there.',
  large: 'This file is larger than 200 MB, the most the app sends in one go.',
};

/** Files chosen on this computer (or dropped on the dialog) and sent to the folder in front, one after the other. */
function AddFiles({ folder, name, onClose, onDone }) {
  const { toast } = useOrkosi();
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const next = useRef(0);
  const sentAny = useRef(false);
  const add = (list) =>
    setRows((all) => [
      ...all,
      ...[...list].map((file) => ({
        id: ++next.current,
        file,
        state: file.size > MOST ? 'failed' : 'waiting',
        why: file.size > MOST ? WHY.large : '',
      })),
    ]);
  const mark = (id, patch) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const waiting = rows.filter((r) => r.state === 'waiting' || (r.state === 'failed' && r.why !== WHY.large));
  const send = async () => {
    setBusy(true);
    let left = 0;
    for (const row of waiting) {
      mark(row.id, { state: 'sending', why: '' });
      try {
        await api.sendFile('/customer-files/upload-url', { folder, fileName: row.file.name }, row.file);
        sentAny.current = true;
        mark(row.id, { state: 'sent' });
      } catch (err) {
        left += 1;
        mark(row.id, { state: 'failed', why: err?.code === 'FOLDER_RESERVED' ? WHY.folder : err?.message || 'It could not be sent.' });
      }
    }
    setBusy(false);
    if (left || rows.some((r) => r.why === WHY.large)) return;
    toast(`${waiting.length === 1 ? waiting[0].file.name : `${fmt.num(waiting.length)} files`} added to ${name}.`, 'ok');
    onDone();
  };
  const close = () => (sentAny.current ? onDone() : onClose());
  return (
    <Modal
      title={`Add files to ${name}`}
      onClose={busy ? () => {} : close}
      onSubmit={send}
      yes={rows.some((r) => r.state === 'failed' && r.why !== WHY.large) ? 'Try again' : 'Add'}
      busy={busy}
      disabled={!waiting.length}
    >
      <div
        className={`fl-drop ${over ? 'is-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!busy && e.dataTransfer?.files?.length) add(e.dataTransfer.files);
        }}
      >
        <Icon name="upload" />
        <span>Drop files here, or</span>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
          Choose files
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Files to add"
          onChange={(e) => {
            add(e.target.files || []);
            e.target.value = '';
          }}
        />
      </div>
      {rows.length > 0 && (
        <ul className="fl-sending" aria-label="Files to add">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="fl-name">
                <Icon name="file" /> <span>{r.file.name}</span>
              </span>
              <span className="muted">{fmt.bytes(r.file.size)}</span>
              {r.state === 'sending' && <Badge>Sending</Badge>}
              {r.state === 'sent' && <Badge tone="ok">Added</Badge>}
              {r.state === 'failed' && <Badge tone="bad">Not added</Badge>}
              {r.state !== 'sending' && r.state !== 'sent' && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`Leave out ${r.file.name}`}
                  disabled={busy}
                  onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}
                >
                  <Icon name="x" size={13} />
                </button>
              )}
              {r.why && <p className="fl-why">{r.why}</p>}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export default function Files() {
  const { product, role } = useOrkosi();
  // (one screen per product: its folder is where the page opens)
  return <Browser key={product.slug} home={folderOf(product.slug)} name={product.name} mayChange={role !== 'viewer'} />;
}

function Browser({ home, name, mayChange }) {
  const [at, setAt] = useState({ prefix: home, offset: 0 });
  const [words, setWords] = useState('');
  const [kind, setKind] = useState('all'); // the kind of file shown at this level
  const [view, setView] = useState(null); // 'grid' | 'list', or the level's own choice
  const [opened, setOpened] = useState(null);
  const [adding, setAdding] = useState(false);
  const list = useLoad(
    () => api.get('/customer-files', { ...(at.prefix ? { prefix: at.prefix } : {}), limit: PAGE, offset: at.offset }),
    [at.prefix, at.offset],
  );
  const labels = list.data?.labels || {};
  const nameOf = (path) => (path === home ? labels[path] || name : labelOf(labels, path));
  const goTo = (prefix) => {
    setWords('');
    setKind('all');
    setAt({ prefix, offset: 0 });
  };
  const fromOf = (r) => (FROM[r.source] ? (r.task_id ? `Task #${r.task_id}` : FROM[r.source]) : '');
  const parts = at.prefix ? at.prefix.split('/') : [];

  if (opened)
    return (
      <FileDetail
        file={opened}
        folder={at.prefix ? nameOf(at.prefix) : 'All files'}
        mayChange={mayChange}
        onBack={() => setOpened(null)}
        onChanged={() => {
          setOpened(null);
          list.reload();
        }}
      />
    );
  return (
    <Page
      actions={
        <>
          <SearchBox key={at.prefix} value={words} onChange={setWords} placeholder="Find on this page" />
          <button type="button" className="btn" aria-label="Read the files again" disabled={list.loading} onClick={() => list.reload(true)}>
            <Icon name="rotate-cw" className={list.loading ? 'spin' : ''} />
          </button>
          {mayChange && (
            <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
              <Icon name="upload" /> Add files
            </button>
          )}
        </>
      }
    >
      {adding && (
        <AddFiles
          folder={at.prefix || 'uploads'}
          name={at.prefix ? nameOf(at.prefix) : 'Uploads'}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            list.reload();
          }}
        />
      )}
      <nav className="fl-crumbs" aria-label="Folder">
        <button type="button" onClick={() => goTo('')}>
          All files
        </button>
        {parts.map((_, i) => {
          const path = parts.slice(0, i + 1).join('/');
          return (
            <span key={path}>
              <Icon name="chevron-right" size={12} />
              <button type="button" aria-current={i === parts.length - 1 ? 'page' : undefined} onClick={() => goTo(path)}>
                {nameOf(path)}
              </button>
            </span>
          );
        })}
      </nav>
      <StudioNote prefix={at.prefix} />
      {list.error && storageDown(list.error) ? (
        <StorageDown onRetry={list.reload} />
      ) : (
        <Load state={list} skeleton={<Skeleton rows={6} cols={4} />}>
          {(body) => {
            const under = (folder) => (at.prefix ? `${at.prefix}/${folder}` : folder);
            const wanted = words.trim().toLowerCase();
            const has = (s) => !wanted || String(s).toLowerCase().includes(wanted);
            const dirs = (body.folders || [])
              .map((f) => ({ key: `folder:${f}`, dir: under(f), name: nameOf(under(f)) }))
              .filter((r) => kind === 'all' && has(r.name));
            const files = filterFiles(body.files, kind, wanted);
            const rows = [...dirs, ...files];
            const kinds = kindCounts(body.files);
            const shown = viewFor(body.files, view);
            const bar = kinds.length > 1 && <KindBar kinds={kinds} kind={kind} onKind={setKind} view={shown} onView={setView} />;
            if (!rows.length)
              return wanted || kind !== 'all' ? (
                <>
                  {bar}
                  <Empty icon="search-x" title={wanted ? 'Nothing here has that name' : 'No file of this kind here'}>
                    {wanted ? 'The search looks in the folder in front.' : 'The kinds above count the files of the folder in front.'}
                  </Empty>
                </>
              ) : (
                <Empty
                  icon="files"
                  title={at.prefix ? `Nothing in ${nameOf(at.prefix)} yet` : 'No file yet'}
                  action={
                    at.prefix ? (
                      <button type="button" className="btn btn-sm" onClick={() => goTo('')}>
                        See all files
                      </button>
                    ) : null
                  }
                >
                  What tasks make, what you send in a chat, and the pictures of the studio all show here.
                </Empty>
              );
            const open = (r) => (r.dir ? goTo(r.dir) : setOpened(r));
            return (
              <>
                {bar}
                <Panel label="Files" flush>
                  {shown === 'grid' ? (
                    <Grid rows={rows} onRow={open} fromOf={fromOf} />
                  ) : (
                    <Table
                      label="Files"
                      rows={rows}
                      keyOf={(r) => r.key}
                      onRow={open}
                      cols={[
                        {
                          key: 'name',
                          label: 'Name',
                          render: (r) => (
                            <span className="fl-name">
                              <Icon name={r.dir ? 'folder' : ICONS[r.type] || 'file'} /> <span>{r.name}</span>
                            </span>
                          ),
                        },
                        {
                          key: 'kind',
                          label: 'Kind',
                          render: (r) => (r.dir ? <Badge>Folder</Badge> : extLabel(r) ? <Badge>{extLabel(r)}</Badge> : ''),
                        },
                        { key: 'from', label: 'From', render: (r) => (fromOf(r) ? <Badge>{fromOf(r)}</Badge> : '') },
                        { key: 'size', label: 'Size', align: 'right', render: (r) => (r.dir || !r.size ? '' : fmt.bytes(r.size)) },
                        { key: 'when', label: 'Changed', align: 'right', render: (r) => (r.dir ? '' : fmt.ago(r.lastModified)) },
                      ]}
                    />
                  )}
                  <Foot folders={dirs.length} files={files.length} meta={body.meta} onPage={(offset) => setAt({ ...at, offset })} />
                </Panel>
              </>
            );
          }}
        </Load>
      )}
    </Page>
  );
}
