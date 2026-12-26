/**
 * Needs.jsx — the tasks of the person's Orkosi products that wait for the person: listed in the Build place, and
 * answered here. A question is answered by one of its choices, in words, or both; work that waits for a yes is
 * approved or refused. The answer goes to Orkosi through the same door as in the web app, and what Orkosi says of it
 * is shown in Orkosi's own words.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { showPage } from './bus.js';
import { optionOf } from './chat-ask.js';

const KIND = {
  question: 'Asks you something',
  approval: 'Waits for your yes',
  credits: 'Waits for credits',
  budget: 'Held by a spending limit',
};

/** The tasks that wait, kept up to date: asked when the computer is connected, and told by the app after that. */
export function useNeeds(connected) {
  const [needs, setNeeds] = useState([]);
  const load = useCallback(
    () =>
      call('needs:list')
        .then((list) => setNeeds(Array.isArray(list) ? list : []))
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    if (!connected) {
      setNeeds([]);
      return undefined;
    }
    load();
    return desktop.on('needs:changed', (msg) => setNeeds(Array.isArray(msg?.needs) ? msg.needs : []));
  }, [connected, load]);
  return [needs, load];
}

/** The list in the side of the Build place. */
export function NeedsList({ needs, onOpen }) {
  if (!needs.length) return null;
  return (
    <>
      <h3 className="side-title">
        Waiting for you <span className="muted">{needs.length}</span>
      </h3>
      <ul className="list" aria-label="Tasks waiting for you">
        {needs.map((n) => (
          <li key={n.id}>
            <button type="button" className="ws-row need-row" onClick={() => onOpen(n.id)} title={n.question || n.title}>
              <Icon name={n.kind === 'question' ? 'message-square' : n.kind === 'approval' ? 'check' : 'clock'} />
              <span className="ws-text">
                <span className="task-title">{n.title}</span>
                <span className="task-meta">
                  {KIND[n.kind]}
                  {n.product ? ` · ${n.product}` : ''}
                </span>
              </span>
              <span className="dot dot-wait" title="Waits for you" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * One task that waits, and the person's answer to it.
 * @param {{ need: object, onClose: () => void, toast: (words: string, kind?: string) => void }} props
 */
export function NeedDialog({ need, onClose, toast }) {
  const [answer, setAnswer] = useState('');
  const [option, setOption] = useState(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(null);

  const send = async (decision) => {
    setBusy(true);
    setSaid(null);
    try {
      const got = await call('needs:decide', {
        taskId: need.id,
        decision,
        ...(decision === 'answer' ? { answer, option } : { note: answer }),
      });
      if (got.said) {
        setSaid(got.said); // why nothing moved, in Orkosi's own words: the window stays open on it
      } else {
        toast(
          decision === 'reject'
            ? 'The task was refused.'
            : got.moved
              ? 'Orkosi has your answer: the task goes on.'
              : 'Orkosi has your answer.',
          'ok',
        );
        onClose();
      }
    } catch (err) {
      setSaid(err.message);
    } finally {
      setBusy(false);
    }
  };

  const open = () => {
    showPage('tasks', { task: need.id });
    onClose();
  };
  const asks = need.kind === 'question';
  const yesNo = need.kind === 'approval';
  // a choice that asks for the person's words (free_text) is not sent without them
  const wantsWords = Boolean(option && need.options.find((o) => o.id === option)?.free_text);
  return (
    <Dialog
      label="A task waits for you"
      onClose={() => !busy && onClose()}
      onSubmit={(event) => {
        event.preventDefault();
        if (asks) send('answer');
      }}
    >
      <h2>{need.title}</h2>
      <p className="muted">
        {KIND[need.kind]}
        {need.product ? ` · ${need.product}` : ''} · task {need.id}
      </p>
      {need.question ? (
        <p className="need-question" aria-label="What the task asks">
          {need.question}
        </p>
      ) : (
        <p className="muted">
          {yesNo ? 'Orkosi waits for your yes before it goes on with this task.' : 'The task did not say what it waits for.'}
        </p>
      )}
      {need.kind === 'credits' && (
        <p className="muted">
          {need.credits ? `The workspace needs ${need.credits} more ${need.credits === 1 ? 'credit' : 'credits'}. ` : ''}
          It continues by itself once they are added; an answer does not move it.
        </p>
      )}
      {need.kind === 'budget' && (
        <p className="muted">It continues by itself once the spending limit allows it; an answer does not move it.</p>
      )}
      {asks && need.options.length > 0 && (
        <div className="need-options" role="radiogroup" aria-label="The choices">
          {need.options.map((o) => {
            const { shown, recommended } = optionOf(o);
            const rec = recommended || o.recommended === true;
            // the choice Orkosi would take is the one filled button, and says so in words; the others are quiet
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={option === o.id}
                className={`btn btn-sm need-option ${rec ? 'btn-primary is-recommended' : ''} ${option === o.id ? 'is-on' : ''}`}
                onClick={() => setOption(option === o.id ? null : o.id)}
                disabled={busy}
              >
                <span className="need-option-label">
                  {shown}
                  {rec && <span className="need-option-rec">Recommended</span>}
                </span>
                {o.description && <span className="need-option-more">{o.description}</span>}
              </button>
            );
          })}
        </div>
      )}
      {(asks || yesNo) && (
        <textarea
          className="input"
          rows={3}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder={
            asks
              ? wantsWords
                ? 'This choice asks for your words: say what you mean'
                : need.options.length
                  ? 'Add your own words, if you like'
                  : 'Your answer'
              : 'A note, if you like'
          }
          aria-label={asks ? 'Your answer' : 'A note'}
          maxLength={asks ? 4000 : 1000}
          disabled={busy}
        />
      )}
      {said && <p className="warn">{said}</p>}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={open} disabled={busy}>
          <Icon name="external-link" /> Open in Orkosi
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          {asks || yesNo ? 'Not now' : 'Close'}
        </button>
        {yesNo && (
          <>
            <button type="button" className="btn" onClick={() => send('reject')} disabled={busy}>
              Refuse
            </button>
            <button type="button" className="btn btn-primary" onClick={() => send('approve')} disabled={busy}>
              <Icon name={busy ? 'loader-circle' : 'check'} className={busy ? 'spin' : ''} /> Approve
            </button>
          </>
        )}
        {asks && (
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || (!option && !answer.trim()) || (wantsWords && !answer.trim())}
          >
            <Icon name={busy ? 'loader-circle' : 'send'} className={busy ? 'spin' : ''} /> Send the answer
          </button>
        )}
      </div>
    </Dialog>
  );
}
