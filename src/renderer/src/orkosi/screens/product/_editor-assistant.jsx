/**
 * _editor-assistant.jsx — asking for a change in words. The assistant reads the files, writes the change and shows it;
 * nothing is in the code until it is accepted (unless the person asked for it to be saved by itself).
 *
 *   GET  /api/customer-apps/:app/editor/proposals?limit=30
 *   GET  /api/customer-apps/:app/editor/proposals/:id?branch=…                  with the files, before and after
 *   POST /api/customer-apps/:app/editor/assist            { prompt, branch, auto_apply, reply_to }: charged
 *   POST /api/customer-apps/:app/editor/proposals/:id/accept     { branch, paths }
 *   POST /api/customer-apps/:app/editor/proposals/:id/reject|cancel
 *   POST /api/customer-apps/:app/editor/commits/:sha/undo        { branch }
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Panel, Prose, Rows, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { CodePane, appPath } from './_parts.jsx';

const STAGES = {
  queued: 'Starting',
  reading: 'Reading your app',
  planning: 'Planning the change',
  editing: 'Writing the change',
  applying: 'Saving the change',
  building: 'Building the preview',
  deploying: 'Deploying to the preview',
  live: 'Live in the preview',
  saved: 'Saved to the branch',
  proposed: 'Ready for your review',
  answered: 'Answered',
  handed_off: 'Handed to an agent as a task',
  rejected: 'Discarded',
  cancelled: 'Cancelled',
  failed: 'Failed',
};
const TONE = { proposed: 'warn', live: 'ok', saved: 'ok', failed: 'bad' };
/** Still being worked on by the assistant (the row is `pending` until it settles). */
const isWorking = (p) => p.status === 'pending';
const wordOf = (p) =>
  isWorking(p) ? STAGES[p.stage] || 'Working on it' : p.status === 'cancelled' ? 'Cancelled' : STAGES[p.stage] || fmt.words(p.status);

const cents = (n) => fmt.money(n, 'USD');

function FileChange({ file, kept, onKeep, choose }) {
  const [open, setOpen] = useState(false);
  const word = { create: 'New', delete: 'Deleted' }[file.action] || 'Changed';
  return (
    <div className="pd-rule">
      <div className="pd-rule-row">
        {choose && <input type="checkbox" checked={kept} aria-label={`Keep ${file.path}`} onChange={(e) => onKeep(e.target.checked)} />}
        <button type="button" className="ok-out ok-row-words" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="mono">{file.path}</span>
        </button>
        <Badge>{word}</Badge>
      </div>
      {open &&
        (typeof file.content === 'string' || file.action === 'delete' ? (
          <div className="pd-short">
            <CodePane
              path={file.path}
              text={file.action === 'delete' ? '' : file.content}
              base={file.action === 'create' ? null : file.before || ''}
              readOnly
            />
          </div>
        ) : (
          <p className="ok-none muted">This file is not text.</p>
        ))}
    </div>
  );
}

