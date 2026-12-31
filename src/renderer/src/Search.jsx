/**
 * Search.jsx — what was said in the earlier conversations of every folder of the app, found by its words
 * (main/session-search.js), and the chats and conversations the person named, found by that name
 * (main/chat-marks.js). A find opens its folder with that conversation, to read again or to continue.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { ago } from './Sessions.jsx';

/** The words of a find, with the ones that were asked for marked. */
export function Marked({ text, words }) {
  const low = text.toLowerCase();
  const parts = [];
  let at = 0;
  while (at < text.length) {
    let next = -1;
    let length = 0;
    for (const word of words) {
      const found = word ? low.indexOf(word, at) : -1;
      if (found !== -1 && (next === -1 || found < next)) {
        next = found;
        length = word.length;
      }
    }
    if (next === -1) break;
    if (next > at) parts.push(text.slice(at, next));
    parts.push(<mark key={next}>{text.slice(next, next + length)}</mark>);
    at = next + length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/**
 * @param {{ workspaces: any[], allAgents: any[], onClose: () => void,
 *   onOpen: (hit: { workspaceId: string, agent: string, id: string }) => void }} props
 */
export default function Search({ workspaces, allAgents, onClose, onOpen }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null); // { hits, partial, looked }
  const [busy, setBusy] = useState(false);
  const asked = query.trim();
  const words = asked.toLowerCase().split(/\s+/).filter(Boolean);

  useEffect(() => {
    if (asked.length < 2) {
      setFound(null);
      return undefined;
    }
    let live = true;
    // a moment after the last letter, so a word is not looked for letter by letter
    const timer = setTimeout(() => {
      setBusy(true);
      // the chats and conversations named with these words stand first; then what was said
      const ids = workspaces.map((w) => w.id);
      Promise.all([call('chats:find', asked, ids).catch(() => []), call('sessions:search', asked, ids)])
        .then(([named, now]) => {
          if (!live) return;
          const byName = named.map((n) => ({
            workspaceId: n.workspaceId,
            agent: n.agent,
            id: n.id,
            at: n.at || null,
            title: n.name,
            who: 'name',
            words: n.name,
          }));
          setFound({ ...now, hits: [...byName, ...now.hits].filter((hit) => workspaces.some((w) => w.id === hit.workspaceId)) });
        })
        .catch(() => live && setFound({ hits: [], partial: false, looked: 0 }))
        .finally(() => live && setBusy(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [asked, workspaces]);

  const folder = (id) => workspaces.find((w) => w.id === id)?.title || 'A folder';
  const tool = (id) => allAgents.find((a) => a.id === id)?.name || id;
  return (
    <Dialog label="Find in earlier conversations" size="mid" onClose={onClose}>
      <h2>Find in earlier conversations</h2>
      <p className="muted">
        What you and your coding tools said, in every folder of this app. Read from the tools’ own records on this computer; nothing is sent
        anywhere.
      </p>
      <input
        className="input"
        type="search"
        autoFocus
        placeholder="Words that were said"
        aria-label="Words that were said"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="finds" role="list" aria-label="Finds">
        {asked.length < 2 ? (
          <p className="muted pad">Write a word or two.</p>
        ) : !found ? (
          <p className="muted pad">Looking…</p>
        ) : found.hits.length === 0 ? (
          <p className="muted pad">
            {found.partial
              ? 'Nothing found in the time this takes; the oldest conversations were not all read.'
              : `Nobody said that in the ${found.looked} conversation${found.looked === 1 ? '' : 's'} of these folders.`}
          </p>
        ) : (
          found.hits.map((hit, n) => (
            <button key={`${hit.agent}:${hit.id}:${n}`} type="button" role="listitem" className="find" onClick={() => onOpen(hit)}>
              <span className="find-title">{hit.title}</span>
              <span className="find-words">
                <strong>{hit.who === 'name' ? 'Named' : hit.who === 'you' ? 'You' : tool(hit.agent)}:</strong>{' '}
                <Marked text={hit.words} words={words} />
              </span>
              <span className="session-meta">
                {hit.who === 'name' && !hit.id
                  ? `${folder(hit.workspaceId)} · a folder of this computer`
                  : `${folder(hit.workspaceId)} · ${tool(hit.agent)}${hit.at ? ` · ${ago(hit.at)}` : ''}`}
              </span>
            </button>
          ))
        )}
        {found?.partial && found.hits.length > 0 && (
          <p className="muted pad">The oldest conversations were not all read: this took too long.</p>
        )}
      </div>
      <div className="row end">
        {busy && <Icon name="loader-circle" className="spin" />}
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
