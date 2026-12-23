/**
 * _task-answer.jsx — what a task waits for from the person, and answering it: one of the answers it offers, an
 * answer in their own words, or the approval it needs before it goes on.
 *
 *   POST  /api/tasks/:id/comments { content, option_id }               one of its answers (with words, when it takes them)
 *   POST  /api/tasks/:id/activity { message }, PATCH /api/tasks/:id { status: 'todo' }     an answer in words only
 *   POST  /api/customer/tasks/:id/need-answer { option_id?, text? }    a typed need (a key, a record, a sign-in)
 *   POST  /api/customer/tasks/:id/approvals/:approvalId/approve | /reject
 *   PATCH /api/tasks/:id { status: 'todo' }                            an approval with no request of its own
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Facts, Icon, Out, Panel, Prose, fmt, useAct } from '../../kit.jsx';
import { optionsOf } from './_words.js';

/** @param {{ id: any, question: string, options?: any, need?: any, onDone: () => void }} props */
export function Answer({ id, question, options, need, onDone }) {
  const { run, busy } = useAct();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(null);
  const offered = optionsOf(need?.options?.length ? need.options : options);
  const said = text.trim();

  const send = async (option) => {
    const words = option ? (said ? `${option.label}: ${said}` : option.label) : said;
    const ok = await run(async () => {
      if (need)
        return api.post(`/customer/tasks/${id}/need-answer`, { ...(option && { option_id: option.id }), ...(said && { text: said }) });
      if (option) return api.post(`/tasks/${id}/comments`, { content: words, option_id: option.id });
      await api.post(`/tasks/${id}/activity`, { message: `Owner answer: ${words}` });
      return api.patch(`/tasks/${id}`, { status: 'todo' });
    }, 'Answer sent. The task continues with your answer.');
    if (ok) onDone();
  };
  // an answer that asks for words opens the box first; every other one is sent as it is pressed
  const press = (option) => (option.free_text && !said ? setPicked(option) : send(option));

  return (
    <Panel title={need?.title || 'Needs your answer'} label="Needs your answer">
      <div className="hm-question">
        <Prose text={need?.instructions || question || 'This task waits for you before it goes on.'} />
      </div>
      {/^https?:/.test(need?.link || '') && <Out href={need.link}>Open the page it names</Out>}
      {offered.length > 0 && (
        <div className="hm-options">
          {offered.map((o) => (
            <button
              key={o.id}
              type="button"
              className={`btn ${o.recommended ? 'btn-primary' : ''} ${picked?.id === o.id ? 'is-picked' : ''}`}
              disabled={busy}
              onClick={() => press(o)}
            >
              {o.label}
              {o.recommended && <span className="hm-small">recommended</span>}
            </button>
          ))}
        </div>
      )}
      <form
        className="hm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (said && !busy) send(picked);
        }}
      >
        <textarea
          className="input"
          rows={3}
          key={picked?.id || 'own'}
          autoFocus={Boolean(picked)}
          aria-label="Your answer"
          placeholder={picked ? `${picked.label}: say it in your words` : 'Type your answer…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="row end">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !said}>
            <Icon name="send" /> Send answer and continue
          </button>
        </div>
      </form>
    </Panel>
  );
}

/** @param {{ id: any, approvals: any[], reason?: string, onDone: () => void }} props */
export function Approve({ id, approvals, reason, onDone }) {
  const { run, busy } = useAct();
  const [note, setNote] = useState('');
  const first = approvals.find((a) => !a.status || a.status === 'pending');
  const decide = async (yes) => {
    const path = `/customer/tasks/${id}/approvals/${first?.id}`;
    const ok = await run(
      () => {
        if (!first) return api.patch(`/tasks/${id}`, { status: 'todo' });
        return yes ? api.post(`${path}/approve`) : api.post(`${path}/reject`, note.trim() ? { note: note.trim() } : {});
      },
      yes ? 'Approved. The task goes on.' : 'Rejected. The task does not go on.',
    );
    if (ok) onDone();
  };
  return (
    <Panel title={first?.card?.title || 'Needs your approval'} label="Needs your approval">
      <Prose text={first?.card?.summary || first?.what || reason || 'This task goes on once you approve it.'} />
      <Facts
        items={[
          ['Why', first?.why],
          ['Risk', first?.risk],
          ['Waits until', first?.expires_at && fmt.time(first.expires_at)],
        ]}
      />
      {first && (
        <input
          className="input"
          aria-label="Why not (optional)"
          placeholder="If you reject it: why (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide(true)}>
          <Icon name="check" /> Approve
        </button>
        {first && (
          <button type="button" className="btn" disabled={busy} onClick={() => decide(false)}>
            <Icon name="x" /> Reject
          </button>
        )}
      </div>
    </Panel>
  );
}
