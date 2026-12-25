/**
 * ChatAsk.jsx — what a chat of the app asks leave for: a tool to use (allow once or refuse), a question with
 * choices, or a plan to agree to. Answered here; nothing of it is in a terminal.
 */
import { useState } from 'react';
import { Icon } from './icons.jsx';
import { Rich } from './ChatRows.jsx';

/** @param {{ ask: any, toolName: string, onAnswer: (allow: boolean, more?: any) => void }} props */
export default function DirectAsk({ ask, toolName, onAnswer }) {
  const [chosen, setChosen] = useState({});
  const [other, setOther] = useState({});
  const [words, setWords] = useState('');
  if (ask.questions) {
    const valueOf = (q) => {
      const typed = (other[q.question] || '').trim();
      const picked = chosen[q.question] || [];
      return [...picked, ...(typed ? [typed] : [])].join(', ');
    };
    const ready = ask.questions.every((q) => valueOf(q));
    const pick = (q, label) =>
      setChosen((c) => {
        const had = c[q.question] || [];
        const next = q.multi ? (had.includes(label) ? had.filter((l) => l !== label) : [...had, label]) : [label];
        return { ...c, [q.question]: next };
      });
    return (
      <div className="chat-ask-box" role="group" aria-label={`${toolName} asks`}>
        {ask.questions.map((q) => (
          <div key={q.question} className="chat-question">
            <p className="chat-question-words">{q.question}</p>
            <div className="chat-choices">
              {q.options.map((o) => (
                <button
                  key={o.label}
                  type="button"
                  className={`chat-choice ${(chosen[q.question] || []).includes(o.label) ? 'is-on' : ''}`}
                  aria-pressed={(chosen[q.question] || []).includes(o.label)}
                  title={o.description || undefined}
                  onClick={() => pick(q, o.label)}
                >
                  <span>{o.label}</span>
                  {o.description && <span className="chat-choice-more">{o.description}</span>}
                </button>
              ))}
            </div>
            <input
              className="input"
              aria-label={`Another answer to: ${q.question}`}
              placeholder="Or write another answer"
              value={other[q.question] || ''}
              onChange={(event) => setOther((o) => ({ ...o, [q.question]: event.target.value }))}
            />
          </div>
        ))}
        <div className="row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!ready}
            onClick={() => onAnswer(true, { answers: Object.fromEntries(ask.questions.map((q) => [q.question, valueOf(q)])) })}
          >
            Answer
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAnswer(false, { words: 'The person did not answer the question.' })}
          >
            Skip the question
          </button>
        </div>
      </div>
    );
  }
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
