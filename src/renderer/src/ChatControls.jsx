/**
 * ChatControls.jsx — what is chosen in the message box of a conversation with the person's own coding tool: how much
 * the tool asks before it acts (a menu, with full access behind a second yes), the model with how hard it thinks (the
 * models and levels the tool itself names) and a ring that says how much of the conversation the tool still holds.
 * Nothing here is decided by the app: every choice is the person's, and each is told to their own tool.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { Dialog } from './Dialogs.jsx';

/** How much the tool asks before it acts (main/direct-chat.js MODES), in the person's words. */
export const MODES = [
  ['ask', 'Ask for approval', 'Asks before it changes a file or runs a command', 'shield'],
  ['edits', 'Accept edits', 'Changes files without asking; still asks before a command', 'shield-check'],
  ['auto', 'Approve for me', "Claude Code's own judgment of what is safe to do without asking", 'shield-check'],
  ['plan', 'Plan only', 'Reads and proposes a plan; changes nothing until you agree', 'list-todo'],
  ['full', 'Full access', 'Never asks before it changes a file or runs a command', 'shield-alert'],
];
const modeOf = (value) => MODES.find((m) => m[0] === value) || MODES[0];

/** A menu closes on a press outside it and on Escape. */
function useAway(open, wrap, setOpen) {
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => !wrap.current?.contains(event.target) && setOpen(false);
    const key = (event) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    return () => (window.removeEventListener('mousedown', away), window.removeEventListener('keydown', key));
  }, [open, wrap, setOpen]);
}

/**
 * The mode of a conversation: a button that says it, and the menu to choose another. Full access is never chosen by
 * one press: the person is told what it means and says yes to it, for this conversation only.
 * @param {{ mode: string, toolName: string, onChoose: (mode: string) => void }} props
 */
