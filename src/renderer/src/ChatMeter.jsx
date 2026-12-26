/**
 * ChatMeter.jsx — the small meter by the message box: how much of what the model can hold is in use (a ring, the
 * figures on hover) and what the conversation has cost so far, both from the coding tool's own figures only. A
 * figure the tool did not give is not drawn; nothing here is an estimate (chat-meter.js).
 */
import { Icon } from './icons.jsx';
import { contextWords, costWords } from './chat-meter.js';
import './ChatLoop.css';

/**
 * How full the conversation is, as the tool said it with its last answer.
 * @param {{ usage: { tokens: number, window: number|null, model?: string }|null }} props
 */
export function ContextRing({ usage }) {
  const got = contextWords(usage);
  if (!got) return null;
  const r = 6;
  const round = 2 * Math.PI * r;
  return (
    <span
      className={`chat-ring ${got.tone ? `is-${got.tone}` : ''}`}
      role="img"
      aria-label={got.words}
      title={usage.model ? `${got.words} · ${usage.model}` : got.words}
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
          strokeDasharray={`${(got.share * round).toFixed(2)} ${round.toFixed(2)}`}
          transform="rotate(-90 9 9)"
        />
      </svg>
    </span>
  );
}

/**
 * What the conversation has cost, as the tool reports it (Claude Code says it at the end of each turn, for the
 * run of its program). Nothing when the tool gives no figure.
 * @param {{ usage: { cost?: number|null }|null, toolName: string }} props
 */
export function ChatCost({ usage, toolName }) {
  const words = costWords(usage?.cost);
  if (words === null) return null;
  return (
    <span className="chat-chip chat-cost" title={`Cost reported by ${toolName} for this run. Actual charges are unavailable.`}>
      <Icon name="coins" size={12} /> Reported {words} so far
    </span>
  );
}
