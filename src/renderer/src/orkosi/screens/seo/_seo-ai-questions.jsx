/**
 * _seo-ai-questions.jsx — the questions of AI visibility: the answers to one (each assistant's words and the pages it
 * cites), and the inline form that adds more, typed one per line or pressed from the ones made of the keywords.
 *
 *   GET    /api/marketing/seo/ai/sites/:id/prompts/suggestions   questions made from the followed keywords
 *   POST   /api/marketing/seo/ai/sites/:id/prompts               `{ prompts: ['…'] }`
 *   GET    /api/marketing/seo/ai/sites/:id/prompts/:pid/runs     the answers themselves, with the pages they cite
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Badge, Field, Icon, Load, Modal, Out, Prose, Skeleton, fmt, useAct, useLoad } from '../../kit.jsx';
import { engineWords, offeredQuestions, parseQuestions } from './_seo-ai-model.js';

const MARKS = { chatgpt: 'openai', gemini: 'google', google_ai_overview: 'google', google_ai_mode: 'google', copilot: 'microsoft' };

/** An assistant by its mark and its name; one without a mark of its own shows its first letter. */
export const Engine = ({ id }) => (
  <span className="se-engine">
    <NetworkMark id={MARKS[id] || id} size={14} />
    {engineWords(id)}
  </span>
);

/** Whether one answer named the business or linked to it. */
const Said = ({ run }) =>
  run.cited ? <Badge tone="ok">Links to you</Badge> : run.mentioned ? <Badge tone="info">Names you</Badge> : <Badge>Not named</Badge>;

/** The last answers of one question, one short word per assistant. */
export const Latest = ({ latest }) => (
  <span className="se-inline">
    {latest.map((r) => (
      <Badge key={r.engine} tone={r.cited ? 'ok' : r.mentioned ? 'info' : 'muted'} status={r.engine}>
        {engineWords(r.engine)}: {r.cited ? 'linked' : r.mentioned ? 'named' : 'not named'}
      </Badge>
    ))}
  </span>
);

/** The answers to one question, newest first, as the assistants wrote them, and the pages they cite. */
export function Answers({ base, prompt, asking = false, onClose }) {
  const read = useLoad(() => api.get(`${base}/prompts/${prompt.id}/runs`, { limit: 20 }), [prompt.id]);
  return (
    <Modal title={prompt.prompt} hint="What each assistant answered." onClose={onClose} wide>
      <Load
        state={read}
        skeleton={<Skeleton lines={6} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <p className="muted" data-state="empty">
            {asking && prompt.is_active
              ? 'This question is being asked right now. The answers show here as they arrive.'
              : 'Not asked yet. Press Ask now above.'}
          </p>
        }
      >
        {(body) =>
          listOf(body).map((r, n) => (
            <div key={`${r.engine}-${r.run_date}-${n}`} className="se-issue">
              <div className="se-issue-head">
                <Engine id={r.engine} />
                <Said run={r} />
                <span className="muted">{fmt.date(r.run_date)}</span>
              </div>
              {r.answer ? <Prose text={r.answer} /> : <p className="muted">No text kept.</p>}
              {(r.citations || []).length > 0 && (
                <p className="se-cites">
                  <span className="muted">Cites </span>
                  {r.citations.slice(0, 8).map((c) => {
                    const url = typeof c === 'string' ? c : c.url;
                    const words = typeof c === 'string' ? c.replace(/^https?:\/\//, '') : c.title || c.domain || url;
                    return (
                      <Out key={url} href={url}>
                        {words}
                      </Out>
                    );
                  })}
                </p>
              )}
            </div>
          ))
        }
      </Load>
    </Modal>
  );
}

/**
 * More questions, added in place: typed one per line, or one press on a question made from the followed keywords.
 * `room`: how many more the website may watch (null: no limit known); with none left, the form says so.
 */
export function AddQuestions({ base, watched, room, onAdded }) {
  const [text, setText] = useState('');
  const { run, busy } = useAct();
  const ideas = useLoad(() => api.get(`${base}/prompts/suggestions`), [base]);
  const typed = parseQuestions(text);
  const offered = offeredQuestions(listOf(ideas.data), watched);
  const add = async (prompts) => {
    const words = prompts.length === 1 ? 'Question added.' : `${fmt.num(prompts.length)} questions added.`;
    if (!(await run(() => api.post(`${base}/prompts`, { prompts }), words))) return;
    setText('');
    ideas.reload(true);
    onAdded();
  };
  if (room !== null && room <= 0)
    return (
      <p className="se-add muted" data-state="full">
        This website watches as many questions as it can. Remove one to add another.
      </p>
    );
  return (
    <div className="se-add">
      <Field label="Add questions your customers would ask an AI assistant, one per line">
        <textarea
          className="input"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Where can I have brunch by the harbor?"
        />
      </Field>
      {offered.length > 0 && (
        <div className="se-choices">
          <span className="muted">
            <Icon name="sparkles" /> From your keywords:
          </span>
          {offered.slice(0, 4).map((q) => (
            <button key={q} type="button" className="btn btn-sm se-idea" disabled={busy} onClick={() => add([q])}>
              <Icon name="plus" /> {q}
            </button>
          ))}
        </div>
      )}
      <div className="se-add-foot">
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !typed.length} onClick={() => add(typed)}>
          <Icon name="plus" /> {typed.length > 1 ? `Add ${fmt.num(typed.length)} questions` : 'Add question'}
        </button>
      </div>
    </div>
  );
}