export function ModeMenu({ mode, toolName, onChoose }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const wrap = useRef(null);
  const now = modeOf(mode);
  useAway(open, wrap, setOpen);
  const choose = (value) => {
    setOpen(false);
    if (value === now[0]) return;
    if (value === 'full') setAsking(true);
    else onChoose(value);
  };
  return (
    <span className="menu-wrap chat-mode-wrap" ref={wrap}>
      <button
        type="button"
        className={`chat-mode ${now[0] === 'full' ? 'is-full' : ''}`}
        aria-label="How much it asks before it acts"
        aria-haspopup="menu"
        aria-expanded={open}
        data-mode={now[0]}
        title={`${now[1]}: ${now[2]}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={now[3]} size={14} />
        {now[0] !== 'ask' && <span className="chat-mode-words">{now[1]}</span>}
      </button>
      {open && (
        <div className="menu is-up chat-mode-menu" role="menu" aria-label="How much it asks before it acts">
          {MODES.map(([value, words, hint, icon]) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={value === now[0]}
              data-mode={value}
              className={value === 'full' ? 'is-full' : ''}
              title={hint}
              onClick={() => choose(value)}
            >
              <Icon name={icon} size={14} />
              <span className="chat-mode-line">
                <span>{words}</span>
                <small>{hint}</small>
              </span>
              {value === now[0] && <Icon name="check" size={13} />}
            </button>
          ))}
        </div>
      )}
      {asking && (
        <Dialog
          label="Full access"
          onClose={() => setAsking(false)}
          onSubmit={(event) => {
            event.preventDefault();
            setAsking(false);
            onChoose('full');
          }}
        >
          <h2>Give {toolName} full access in this conversation?</h2>
          <p className="muted">
            {toolName} will change files and run commands in this folder without asking you first, until you choose another mode here. It
            can also reach whatever your account on this computer can reach.
          </p>
          <p className="muted">It holds for this conversation only. Use it in a folder you trust.</p>
          <div className="row end">
            <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-warn">
              <Icon name="shield-alert" /> Give full access
            </button>
          </div>
        </Dialog>
      )}
    </span>
  );
}

const EFFORT_WORDS = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
const effortWords = (value) => EFFORT_WORDS[value] || `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;

/**
 * The model that answers and how hard it thinks, as one quiet button beside the arrow ("Fable 5.2 High") and one menu:
 * the models are the ones the tool itself said it offers as it started, the levels the ones it names for the model in
 * use, with the tool's own choice first.
 * @param {{ models: { value: string, name: string, about?: string }[], model: string, efforts?: string[],
 *   effort: string|null, toolName: string, onModel: (model: string) => void, onEffort: (effort: string|null) => void }} props
 */
export function ModelMenu({ models, model, efforts, effort, toolName, onModel, onEffort }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  useAway(open, wrap, setOpen);
  const now = models.find((m) => m.value === model) || models[0];
  const levels = efforts || [];
  const level = levels.includes(effort) ? effort : null;
  const row = (key, checked, words, hint, onClick, data) => (
    <button key={key} type="button" role="menuitemradio" aria-checked={checked} title={hint || undefined} onClick={onClick} {...data}>
      <span className="chat-mode-line">
        <span>{words}</span>
        {hint && <small>{hint}</small>}
      </span>
      {checked && <Icon name="check" size={13} />}
    </button>
  );
  return (
    <span className="menu-wrap chat-model-wrap" ref={wrap}>
      <button
        type="button"
        className="chat-model"
        aria-label="Model"
        aria-haspopup="menu"
        aria-expanded={open}
        data-model={now.value}
        data-effort={level || ''}
        title={now.about || `The model ${toolName} answers with`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="chat-model-name">{now.name}</span>
        {level && <span className="chat-model-effort">{effortWords(level)}</span>}
        <Icon name="chevron-down" size={12} />
      </button>
      {open && (
        <div className="menu is-up is-end chat-model-menu" role="menu" aria-label="Model">
          <div className="menu-label">Model</div>
          {models.map((m) =>
            row(
              m.value,
              m.value === now.value,
              m.name,
              m.about,
              () => {
                setOpen(false);
                if (m.value !== now.value) onModel(m.value);
              },
              { 'data-model': m.value },
            ),
          )}
          {levels.length > 0 && (
            <>
              <div className="menu-label">Effort</div>
              {[null, ...levels].map((value) =>
                row(
                  value || 'own',
                  value === level,
                  value ? effortWords(value) : 'Default',
                  value ? null : `The effort ${toolName} uses by itself`,
                  () => {
                    setOpen(false);
                    if (value !== level) onEffort(value);
                  },
                  { 'data-effort': value || '' },
                ),
              )}
            </>
          )}
        </div>
      )}
    </span>
  );
}

/** 45200 → "45k". */
export const short = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/**
 * How much of what the tool can hold of a conversation is in use, as the tool said it with its last answer.
 * @param {{ usage: { tokens: number, window: number|null, model?: string }|null }} props
 */
export function ContextRing({ usage }) {
  if (!usage?.window || !(usage.tokens >= 0)) return null;
  const share = Math.max(0, Math.min(1, usage.tokens / usage.window));
  const percent = Math.round(share * 100);
  const r = 6;
  const round = 2 * Math.PI * r;
  const words = `${percent}% of what the tool can hold is in use (${short(usage.tokens)} of ${short(usage.window)} tokens)`;
  return (
    <span
      className={`chat-ring ${percent >= 90 ? 'is-full' : percent >= 70 ? 'is-high' : ''}`}
      role="img"
      aria-label={words}
      title={usage.model ? `${words} · ${usage.model}` : words}
    >
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <circle className="chat-ring-all" cx="9" cy="9" r={r} fill="none" strokeWidth="2.4" />
        <circle
          className="chat-ring-used"
          cx="9"
          cy="9"
          r={r}
          fill="none"
          strokeWidth="2.4"
          strokeDasharray={`${(share * round).toFixed(2)} ${round.toFixed(2)}`}
          transform="rotate(-90 9 9)"
        />
      </svg>
    </span>
  );
}
