/**
 * _visual.jsx — Product › Editor › Page: the product's own site in the app's browser pane, a text clicked and
 * changed in place, what changed listed beside it, and the assistant for "change this" requests (_visual-side.jsx).
 * The page is the main process's view (main/visual-editor.js holds it and puts the bridge of main/visual-bridge.js
 * into it); this screen leaves the room for it and talks to Orkosi's own routes, the same the website's editor uses:
 *
 *   GET  /api/customer-apps/:app/hosting                      the environments: Development is shown, changes land there
 *   POST /api/customer-apps/:app/visual-edit                  a text kept in place → one commit on Development
 *   POST /api/customer-apps/:app/editor/commits/:sha/undo     that commit taken back
 *   POST /api/customer-apps/:app/visual-changes               the changes the code could not take, sent as one task
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { call, desktop } from '../../../desktop.js';
import { usePageBounds } from '../../../BrowserPane.jsx';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Out, useLoad } from '../../kit.jsx';
import { appPath } from './_parts.jsx';
import { VisualSide } from './_visual-side.jsx';
import { REFUSED, editBody, refusalWords, siteOf, taskBody } from './visual-words.js';
import './visual.css';

// the changes of a product are kept while the app runs: leaving the page and coming back shows them again
const kept = new Map();
let seq = 0;

/** The states of a row that stand for an edit the page should still show after a load. */
const SHOWN = new Set(['saving', 'saved', 'task', 'sending', 'sent']);

