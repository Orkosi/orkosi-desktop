/**
 * RowState.jsx — the mark at the start of a folder's row in the left bar: the tool that works in it, and how its
 * conversation stands. While the tool works a quiet ring turns in the mark's place; when it waits for the person a
 * clear mark stands there; finished, the tool's mark carries a small tick; a session that ended keeps the mark
 * with a small stop; a folder nobody works in has a quiet dot. The words are in the mark's title and label.
 * Motion follows the system's reduced-motion setting (RowState.css).
 */
import { Icon } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import './RowState.css';

export const STATE_WORDS = {
  working: 'Working',
  asks: 'Asks for you',
  done: 'Finished',
  ended: 'The session ended',
  idle: '',
};

/**
 * How a folder stands from the terminals and chats it has: `terms` are its own entries of the list of terminals
 * ({ activity, why, running }).
 * @returns {'working'|'asks'|'done'|'ended'|'idle'}
 */
export function stateOf(terms) {
  const mine = terms || [];
  if (mine.some((t) => t.activity === 'waiting' && t.why !== 'done')) return 'asks';
  if (mine.some((t) => t.activity === 'working')) return 'working';
  if (mine.some((t) => t.activity === 'waiting' && t.why === 'done')) return 'done';
  if (mine.length && mine.every((t) => t.running === false)) return 'ended';
  return 'idle';
}

/**
 * @param {{ state: 'working'|'asks'|'done'|'ended'|'idle', tool?: string|null }} props
 * `tool`: the coding tool of the folder (its mark stands in the slot; the state replaces it while it works or asks,
 * and sits on its corner once it finished or ended).
 */
export default function RowState({ state, tool = null }) {
  const words = STATE_WORDS[state] || '';
  const replaces = state === 'working' || state === 'asks';
  const badge = Boolean(tool) && !replaces;
  // (the classes `pulse` and `dot-wait` stay on the marks: what else reads the row knows them by those names)
  return (
    <span className={`ws-state is-${state}`} title={words || undefined}>
      {tool && !replaces && <ToolIcon tool={tool} size={14} plain={state !== 'done'} className="ws-tool" />}
      {state === 'working' && <span className="row-state is-working pulse" role="img" aria-label={words} title={words} />}
      {state === 'asks' && (
        <span className="row-state is-asks dot-wait" title={words}>
          <Icon name="circle-alert" size={14} label={words} />
        </span>
      )}
      {state === 'done' &&
        (badge ? (
          <span className="row-state is-done is-badge dot-wait" role="img" aria-label={words} title={words} />
        ) : (
          <span className="row-state is-done dot-wait" title={words}>
            <Icon name="check" size={14} label={words} />
          </span>
        ))}
      {state === 'ended' &&
        (badge ? (
          <span className="row-state is-ended is-badge" role="img" aria-label={words} title={words} />
        ) : (
          <span className="row-state is-ended" title={words}>
            <Icon name="circle-stop" size={13} label={words} />
          </span>
        ))}
      {state === 'idle' && !tool && <span className="dot dot-idle" />}
    </span>
  );
}
