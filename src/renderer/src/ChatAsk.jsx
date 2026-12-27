/**
 * ChatAsk.jsx — what a chat of the app asks leave for: a tool to use (allow once or refuse), a question with
 * choices, or a plan to agree to. Answered here; nothing of it is in a terminal.
 *
 * The question card: one question at a time ("1 of 3", with a way back), the tool's short header as a quiet chip,
 * each choice a row with its words and what they mean under them. The choice the tool recommends (its label ends
 * in "(Recommended)": a convention of the tool, not a field) is shown without that tail, says "Recommended" in
 * words, has the focus when the card appears, and Enter takes it. The keys 1 to 9 take a choice. A choice of one
 * answers at once (the last question sends); choices of several are checkboxes with one "Send". The person's own
 * words and "Skip the question" stay. What the tool gets is exactly what it asked for: its own labels, keyed by
 * the question's words (chat-ask.js). The words of a choice come from a model: drawn as plain text only.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { Rich } from './ChatRows.jsx';
import { answerOf, answersOf, optionAtKey, questionsOf } from './chat-ask.js';

const SKIPPED = 'The person did not answer the question.';

/** @param {{ ask: any, toolName: string, onAnswer: (allow: boolean, more?: any) => void }} props */
export default function DirectAsk({ ask, toolName, onAnswer }) {
  const [words, setWords] = useState('');
  if (ask.questions) return <Questions ask={ask} onAnswer={onAnswer} />;
  if (ask.plan) {
    return (
      <div className="chat-ask-box" role="group" aria-label={`${toolName} proposes a plan`}>
        <p className="chat-question-words">{toolName} proposes this plan and waits for your word before it changes anything:</p>
        <div className="chat-plan">
          <Rich text={ask.plan} />
        </div>
        <input
          className="input"
          aria-label="What to change in the plan"
          placeholder="What to change in the plan (when you want it to keep planning)"
          value={words}
          onChange={(event) => setWords(event.target.value)}
        />
        <div className="row">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onAnswer(true)}>
            Go ahead
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAnswer(false, { words: words.trim() || 'The person wants the plan changed before anything is done.' })}
          >
            Keep planning
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="notice notice-warn chat-ask">
      <Icon name="circle-alert" />
      <span>
        {toolName} asks to use <strong>{ask.tool}</strong>
        {ask.summary ? (
          <>
            : <code>{ask.summary}</code>
          </>
        ) : null}
      </span>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => onAnswer(true)}>
        Allow once
      </button>
      <button type="button" className="btn btn-sm" onClick={() => onAnswer(false)}>
        Refuse
      </button>
    </div>
  );
}

/** The question card. */
function Questions({ ask, onAnswer }) {
  const questions = questionsOf(ask);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState({}); // by question: the labels chosen, as the tool wrote them
  const [typed, setTyped] = useState({}); // by question: the person's own words
  const box = useRef(null);
  const sent = useRef(false);
  const q = questions[Math.min(at, questions.length - 1)];
  const last = at >= questions.length - 1;
  const mine = picked[q.question] || [];
  const own = typed[q.question] || '';
  const answered = Boolean(answerOf(mine, own));

  // the recommended choice has the focus when a question appears; without one, the card itself (so the keys work)
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const rec = el.querySelector('button.chat-option.is-recommended, .chat-option.is-recommended input');
    (rec || el).focus({ preventScroll: true });
  }, [at, ask.requestId]);

  const send = (nextPicked = picked, nextTyped = typed) => {
    if (sent.current) return;
    sent.current = true;
    onAnswer(true, { answers: answersOf(questions, nextPicked, nextTyped) });
  };
  /** On with the next question, or the answer when this was the last one. */
  const forward = (nextPicked = picked, nextTyped = typed) => (last ? send(nextPicked, nextTyped) : setAt(at + 1));
  const choose = (label) => {
    if (q.multi) {
      setPicked((p) => {
        const had = p[q.question] || [];
        return { ...p, [q.question]: had.includes(label) ? had.filter((l) => l !== label) : [...had, label] };
      });
      return;
    }
    const next = { ...picked, [q.question]: [label] };
    setPicked(next);
    forward(next, typed);
  };
  const onKey = (event) => {
    // (a number written in the box of the person's own words is a number, not a choice)
    if (event.target.matches('input:not([type=checkbox]), textarea')) return;
    const i = optionAtKey(event.key, q.options.length);
    if (i === null) return;
    event.preventDefault();
    choose(q.options[i].label);
  };
  const several = questions.length > 1;
  const headId = `ask-${ask.requestId || 'q'}-${at}`;
  return (
    <div className="chat-ask-box chat-card" role="group" aria-labelledby={headId} tabIndex={-1} ref={box} onKeyDown={onKey}>
      <div className="chat-card-top">
        {q.header && <span className="chip chat-card-chip">{q.header}</span>}
        {several && (
          <span className="chat-card-count" aria-label={`Question ${at + 1} of ${questions.length}`}>
            {at + 1} of {questions.length}
          </span>
        )}
      </div>
      <p className="chat-question-words" id={headId}>
        {q.question}
      </p>
      <div className={`chat-options ${q.multi ? 'is-multi' : ''}`} role="group" aria-label={q.multi ? 'Choose any' : 'Choose one'}>
        {q.options.map((o, i) => {
          const on = mine.includes(o.label);
          const body = (
            <>
              <span className="chat-option-key" aria-hidden="true">
                {i < 9 ? i + 1 : ''}
              </span>
              <span className="chat-option-body">
                <span className="chat-option-label">
                  {o.shown}
                  {o.recommended && <span className="chat-option-rec">Recommended</span>}
                </span>
                {o.description && <span className="chat-option-more">{o.description}</span>}
              </span>
            </>
          );
          const cls = `chat-option ${on ? 'is-on' : ''} ${o.recommended ? 'is-recommended' : ''}`;
          return q.multi ? (
            <label key={o.label} className={cls}>
              <input
                type="checkbox"
                className="chat-option-box"
                checked={on}
                onChange={() => choose(o.label)}
                onKeyDown={(event) => {
                  // Enter takes the choice the focus is on, as it does on a choice of one (Space does too, as any box)
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  choose(o.label);
                }}
              />
              {body}
            </label>
          ) : (
            <button key={o.label} type="button" className={cls} aria-pressed={on} onClick={() => choose(o.label)}>
              {body}
            </button>
          );
        })}
      </div>
      <input
        className="input chat-option-other"
        aria-label={`Another answer to: ${q.question}`}
        placeholder={q.multi ? 'Or add an answer of your own' : 'Or write another answer'}
        value={own}
        onChange={(event) => setTyped((t) => ({ ...t, [q.question]: event.target.value }))}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !answered) return;
          event.preventDefault();
          forward();
        }}
      />
      <div className="row chat-card-foot">
        {at > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => setAt(at - 1)}>
            <Icon name="arrow-left" size={12} /> Back
          </button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onAnswer(false, { words: SKIPPED })}>
          Skip the question
        </button>
        <span className="grow" />
        <button type="button" className="btn btn-primary btn-sm" disabled={!answered} onClick={() => forward()}>
          {last ? 'Send' : 'Next'}
          {!last && <Icon name="arrow-right" size={12} />}
        </button>
      </div>
    </div>
  );
}
