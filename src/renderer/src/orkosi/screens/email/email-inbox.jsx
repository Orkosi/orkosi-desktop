/**
 * E-mail › Mailbox: the product's own mailbox: its folders and labels, the list, one conversation, writing and
 * answering, the contact form's messages, and the mailbox's settings.
 * Routes (under /apps/:id/mailbox): GET /counts, GET /threads, POST /threads/batch, POST /threads/delete,
 * POST /folders/:folder/empty, GET /labels, GET /drafts, GET /leads.
 * A conversation is in _mailbox-thread.jsx, writing in _mailbox-compose.jsx, settings in _mailbox-settings.jsx.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Empty, Icon, Load, Page, Panel, SearchBox, Skeleton, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Pager, count, HubState, useHub } from './_parts.jsx';
import { FOLDERS, changeNotice, emptyOf, rowDate } from './_mailbox-words.js';
import { Chosen, DraftRow, ThreadRow } from './_mailbox-rows.jsx';
import Compose from './_mailbox-compose.jsx';
import { Lead, Thread } from './_mailbox-thread.jsx';
import MailboxSettings from './_mailbox-settings.jsx';
import { UndoBar, useUndoable } from './_r2-send-undo.jsx';

const LIMIT = 50;
const ICONS = {
  inbox: 'inbox',
  contact_form: 'message-square-plus',
  starred: 'star',
  snoozed: 'clock',
  sent: 'send',
  drafts: 'file-pen',
  scheduled: 'calendar-clock',
  all: 'mail',
  archived: 'archive',
  spam: 'shield-alert',
  trash: 'trash-2',
};

export default function EmailInbox() {
  const { product } = useOrkosi();
  const state = useHub();
  if (!state.hub)
    return (
      <Page>
        <HubState state={state} />
      </Page>
    );
  return <Mailbox key={product?.slug} base={`/apps/${seg(state.hub)}/mailbox`} />;
}

function Mailbox({ base }) {
  const { params, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [folder, setFolder] = useState(params.folder || 'inbox');
  const [label, setLabel] = useState(null);
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState(() => new Set());
  // what is open over the list: { thread } | { lead } | { draft } | { settings }
  const [open, setOpen] = useState(params.thread ? { thread: params.thread } : null);
  const kind = label ? 'threads' : FOLDERS.find((f) => f.id === folder).kind;

  const counts = useLoad(() => api.get(`${base}/counts`), [base], { every: 30000 });
  const labels = useLoad(() => api.get(`${base}/labels`), [base]);
  const settings = useLoad(() => api.get(`${base}/settings`), [base]);
  const list = useLoad(
    () => {
      if (kind === 'drafts') return api.get(`${base}/drafts`, { status: folder });
      if (kind === 'leads') return api.get(`${base}/leads`, { limit: LIMIT, offset });
      return api.get(`${base}/threads`, { folder: label ? 'all' : folder, label: label?.id, q, limit: LIMIT, offset });
    },
    [base, folder, label?.id, kind, q, offset],
    { every: 30000 },
  );
  const names = listOf(labels.data);
  const numbers = itemOf(counts.data) || {};
  const box = itemOf(settings.data) || {};

  const again = () => {
    list.reload(true);
    counts.reload(true);
  };
  const back = () => {
    setOpen(null);
    again();
  };
  const show = (id, tag = null) => {
    setFolder(id);
    setLabel(tag);
    setOffset(0);
    setPicked(new Set());
    if (id !== folder || tag?.id !== label?.id) list.setData(undefined);
  };

  const [undoable, keepUndoable, forgetUndoable] = useUndoable();
  /** One change of some conversations, said in words; one that can be taken back stays on the screen for a while. */
  const change = async (ids, body) => {
    const out = await run(() => api.post(`${base}/threads/batch`, { ids, change: body }));
    if (!out) return false;
    const notice = changeNotice(body, ids.length);
    if (notice?.undo) keepUndoable({ ...notice, ids });
    else if (notice) toast(`${notice.text}.`, 'ok');
    setPicked(new Set());
    again();
    return true;
  };
  const undo = async (ids, body) => {
    forgetUndoable();
    if (await run(() => api.post(`${base}/threads/batch`, { ids, change: body }), 'Undone.')) again();
  };
  const remove = async (ids) => {
    const what = count(ids.length, 'conversation', 'conversations');
    const yes = await confirm({ title: `Delete ${what} for good?`, body: 'This cannot be undone.', yes: 'Delete for good', danger: true });
    if (!yes || !(await run(() => api.post(`${base}/threads/delete`, { ids }), `${what} deleted.`))) return false;
    setPicked(new Set());
    again();
    return true;
  };
  const empty = async () => {
    const yes = await confirm({
      title: folder === 'trash' ? 'Empty the Trash?' : 'Delete all spam?',
      body: 'Every conversation in it is deleted for good. This cannot be undone.',
      yes: 'Delete them all',
      danger: true,
    });
    if (yes && (await run(() => api.post(`${base}/folders/${folder}/empty`), 'Emptied.'))) again();
  };

  if (open?.settings)
    return (
      <MailboxSettings
        base={base}
        onBack={() => {
          settings.reload(true);
          labels.reload(true);
          back();
        }}
      />
    );
  if (open?.draft)
    return <Compose key={open.draft.id || 'new'} base={base} start={open.draft} undo={box.undo_send_seconds} onBack={back} />;
  if (open?.lead) return <Lead base={base} id={open.lead} onBack={back} onAnswer={(draft) => setOpen({ draft })} />;
  if (open?.thread)
    return (
      <Thread
        base={base}
        id={open.thread}
        labels={names}
        onBack={back}
        onWrite={(draft) => setOpen({ draft })}
        onDelete={async (id) => (await remove([id])) && back()}
        onUndoable={keepUndoable}
        asking={asking}
      />
    );

  const rows = listOf(list.data);
  const chosen = rows.filter((r) => picked.has(r.id));
  const nothing = emptyOf({ folder, q, label: label?.name, leadsState: list.data?.meta?.state });
  return (
    <Page
      hint={
        box.address ? (
          <span className="r2-address">
            Mail written to <code>{box.address}</code> arrives here. <Copy text={box.address} label="Copy the address" />
          </span>
        ) : undefined
      }
      actions={
        <>
          <button type="button" className="btn" onClick={() => setOpen({ settings: true })}>
            <Icon name="settings-2" /> Settings
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setOpen({ draft: { mode: 'new' } })}>
            <Icon name="mail-plus" /> New message
          </button>
        </>
      }
    >
      {asking}
      <div className="em-box">
        <nav className="em-folders" aria-label="Folders">
          {FOLDERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`${!label && folder === f.id ? 'is-on' : ''} ${f.bold && Number(numbers[f.count]) > 0 ? 'r2-unread' : ''}`}
              onClick={() => show(f.id)}
            >
              <Icon name={ICONS[f.id]} />
              <span>{f.label}</span>
              {f.count && Number(numbers[f.count]) > 0 && <span className="ok-count">{numbers[f.count]}</span>}
            </button>
          ))}
          {names.length > 0 && <h3>Labels</h3>}
          {names.map((l) => (
            <button key={l.id} type="button" className={label?.id === l.id ? 'is-on' : ''} onClick={() => show('all', l)}>
              <i className={`em-dot is-${l.color}`} />
              <span>{l.name}</span>
              {Number(numbers.labels?.[l.id]) > 0 && <span className="ok-count">{numbers.labels[l.id]}</span>}
            </button>
          ))}
        </nav>
        <div className="ok-stack">
          <UndoBar undoable={undoable} busy={busy} onUndo={undo} />
          {kind === 'threads' && (
            <div className="em-bar">
              {chosen.length > 0 ? (
                <Chosen
                  rows={chosen}
                  folder={folder}
                  labels={names}
                  busy={busy}
                  onChange={(body) =>
                    change(
                      chosen.map((r) => r.id),
                      body,
                    )
                  }
                  onDelete={() => remove(chosen.map((r) => r.id))}
                />
              ) : (
                <>
                  <SearchBox
                    value={q}
                    onChange={(words) => {
                      setQ(words);
                      setOffset(0);
                    }}
                    placeholder="Search mail"
                  />
                  {!label && ['trash', 'spam'].includes(folder) && rows.length > 0 && (
                    <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={empty}>
                      {folder === 'trash' ? 'Empty the Trash' : 'Delete all spam'}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          <Panel flush label={label?.name || FOLDERS.find((f) => f.id === folder).label}>
            <Load
              state={list}
              skeleton={<Skeleton rows={8} cols={3} />}
              isEmpty={(body) => !listOf(body).length && !offset}
              empty={
                <Empty icon={ICONS[folder]} title={nothing.title}>
                  {nothing.description}
                </Empty>
              }
            >
              {(body) => (
                <>
                  <ul className="ok-rows" aria-label="Messages">
                    {kind === 'threads' &&
                      rows.map((t) => (
                        <ThreadRow
                          key={t.id}
                          t={t}
                          labels={names}
                          picked={picked.has(t.id)}
                          onPick={(on) =>
                            setPicked((was) => {
                              const next = new Set(was);
                              if (on) next.add(t.id);
                              else next.delete(t.id);
                              return next;
                            })
                          }
                          onStar={() => change([t.id], { starred: !t.starred })}
                          onOpen={() => setOpen({ thread: t.id })}
                        />
                      ))}
                    {kind === 'drafts' &&
                      rows.map((d) => (
                        <DraftRow
                          key={d.id}
                          d={d}
                          base={base}
                          run={run}
                          busy={busy}
                          confirm={confirm}
                          again={again}
                          onOpen={() => setOpen({ draft: d })}
                        />
                      ))}
                    {kind === 'leads' &&
                      rows.map((l) => (
                        <li key={l.id} className={`em-thread ${l.unread ? 'is-new' : ''}`}>
                          <button type="button" className="em-open" onClick={() => setOpen({ lead: l.id })}>
                            <span className="em-who">{l.counterpart?.name || l.counterpart?.address}</span>
                            <span>
                              {l.replied && <Badge tone="ok">Answered</Badge>} <span className="em-subject">{l.subject}</span>{' '}
                              <span className="muted">{l.excerpt}</span>
                            </span>
                            <span className="muted">{rowDate(l.last_message_at)}</span>
                          </button>
                        </li>
                      ))}
                  </ul>
                  <Pager
                    offset={offset}
                    limit={LIMIT}
                    shown={rows.length}
                    total={totalOf(body)}
                    more={body?.page?.has_more}
                    onOffset={setOffset}
                  />
                </>
              )}
            </Load>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
