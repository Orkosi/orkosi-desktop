/**
 * _visual-side.jsx — beside the page in the page editor (_visual.jsx): the changes made on it, each with what became
 * of it (saved, taken back, waiting to go as a task, sent), and the assistant for a change asked in words, about the
 * element the person chose when one is.
 *
 *   GET  /api/customer-apps/:app/editor/proposals?limit=20       the conversation so far
 *   POST /api/customer-apps/:app/editor/assist                   { prompt, selection? } → 202 a pending proposal
 *   GET  /api/customer-apps/:app/editor/proposals/:id            read again until it settles
 *   POST /api/customer-apps/:app/editor/proposals/:id/accept     the change committed to Development
 *   POST /api/customer-apps/:app/editor/proposals/:id/reject
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, useLoad } from '../../kit.jsx';
import { assistPrompt, changeWords, elementName, proposalWords, rowWords } from './visual-words.js';

const POLL_MS = 2500;

export function VisualSide({
  base,
  rows,
  where,
  selected,
  sending,
  onUndo,
  onMakeTask,
  onRetry,
  onForget,
  onSend,
  onOpenTask,
  onCommitted,
}) {
  const waiting = rows.filter((row) => row.state === 'task');
  return (
    <aside className="ve-side" aria-label="Changes and the assistant">
      <section className="ve-block">
        <h2>Changes</h2>
        {rows.length === 0 ? (
          <p className="muted">Nothing changed yet. Turn on Edit text and click a text on the page.</p>
        ) : (
          <ul className="ve-changes">
            {rows.map((row) => (
              <Change
                key={row.id}
                row={row}
                onUndo={onUndo}
                onMakeTask={onMakeTask}
                onRetry={onRetry}
                onForget={onForget}
                onOpenTask={onOpenTask}
              />
            ))}
          </ul>
        )}
        {waiting.length > 0 && (
          <button type="button" className="btn btn-primary btn-sm" disabled={sending} onClick={onSend}>
            <Icon name="send" size={13} /> Send as task ({waiting.length} {waiting.length === 1 ? 'change' : 'changes'})
          </button>
        )}
      </section>
      <Assistant base={base} where={where} selected={selected} onOpenTask={onOpenTask} onCommitted={onCommitted} />
    </aside>
  );
}

function Change({ row, onUndo, onMakeTask, onRetry, onForget, onOpenTask }) {
  const said = rowWords(row);
  return (
    <li className="ve-change" data-state={row.state}>
      <p className="ve-what">{changeWords(row.change)}</p>
      <p className={`ve-said is-${said.tone}`}>{said.words}</p>
      <div className="row">
        {row.state === 'saved' && (
          <button type="button" className="btn btn-sm" onClick={() => onUndo(row)}>
            <Icon name="undo-2" size={12} /> Undo
          </button>
        )}
        {row.state === 'refused' && (
          <button type="button" className="btn btn-sm" onClick={() => onMakeTask(row)}>
            Make it a task
          </button>
        )}
        {row.state === 'failed' && (
          <button type="button" className="btn btn-sm" onClick={() => onRetry(row)}>
            Try again
          </button>
        )}
        {(row.state === 'refused' || row.state === 'failed' || row.state === 'task' || row.state === 'undone') && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onForget(row)}>
            Forget it
          </button>
        )}
        {row.state === 'sent' && row.task?.id && (
          <button type="button" className="btn btn-sm" onClick={() => onOpenTask(row.task.id)}>
            Open the task
          </button>
        )}
      </div>
    </li>
  );
}

function Assistant({ base, where, selected, onOpenTask, onCommitted }) {
  const { toast, wall } = useOrkosi();
  const thread = useLoad(() => api.get(`${base}/editor/proposals`, { limit: 20 }).then((body) => listOf(body, 'proposals')), [base]);
  const [items, setItems] = useState([]);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (thread.data) setItems(thread.data);
  }, [thread.data]);
  const put = (fresh) =>
    setItems((list) =>
      list.some((p) => p.id === fresh.id) ? list.map((p) => (p.id === fresh.id ? { ...p, ...fresh } : p)) : [fresh, ...list],
    );

  // a pending proposal is read again until it settles (the server's job outlives the request)
  const pendingKey = items
    .filter((p) => p.status === 'pending')
    .map((p) => p.id)
    .join(',');
  useEffect(() => {
    if (!pendingKey) return undefined;
    const ids = pendingKey.split(',');
    const timer = setInterval(() => {
      for (const id of ids)
        api
          .get(`${base}/editor/proposals/${seg(id)}`)
          .then((body) => {
            const fresh = itemOf(body);
            if (fresh?.id) put(fresh);
          })
          .catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [pendingKey, base]);

  async function ask(prompt) {
    if (busy || prompt.trim().length < 2) return;
    setBusy(true);
    try {
      const out = itemOf(
        await api.post(`${base}/editor/assist`, { prompt, ...(selected?.text ? { selection: selected.text } : {}) }, undefined, {
          slow: true,
        }),
      );
      if (!out?.proposal?.id) throw new Error('The assistant did not take the request. Try again.');
      put(out.proposal);
      setWords('');
    } catch (err) {
      if (!wall?.(err)) toast(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function decide(p, how) {
    setBusy(true);
    try {
      const out = itemOf(await api.post(`${base}/editor/proposals/${seg(p.id)}/${how}`, {}, undefined, { slow: true }));
      if (out?.proposal) put(out.proposal);
      if (how === 'accept') {
        toast(`Saved to ${out?.commit?.branch || out?.proposal?.branch || 'Development'}.`, 'ok');
        onCommitted?.();
      }
    } catch (err) {
      if (!wall?.(err)) toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ve-block ve-assistant">
      <h2>Ask for a change</h2>
      {selected ? (
        <p className="ve-about" data-testid="about">
          About {elementName(selected.tag)}
          {selected.text ? `: "${String(selected.text).slice(0, 60)}${selected.text.length > 60 ? '…' : ''}"` : ''}
        </p>
      ) : (
        <p className="muted">Click an element of the page first to ask about it, or just say what should change.</p>
      )}
      <form
        className="ve-ask"
        onSubmit={(event) => {
          event.preventDefault();
          ask(assistPrompt(words, selected, where.page));
        }}
      >
        <textarea
          className="input"
          aria-label="What should change"
          placeholder="Make the heading larger. Add a line about our Sunday brunch."
          rows={3}
          value={words}
          disabled={busy}
          onChange={(event) => setWords(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              ask(assistPrompt(words, selected, where.page));
            }
          }}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || words.trim().length < 2}>
          <Icon name="send" size={13} /> Send
        </button>
      </form>
      {thread.error && <p className="ve-said is-bad">{thread.error.message}</p>}
      <ul className="ve-thread">
        {items.map((p) => {
          const said = proposalWords(p);
          return (
            <li key={p.id} className="ve-card" data-status={p.status}>
              <p className="ve-prompt">{String(p.prompt || '').split('\n\nAbout this element')[0]}</p>
              <p className={`ve-said is-${said.tone}`}>{said.words}</p>
              {said.offer === 'accept' && (
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide(p, 'accept')}>
                    <Icon name="check" size={12} /> Accept
                  </button>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => decide(p, 'reject')}>
                    Reject
                  </button>
                </div>
              )}
              {said.offer === 'retry' && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => ask(p.prompt)}>
                  Try again
                </button>
              )}
              {said.offer === 'task' && (
                <button type="button" className="btn btn-sm" onClick={() => onOpenTask(p.task_id)}>
                  Open the task
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