function Detail({ app, branch, id, writable, onBack, onSettled, onAnswer }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [left, setLeft] = useState(() => new Set());
  const path = `${appPath(app)}/editor/proposals/${seg(id)}`;
  const one = useLoad(() => api.get(path, { branch }).then(itemOf), [app.id, id], { every: 3000 });
  const act = async (how, body, done) => {
    if (!(await run(() => api.post(`${path}/${how}`, body), done))) return;
    one.reload(true);
    onSettled(how === 'accept');
  };
  const undo = async (p) => {
    const yes = await confirm({
      title: 'Take this change back?',
      body: 'A new version without it is saved. Nothing else is touched.',
      yes: 'Take it back',
      danger: true,
    });
    if (
      yes &&
      (await run(() => api.post(`${appPath(app)}/editor/commits/${seg(p.commit_sha)}/undo`, { branch }), 'The change is taken back.'))
    ) {
      one.reload(true);
      onSettled(true);
    }
  };
  return (
    <div className="ok-stack">
      {asking}
      <button type="button" className="ok-back" onClick={onBack}>
        <Icon name="arrow-left" size={13} /> All requests
      </button>
      <Load state={one}>
        {(p) => {
          const files = p.files || [];
          const keep = files.filter((f) => !left.has(f.path)).map((f) => f.path);
          const question = p.details?.question;
          return (
            <Panel
              title={p.prompt}
              hint={[fmt.ago(p.created_at), p.branch && `on ${p.branch}`, p.credits_charged > 0 && `${fmt.num(p.credits_charged)} credits`]
                .filter(Boolean)
                .join(' · ')}
              actions={
                <Badge tone={isWorking(p) ? 'info' : TONE[p.stage] || 'muted'}>
                  {isWorking(p) && <Icon name="loader-circle" size={11} className="spin" />} {wordOf(p)}
                </Badge>
              }
            >
              <div className="ok-stack">
                {p.summary && <Prose text={p.summary} />}
                {p.error && <p className="pd-note is-warn">{p.error}</p>}
                {question && !question.answer && (
                  <div className="ok-stack">
                    <strong>{question.text}</strong>
                    <div className="pd-bar">
                      {(question.options || []).map((o, i) => {
                        const words = typeof o === 'string' ? o : o.label || o.text;
                        return (
                          <button
                            key={i}
                            type="button"
                            className="btn btn-sm"
                            disabled={busy || !writable}
                            onClick={() => onAnswer(words, p.id)}
                          >
                            {words}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {files.length > 0 && (
                  <div>
                    {files.map((f) => (
                      <FileChange
                        key={f.path}
                        file={f}
                        choose={p.status === 'proposed' && files.length > 1}
                        kept={!left.has(f.path)}
                        onKeep={(on) =>
                          setLeft((was) => {
                            const next = new Set(was);
                            if (on) next.delete(f.path);
                            else next.add(f.path);
                            return next;
                          })
                        }
                      />
                    ))}
                  </div>
                )}
                <div className="pd-bar">
                  {p.status === 'proposed' && writable && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy || (files.length > 0 && !keep.length)}
                        onClick={() => act('accept', { branch, ...(left.size ? { paths: keep } : {}) }, 'The change is in your code.')}
                      >
                        <Icon name="check" /> {left.size ? `Accept ${keep.length} of ${files.length} files` : 'Accept the change'}
                      </button>
                      <button type="button" className="btn" disabled={busy} onClick={() => act('reject', undefined, 'Discarded.')}>
                        Discard
                      </button>
                    </>
                  )}
                  {isWorking(p) && (
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => act('cancel', undefined, 'Stopped. Nothing was charged.')}
                    >
                      <Icon name="circle-stop" /> Stop
                    </button>
                  )}
                  {p.status === 'accepted' && p.commit_sha && writable && !p.details?.undone && (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => undo(p)}>
                      <Icon name="undo-2" /> Take it back
                    </button>
                  )}
                  {p.details?.undone && <span className="muted">This change was taken back later.</span>}
                  {p.task_id && (
                    <button type="button" className="btn btn-sm" onClick={() => go('tasks', { task: Number(p.task_id) })}>
                      See task #{p.task_id}
                    </button>
                  )}
                </div>
              </div>
            </Panel>
          );
        }}
      </Load>
    </div>
  );
}

export function Assistant({ app, branch, prices, writable, onChanged }) {
  const base = `${appPath(app)}/editor`;
  const { run, busy } = useAct();
  const [words, setWords] = useState('');
  const [auto, setAuto] = useState(false);
  const [opened, setOpened] = useState(null);
  const [working, setWorking] = useState(false);
  const list = useLoad(() => api.get(`${base}/proposals`, { limit: 30 }), [app.id], { every: working ? 3000 : 30000 });
  const rows = listOf(list.data);
  const active = rows.some(isWorking);
  const was = useRef(false);
  useEffect(() => {
    setWorking(active);
    // (a change saved by itself is a new version: what the other tabs show is read again)
    if (was.current && !active) onChanged();
    was.current = active;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- told once when the work settles, not on every new callback
  }, [active]);

  const ask = async (prompt, replyTo) => {
    const out = await run(() =>
      api
        .post(`${base}/assist`, { prompt, branch, ...(auto ? { auto_apply: true } : {}), ...(replyTo ? { reply_to: replyTo } : {}) })
        .then(itemOf),
    );
    if (!out) return;
    setWords('');
    list.reload(true);
    if (out.proposal?.id) setOpened(out.proposal.id);
  };

  if (opened)
    return (
      <Detail
        key={opened}
        app={app}
        branch={branch}
        id={opened}
        writable={writable}
        onBack={() => setOpened(null)}
        onAnswer={ask}
        onSettled={(changed) => {
          list.reload(true);
          if (changed) onChanged();
        }}
      />
    );
  return (
    <>
      {writable && (
        <Panel title="Ask for a change" hint="Say it in your own words. You see the change before it is in your code.">
          <form
            className="ok-stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (words.trim().length > 1) ask(words.trim());
            }}
          >
            <textarea
              className="input"
              rows={4}
              aria-label="What to change"
              placeholder="Make the opening hours stand out on the home page"
              value={words}
              maxLength={4000}
              onChange={(e) => setWords(e.target.value)}
            />
            <div className="pd-bar">
              <Toggle checked={auto} onChange={setAuto} label="Save the change without asking me" />
              <span className="pd-push row">
                {prices?.change_cents > 0 && (
                  <span className="muted">
                    A change is about {cents(prices.change_cents)} in credits, a question about {cents(prices.question_cents)}
                  </span>
                )}
                <button type="submit" className="btn btn-primary" disabled={busy || words.trim().length < 2}>
                  <Icon name="send" /> Ask
                </button>
              </span>
            </div>
          </form>
        </Panel>
      )}
      <Panel title="Your requests" flush>
        <Load
          state={list}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="sparkles" title="Nothing asked yet">
              Ask a question about the product, or for a change to it.
            </Empty>
          }
        >
          {() => (
            <Rows
              items={rows.map((p) => ({
                id: p.id,
                icon: isWorking(p) ? 'loader-circle' : 'message-square-text',
                title: p.prompt,
                sub: [fmt.ago(p.created_at), p.branch].filter(Boolean).join(' · '),
                right: <Badge tone={isWorking(p) ? 'info' : TONE[p.stage] || 'muted'}>{wordOf(p)}</Badge>,
              }))}
              onOpen={(row) => setOpened(row.id)}
            />
          )}
        </Load>
      </Panel>
    </>
  );
}
