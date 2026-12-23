/**
 * _library-entries.jsx — the entries of the library: the standard ones, all of them, reading, writing and removing one.
 *
 *   GET    /api/customer-apps/:appId/library            ?department&limit&offset   the entries
 *   GET    /api/customer-apps/:appId/library/overview   the standard entries, the departments, the limits
 *   GET    /api/customer-apps/:appId/library/search     ?q  → { results }
 *   GET | PUT | DELETE  …/library/entry                 ?path   (PUT: { path, content, title, base_revision })
 *   POST   /api/customer-apps/:appId/library/ingest     { url }  the readable text of a public page
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Copy,
  Empty,
  Field,
  Icon,
  Load,
  Loading,
  Modal,
  Out,
  Panel,
  Prose,
  SearchBox,
  Table,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { Lines, More, Note, Pick, countOf, useParts } from './_parts.jsx';
import { cleanPath, writerOf } from './_library.js';

const PART = 25;

export function Entries({ base, canEdit }) {
  const [department, setDepartment] = useState('');
  const [find, setFind] = useState('');
  const [open, setOpen] = useState(null); // the path being read
  const [edit, setEdit] = useState(null); // what the form starts with
  const [keep, setKeep] = useState(false);
  const overview = useLoad(() => api.get(`${base}/library/overview`), [base]);
  const about = itemOf(overview.data);
  const q = find.trim();
  const list = useParts(
    async (from) => {
      const body = q
        ? await api.get(`${base}/library/search`, { q })
        : await api.get(`${base}/library`, { department: department || undefined, limit: PART, offset: from || 0 });
      const rows = listOf(body, 'results').map((r) => ({ ...r, id: r.path }));
      return { rows, next: !q && body?.page?.has_more ? (from || 0) + rows.length : null };
    },
    [base, department, q],
  );
  const again = () => {
    overview.reload(true);
    list.reload();
  };
  const standard = (about?.well_known || []).filter((w) => !w.exists);
  return (
    <>
      <div className="ac-bar">
        <SearchBox value={find} onChange={setFind} placeholder="Search the library" />
        <Pick
          label="Department"
          value={department}
          onChange={setDepartment}
          disabled={Boolean(q)}
          options={[
            { value: '', label: 'Every department' },
            ...(about?.department_names || []).map((d) => ({ value: d, label: fmt.words(d) })),
          ]}
        />
        {canEdit && (
          <>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setEdit({})}>
              <Icon name="plus" /> New entry
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setKeep(true)}>
              <Icon name="globe" /> Keep a web page
            </button>
          </>
        )}
      </div>
      <Panel title="Entries" hint={about ? `${countOf(about.entries, 'entry', 'entries')}.` : undefined} flush>
        <Load
          state={list.state}
          isEmpty={() => !list.rows.length}
          empty={
            q || department ? (
              <Empty icon="search" title="No entry matches">
                Try other words or another department.
              </Empty>
            ) : (
              <Empty icon="library" title="The library is empty">
                Write what the business is, or ask the assistant to: every agent that works on this product reads it first.
              </Empty>
            )
          }
        >
          {() => (
            <Table
              label="Entries of the library"
              rows={list.rows}
              onRow={(r) => setOpen(r.path)}
              cols={[
                {
                  key: 'title',
                  label: 'Entry',
                  render: (r) => (
                    <>
                      <strong>{r.title || r.path}</strong>
                      <div className="muted">{r.path}</div>
                    </>
                  ),
                },
                { key: 'by', label: 'Written by', render: writerOf },
                { key: 'chars', label: 'Size', align: 'right', render: (r) => countOf(r.chars, 'character') },
                { key: 'at', label: 'Changed', align: 'right', render: (r) => fmt.ago(r.updated_at) },
              ]}
            />
          )}
        </Load>
        <More list={list} label="Show more entries" />
      </Panel>
      {!q && !department && standard.length > 0 && (
        <Panel
          title="Standard entries"
          hint="The same names in every product, so an agent that has never seen yours knows where to look. These are not written yet."
          flush
        >
          <Lines
            label="Standard entries not written yet"
            items={standard.map((w) => ({
              id: w.path,
              icon: 'file-text',
              title: w.title,
              sub: w.meaning,
              actions: canEdit && (
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Write ${w.title}`}
                  onClick={() => setEdit({ path: w.path, title: w.title })}
                >
                  Write it
                </button>
              ),
            }))}
          />
        </Panel>
      )}
      {open && (
        <Entry
          base={base}
          path={open}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
          onEdit={(entry) => {
            setOpen(null);
            setEdit(entry);
          }}
          onGone={() => {
            setOpen(null);
            again();
          }}
        />
      )}
      {edit && (
        <EntryForm
          base={base}
          entry={edit}
          most={about?.limits?.maxEntryChars}
          onClose={() => setEdit(null)}
          onSaved={(path) => {
            setEdit(null);
            setOpen(path);
            again();
          }}
        />
      )}
      {keep && (
        <KeepPage
          base={base}
          onClose={() => setKeep(false)}
          onKept={(path) => {
            setKeep(false);
            setOpen(path);
            again();
          }}
        />
      )}
    </>
  );
}

function Entry({ base, path, canEdit, onClose, onEdit, onGone }) {
  const state = useLoad(() => api.get(`${base}/library/entry`, { path }), [base, path]);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const entry = itemOf(state.data);
  const remove = async () => {
    const yes = await confirm({
      title: `Delete ${path}?`,
      body: 'The entry is removed for every agent working on this product. This cannot be undone.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${base}/library/entry`, { path }), 'Deleted.'))) onGone();
  };
  return (
    <Modal
      title={entry?.title || path}
      hint={entry ? `${entry.path}, revision ${entry.revision}, ${writerOf(entry)}, ${fmt.ago(entry.updated_at)}` : undefined}
      wide
      onClose={onClose}
      footer={
        <div className="row end">
          {entry && <Copy text={entry.content} />}
          {entry && canEdit && (
            <>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={remove}>
                Delete
              </button>
              <button type="button" className="btn" onClick={() => onEdit(entry)}>
                Edit
              </button>
            </>
          )}
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      {asking}
      <Load state={state}>
        {() => (
          <>
            {entry.source_url && <Out href={entry.source_url}>{entry.source_url}</Out>}
            <Prose text={entry.content} />
          </>
        )}
      </Load>
    </Modal>
  );
}

/** Writing or rewriting an entry. A save on top of someone else's keeps the person's text and shows theirs. */
function EntryForm({ base, entry, most, onClose, onSaved }) {
  const { toast } = useOrkosi();
  const [path, setPath] = useState(entry.path || '');
  const [title, setTitle] = useState(entry.title || '');
  const [content, setContent] = useState(entry.content || '');
  const [revision, setRevision] = useState(entry.revision || 0);
  const [newer, setNewer] = useState(null);
  const [busy, setBusy] = useState(false);
  const clean = cleanPath(path);
  const save = async () => {
    setBusy(true);
    try {
      const body = await api.put(`${base}/library/entry`, { path: clean, content, title: title.trim() || null, base_revision: revision });
      toast('Saved.', 'ok');
      onSaved(itemOf(body)?.entry?.path || clean);
    } catch (err) {
      const theirs =
        err.code === 'LIBRARY_REVISION_CONFLICT' && itemOf(await api.get(`${base}/library/entry`, { path: clean }).catch(() => null));
      if (theirs) setNewer(theirs);
      else toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={entry.revision ? `Edit ${entry.path}` : 'New entry'}
      hint="Plain text or Markdown. Every agent working on this product can read it."
      wide
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!clean || !content.trim() || (most && content.length > most)}
    >
      {newer && (
        <Note
          tone="warn"
          title="This entry changed while you were writing"
          action={
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setRevision(newer.revision);
                setNewer(null);
              }}
            >
              I have read it, let me save mine
            </button>
          }
        >
          Your text is still here. Read the newer version, bring over what you need, then save again.
          <span className="ac-quote ac-text">{newer.content}</span>
        </Note>
      )}
      <Field
        label="Path"
        hint="A department and a name: general, marketing, sales, research, support, engineering, design, ops, finance, legal or agents."
        error={path && !clean ? 'Write it like research/pricing-notes.md' : ''}
      >
        <input
          className="input"
          value={path}
          disabled={Boolean(entry.revision)}
          onChange={(e) => setPath(e.target.value)}
          placeholder="research/pricing-notes.md"
        />
      </Field>
      <Field label="Title">
        <input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Text" hint={most ? `${fmt.num(content.length)} of ${fmt.num(most)} characters.` : undefined}>
        <textarea className="input" rows={14} value={content} onChange={(e) => setContent(e.target.value)} />
      </Field>
    </Modal>
  );
}

function KeepPage({ base, onClose, onKept }) {
  const [url, setUrl] = useState('');
  const { run, busy } = useAct();
  const send = async () => {
    const body = await run(() => api.post(`${base}/library/ingest`, { url: url.trim() }), 'The page is in the library.');
    if (body) onKept(itemOf(body)?.entry?.path || null);
  };
  return (
    <Modal
      title="Keep a web page"
      hint="The readable text of a public page is stored as an entry, with its address and the day it was read."
      onClose={onClose}
      onSubmit={send}
      yes="Read and keep the page"
      busy={busy}
      disabled={!/^https?:\/\/\S+\.\S+/i.test(url.trim())}
    >
      <Field label="Address of the page">
        <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/pricing" />
      </Field>
      {busy && <Loading words="Reading the page" />}
    </Modal>
  );
}
