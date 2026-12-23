/**
 * _task-talk.jsx — what is said on a task: what the AI is doing now, step by step, and the comments between the
 * person, their team and the AI.
 *
 *   GET  /api/tasks/:id/live-activity         { data: { active, stage_label, total, entries: [{ id, kind, state, text, detail, at }] } }
 *   GET  /api/customer/tasks/:id/comments     { data: [{ id, author, author_type, comment_type, content, created_at, author_person }] }
 *   POST /api/customer/tasks/:id/comments { content }
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Icon, Load, Panel, Prose, fmt, useAct, useLoad } from '../../kit.jsx';

const SHOWN = 40;
const ICONS = { milestone: 'flag', say: 'message-circle', search: 'search', read: 'file-text', output: 'package', note: 'message-circle' };

export function Doing({ id, active }) {
  const log = useLoad(() => api.get(`/tasks/${id}/live-activity`), [id], { every: active ? 8000 : 0 });
  const [all, setAll] = useState(false);
  const body = itemOf(log.data);
  const entries = body?.entries || [];
  const shown = all ? entries : entries.slice(-SHOWN);
  return (
    <Panel title="What the AI is doing" hint={body?.stage_label && fmt.words(body.stage_label)}>
      <Load state={log}>
        {() =>
          entries.length === 0 ? (
            <p className="muted">Nothing yet. Each step is written here once the work starts.</p>
          ) : (
            <>
              {(entries.length > SHOWN || body.truncated) && (
                <p className="muted hm-small">
                  {`The last ${shown.length} of ${Number(body.total || entries.length).toLocaleString()} steps. `}
                  {!all && entries.length > SHOWN && (
                    <button type="button" className="hm-link" onClick={() => setAll(true)}>
                      Show the earlier ones
                    </button>
                  )}
                </p>
              )}
              <ol className="hm-log">
                {shown.map((e) => (
                  <li key={e.id} className={e.kind === 'milestone' ? 'is-milestone' : ''}>
                    <Icon name={e.state === 'failed' ? 'circle-alert' : ICONS[e.kind] || 'terminal'} size={13} />
                    <span>
                      {e.text}
                      {e.detail && <span className="muted"> {typeof e.detail === 'string' ? e.detail : ''}</span>}
                    </span>
                    <time className="muted">{fmt.time(e.at)}</time>
                  </li>
                ))}
              </ol>
            </>
          )
        }
      </Load>
    </Panel>
  );
}

export function Comments({ id }) {
  const said = useLoad(() => api.get(`/customer/tasks/${id}/comments`), [id], { every: 20000 });
  const { run, busy } = useAct();
  const [text, setText] = useState('');
  const send = async () => {
    if (await run(() => api.post(`/customer/tasks/${id}/comments`, { content: text.trim() }))) {
      setText('');
      said.reload(true);
    }
  };
  return (
    <Panel title="Comments" hint="The AI reads what you write here while it works.">
      <Load state={said}>
        {(body) => {
          const list = listOf(body, 'comments');
          return list.length === 0 ? (
            <p className="muted">No comments yet.</p>
          ) : (
            <ul className="hm-comments">
              {list.map((c) => (
                <li key={c.id}>
                  <p className="hm-small">
                    <strong>{c.author_person?.name || (c.author_type === 'agent' ? 'Orkosi' : c.author) || 'Someone'}</strong>{' '}
                    <span className="muted">{fmt.ago(c.created_at)}</span>
                  </p>
                  <Prose text={c.content || c.body} />
                </li>
              ))}
            </ul>
          );
        }}
      </Load>
      <form
        className="hm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !busy) send();
        }}
      >
        <textarea
          className="input"
          rows={2}
          aria-label="Write a comment"
          placeholder="Write a comment"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="row end">
          <button type="submit" className="btn btn-sm" disabled={busy || !text.trim()}>
            <Icon name="send" /> Comment
          </button>
        </div>
      </form>
    </Panel>
  );
}