export function VisualEditor({ app }) {
  const { product, go, toast, wall } = useOrkosi();
  const base = appPath(app);
  const hosting = useLoad(() => api.get(`${base}/hosting`).then(itemOf), [app.id]);
  const site = useMemo(() => siteOf(hosting.data), [hosting.data]);
  const [page, setPage] = useState(null); // the pane's description of the page
  const [openError, setOpenError] = useState('');
  const [tool, setToolState] = useState('off');
  const [where, setWhere] = useState({ page: '/', url: '', title: '' });
  const [selected, setSelected] = useState(null);
  const [rows, setRows] = useState(() => kept.get(app.id) || []);
  const [sending, setSending] = useState(false);
  const lastFile = useRef(null); // the file the last edit of this page landed in: looked up first next time
  const pageId = page?.id || null;
  const host = usePageBounds(pageId, false);
  useEffect(() => {
    kept.set(app.id, rows);
  }, [rows, app.id]);

  // the page: opened in the pane (or found there), and followed as the pane tells of it
  useEffect(() => {
    if (!site.url) return undefined;
    let live = true;
    setOpenError('');
    call('visual:open', { appId: app.id, url: site.url })
      .then((p) => live && setPage(p))
      .catch((err) => live && setOpenError(err.message));
    const off = desktop.on('browser:pages', (msg) => {
      if (msg.workspaceId !== `site-${app.id}`) return;
      setPage((current) => (current ? msg.pages.find((p) => p.id === current.id) || current : current));
    });
    return () => {
      live = false;
      off();
    };
  }, [app.id, site.url]);

  const update = (id, patch) => setRows((list) => list.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  async function save(id, change, at) {
    update(id, { state: 'saving', reason: null });
    try {
      const out = itemOf(await api.post(`${base}/visual-edit`, editBody(change, { page: at, path: lastFile.current })));
      if (out?.file?.path) lastFile.current = out.file.path;
      update(id, { state: 'saved', commit: out?.commit || null, file: out?.file || null, trail: out?.trail || null });
    } catch (err) {
      if (REFUSED.has(err.code)) update(id, { state: 'refused', code: err.code, reason: refusalWords(err.code, err.message) });
      else {
        wall?.(err);
        update(id, { state: 'failed', reason: err.message });
      }
    }
  }
  const keep = (change) => {
    const id = `c${(seq += 1)}`;
    setRows((list) => [...list, { id, change, page: where.page, state: 'saving' }]);
    save(id, change, where.page);
  };

  // what the page says: the bridge in place (after every load), a chosen element, a kept text, Escape
  const handlers = useRef(null);
  handlers.current = {
    ready(event) {
      setWhere({ page: event.page || '/', url: event.url || '', title: event.title || '' });
      setSelected(null);
      // the edits kept here go back on the page: Development shows them only after its next build
      for (const row of rows)
        if (SHOWN.has(row.state) && row.page === (event.page || '/'))
          call('visual:apply', { id: pageId, change: row.change }).catch(() => {});
    },
    select: (event) => setSelected(event.element || null),
    text: (event) => keep({ kind: 'text', locator: event.locator, old: event.old, new: event.new }),
    escape: () => setTool('off'),
  };
  useEffect(() => {
    if (!pageId) return undefined;
    return desktop.on('visual:event', ({ id, event }) => {
      if (id !== pageId) return;
      handlers.current?.[event.type]?.(event);
    });
  }, [pageId]);

  async function setTool(next) {
    if (!pageId) return;
    try {
      setToolState(await call('visual:tool', { id: pageId, tool: next }));
      if (next === 'off') setSelected(null);
    } catch (err) {
      toast(err.message);
    }
  }
  const act = (action) => call('browser:act', { id: pageId, action }).catch((err) => toast(err.message));

  async function undo(row) {
    update(row.id, { state: 'undoing' });
    try {
      await api.post(`${base}/editor/commits/${seg(row.commit.sha)}/undo`, row.commit.branch ? { branch: row.commit.branch } : {});
      await call('visual:apply', { id: pageId, change: row.change, revert: true }).catch(() => false);
      update(row.id, { state: 'undone' });
    } catch (err) {
      wall?.(err);
      update(row.id, { state: 'saved' });
      toast(err.message);
    }
  }
  async function send() {
    const waiting = rows.filter((row) => row.state === 'task');
    if (!waiting.length || sending) return;
    setSending(true);
    for (const row of waiting) update(row.id, { state: 'sending' });
    try {
      const out = itemOf(await api.post(`${base}/visual-changes`, taskBody(waiting, { page: where.page, url: where.url })));
      if (!out?.task?.id) throw new Error('The task was not confirmed. Check your tasks before sending again.');
      for (const row of waiting) update(row.id, { state: 'sent', task: out.task });
      toast(`Sent as task #${out.task.id}.`, 'ok');
    } catch (err) {
      for (const row of waiting) update(row.id, { state: 'task' });
      if (!wall?.(err)) toast(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Load
      state={hosting}
      isEmpty={() => !site.url}
      empty={
        <Empty icon="monitor-play" title={`${product.name} is not online yet`}>
          The page editor opens as soon as an environment is live.
        </Empty>
      }
    >
      {() => (
        <div className="ve">
          <div className="ve-bar">
            <button type="button" className="icon-btn" aria-label="Back" disabled={!page?.canBack} onClick={() => act('back')}>
              <Icon name="arrow-left" />
            </button>
            <button type="button" className="icon-btn" aria-label="Forward" disabled={!page?.canForward} onClick={() => act('forward')}>
              <Icon name="arrow-right" />
            </button>
            <button type="button" className="icon-btn" aria-label="Reload the page" disabled={!page} onClick={() => act('reload')}>
              <Icon name="refresh-cw" />
            </button>
            <span className="ve-address" title={page?.url || site.url}>
              {page?.shown || site.url}
            </span>
            <Badge tone={site.env === 'dev' ? 'info' : 'warn'}>{site.env === 'dev' ? 'Development' : 'Live site'}</Badge>
            <span className="grow" />
            <button
              type="button"
              className={`btn btn-sm ${tool === 'text' ? 'btn-primary' : ''}`}
              aria-pressed={tool === 'text'}
              disabled={!pageId}
              onClick={() => setTool(tool === 'text' ? 'off' : 'text')}
            >
              <Icon name="pencil" size={13} /> Edit text
            </button>
            <Out href={page?.url || site.url}>Open in your browser</Out>
          </div>
          <p className="ve-line muted" role="status">
            {openError ||
              page?.failed?.words ||
              page?.said ||
              (page?.loading
                ? 'Loading the page…'
                : tool === 'text'
                  ? 'Click a text on the page to change it. Enter keeps the new words, Escape puts the old ones back.'
                  : site.note || 'Turn on Edit text, then click any text of the page. What you keep lands on Development as one commit.')}
          </p>
          <div className="ve-body">
            <div className="ve-page">
              <div className="page-host" ref={host}>
                {!page && !openError && (
                  <div className="ve-wait muted">
                    <Icon name="globe" size={24} />
                    <span>Opening {product.name}…</span>
                  </div>
                )}
              </div>
            </div>
            <VisualSide
              base={base}
              rows={rows}
              where={where}
              selected={selected}
              sending={sending}
              onUndo={undo}
              onMakeTask={(row) => update(row.id, { state: 'task' })}
              onRetry={(row) => save(row.id, row.change, row.page)}
              onForget={(row) => setRows((list) => list.filter((r) => r.id !== row.id))}
              onSend={send}
              onOpenTask={(id) => go('tasks', { task: id })}
              onCommitted={() => act('reload')}
            />
          </div>
        </div>
      )}
    </Load>
  );
}
