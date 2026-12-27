/**
 * _task-board.jsx — the tasks as a board: one column for each state a person follows. A card is pressed to open it,
 * and dragged to Queued (it is built), Done or Stopped, the three moves the website allows by hand.
 */
import { useState } from 'react';
import { Badge, Meter, fmt } from '../../kit.jsx';
import { STATES, creditsFigure, stateOf, typeWord } from './_words.js';

/** What a card dropped on a column becomes, and what is asked first. */
const MOVES = {
  queued: {
    status: 'todo',
    ask: (t) => ({
      title: 'Put it in the queue?',
      body: `Orkosi starts on "${t.title}" when its turn comes, charged as usual.`,
      yes: 'Queue it',
    }),
  },
  done: {
    status: 'done',
    ask: (t) => ({ title: 'Mark it as done?', body: `Nothing more is built for "${t.title}".`, yes: 'Mark as done' }),
  },
  stopped: {
    status: 'cancelled',
    ask: (t) => ({ title: 'Cancel this task?', body: `The work on "${t.title}" stops here.`, yes: 'Cancel task', danger: true }),
  },
};
const columnOf = (t) => t.user_state || t.board_column || 'queued';

export function Board({ tasks, counts, canMove, onOpen, onMove }) {
  const [held, setHeld] = useState(null);
  const [over, setOver] = useState('');
  const drop = (column) => {
    const move = MOVES[column];
    const task = held;
    setHeld(null);
    setOver('');
    if (task && move && columnOf(task) !== column) onMove(task, move.status, move.ask(task));
  };
  return (
    <div className="hm-board">
      {STATES.map((s) => {
        const cards = tasks.filter((t) => columnOf(t) === s.id);
        const takes = Boolean(held && MOVES[s.id] && columnOf(held) !== s.id);
        return (
          <section
            key={s.id}
            aria-label={s.label}
            className={`hm-column ${takes ? 'is-open' : ''} ${takes && over === s.id ? 'is-over' : ''}`}
            onDragOver={(e) => {
              if (!takes) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setOver(s.id);
            }}
            onDrop={(e) => {
              if (!takes) return;
              e.preventDefault();
              drop(s.id);
            }}
          >
            <header>
              <Badge tone={s.tone}>{s.label}</Badge>
              <span className="muted">{fmt.num(counts[s.id] ?? cards.length)}</span>
            </header>
            {cards.map((t) => (
              <button
                key={t.id}
                type="button"
                className="hm-card"
                draggable={canMove}
                onDragStart={(e) => {
                  // Give the native drag a payload. Only the card held in this board can be moved.
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('application/x-orkosi-task', String(t.id));
                  setHeld(t);
                }}
                onDragEnd={() => setHeld(null)}
                onClick={() => onOpen(Number(t.id))}
              >
                <span className="hm-card-title">{t.title}</span>
                {stateOf(t).label !== s.label && <span className="hm-small">{stateOf(t).label}</span>}
                {s.id === 'running' && t.progress?.pct > 0 && <Meter value={t.progress.pct} of={100} tone="ok" />}
                <span className="muted hm-small">
                  {[`#${t.id}`, t.identity?.type_label || typeWord(t.output_type), t.cost?.credits > 0 && creditsFigure(t.cost.credits)]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
            ))}
            {cards.length === 0 && <p className="muted hm-small">Nothing here.</p>}
            {counts[s.id] > cards.length && cards.length > 0 && (
              <p className="muted hm-small">The latest {cards.length}. Search, or use the list, for the others.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
