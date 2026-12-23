/**
 * Board.jsx — all the work on this computer at a glance: every folder under what its coding tools are doing now
 * (they ask for you, they have finished, they work, they are at rest), with what each tool is on. A press opens the folder.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Dialog } from './Dialogs.jsx';

const COLUMNS = [
  ['asks', 'Ask for you'],
  ['done', 'Have finished'],
  ['working', 'At work'],
  ['rest', 'At rest'],
];

/** Where a folder stands, from its terminals: one that asks comes before one that finished, then one at work. */
export function placeOf(terms) {
  const tools = terms.filter((t) => t.running);
  if (tools.some((t) => t.activity === 'waiting' && t.why !== 'done')) return 'asks';
  if (tools.some((t) => t.activity === 'waiting')) return 'done';
  if (tools.some((t) => t.activity === 'working')) return 'working';
  return 'rest';
}

/**
 * @param {{ workspaces: any[], allAgents: any[], metaOf: (w: any) => string, needs?: any[], onNeed?: (taskId: number) => void, onClose: () => void,
 *   onOpen: (workspaceId: string, terminalId: string|null) => void }} props
 */
export default function Board({ workspaces, allAgents, metaOf, needs = [], onNeed = () => {}, onClose, onOpen }) {
  const [terms, setTerms] = useState(null);
  useEffect(() => {
    let live = true;
    let timer = null;
    const load = () =>
      call('term:list')
        .then((list) => live && setTerms(list))
        .catch(() => live && setTerms([]));
    // whatever a terminal says next, the board is read again a moment later
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 150);
    };
    load();
    const off = ['terminal:activity', 'terminal:exit', 'terminal:started', 'terminal:topic'].map((event) => desktop.on(event, soon));
    return () => {
      live = false;
      clearTimeout(timer);
      off.forEach((stop) => stop());
    };
  }, []);

  const tool = (t) => (t.kind === 'agent' ? allAgents.find((a) => a.id === t.agent)?.name || t.title : t.title);
  const cards = workspaces.map((w) => {
    const mine = (terms || []).filter((t) => t.workspaceId === w.id);
    return { w, mine: mine.filter((t) => t.running), place: placeOf(mine) };
  });
  return (
    <Dialog label="All the work on this computer" wide onClose={onClose}>
      <h2>All the work on this computer</h2>
      {terms === null ? (
        <p className="muted">Looking…</p>
      ) : (
        <div className="board">
          {COLUMNS.map(([place, words]) => {
            const here = cards.filter((c) => c.place === place);
            return (
              <section key={place} className={`board-column board-${place}`} aria-label={words}>
                <h3 className="side-title">
                  {words} <span className="muted">{here.length + (place === 'asks' ? needs.length : 0)}</span>
                </h3>
                {/* the tasks of the person's Orkosi products that wait for them ask too, wherever they are built */}
                {place === 'asks' &&
                  needs.map((n) => (
                    <button key={`need-${n.id}`} type="button" className="board-card board-need" onClick={() => onNeed(n.id)}>
                      <span className="task-title">{n.title}</span>
                      <span className="task-meta">In Orkosi{n.product ? ` · ${n.product}` : ''}</span>
                      <span className="board-tool">
                        <Icon name={n.kind === 'approval' ? 'check' : 'message-square'} />
                        <span>{n.question ? n.question.slice(0, 140) : 'Waits for you'}</span>
                      </span>
                    </button>
                  ))}
                {here.map(({ w, mine }) => {
                  const first = mine.find((t) => t.activity === 'waiting') || mine.find((t) => t.activity === 'working') || mine[0];
                  return (
                    <button key={w.id} type="button" className="board-card" onClick={() => onOpen(w.id, first?.id || null)}>
                      <span className="task-title">{w.title}</span>
                      <span className="task-meta">{metaOf(w)}</span>
                      {w.note && <span className="task-meta ws-note">{w.note}</span>}
                      {mine.map((t) => (
                        <span key={t.id} className="board-tool">
                          <Icon name={t.kind === 'agent' ? 'bot' : 'terminal'} />
                          <span>
                            {tool(t)}
                            {t.topic ? `: ${t.topic}` : ''}
                            {t.activity === 'waiting' && t.ask?.summary ? ` — asks: ${t.ask.summary}` : ''}
                          </span>
                        </span>
                      ))}
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
