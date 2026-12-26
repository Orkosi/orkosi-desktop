/**
 * RowState.jsx — the mark at the start of a folder's row in the left bar that says how its conversation stands:
 * a quiet animation while the tool works, a clear mark when it waits for the person, a tick when it finished, a
 * stop mark when its session ended, a dot when nothing is going on. The words are in the mark's title and label.
 * Motion follows the system's reduced-motion setting (RowState.css).
 */
import { Icon } from './icons.jsx';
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

/** @param {{ state: 'working'|'asks'|'done'|'ended'|'idle' }} props */
export default function RowState({ state }) {
  const words = STATE_WORDS[state] || '';
  // (the classes `pulse` and `dot-wait` stay on the marks: what else reads the row knows them by those names)
  if (state === 'working') return <span className="row-state is-working pulse" role="img" aria-label={words} title={words} />;
  if (state === 'asks')
    return (
      <span className="row-state is-asks dot-wait" title={words}>
        <Icon name="circle-alert" size={13} label={words} />
      </span>
    );
  if (state === 'done')
    return (
      <span className="row-state is-done dot-wait" title={words}>
        <Icon name="check" size={13} label={words} />
      </span>
    );
  if (state === 'ended')
    return (
      <span className="row-state is-ended" title={words}>
        <Icon name="circle-stop" size={12} label={words} />
      </span>
    );
  return <span className="dot dot-idle" />;
}
