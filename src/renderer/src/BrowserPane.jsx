import { useEffect, useRef, useState } from 'react';
import { call, desktop } from './desktop.js';
import { COVERS, roomFor, sameRoom, lineWords } from './browser-view.js';
import { insertInChat } from './browser-bus.js';
import { Icon } from './icons.jsx';
import './workspace-tools.css';

// Electron draws the page in a separate native view. Hide it while a menu or dialog covers the workspace.
// (also the page editor's: orkosi/screens/product/_visual.jsx draws a product's page the same way)
export function usePageBounds(id, covered) {
  const host = useRef(null);
  useEffect(() => {
    if (!id || covered) return undefined;
    let last = null,
      frame;
    const sync = () => {
      const rect = roomFor(host.current?.getBoundingClientRect(), {
        covered: Boolean(document.querySelector(COVERS)),
        toasts: document.querySelector('.toasts')?.getBoundingClientRect(),
      });
      if (!sameRoom(rect, last)) {
        desktop.send('browser:bounds', { id, rect });
        last = rect;
      }
      frame = requestAnimationFrame(sync);
    };
    sync();
    return () => {
      cancelAnimationFrame(frame);
      desktop.send('browser:bounds', { id, rect: null });
    };
  }, [id, covered]);
  return host;
}

export default function BrowserPane({ page, session, beside, covered, addressAsked, toast, onOpen, onBeside, onLeave, onShowSession }) {
  const id = page?.id;
  const host = usePageBounds(id, covered);
  const [address, setAddress] = useState('');
  const input = useRef(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    setAddress(page?.url || '');
    setAdding(false);
    setError('');
  }, [id, page?.url]);
  useEffect(() => {
    if (addressAsked) input.current?.select();
  }, [addressAsked]);
  const act = (action) => call('browser:act', { id, action }).catch((e) => toast(e.message));
  const go = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (!id || adding) await onOpen(address);
      else await call('browser:go', { id, address });
    } catch (err) {
      setError(err.message);
    }
  };
  const share = async (kind) => {
    setSending(true);
    try {
      const opts = { id, session: session.id, chat: true };
      const words =
        kind === 'point'
          ? (await call('browser:point', opts))?.text
          : kind === 'picture'
            ? 'Screenshot of ' + page.url + ' "' + (await call('browser:picture', opts)) + '"'
            : await call('browser:problems', opts);
      if (words) {
        insertInChat(session.id, words);
        onShowSession(session.id);
        onLeave();
      }
    } catch (err) {
      toast(err.message);
    } finally {
      setSending(false);
    }
  };
  const ask = page?.asks[0];
  return (
    <section className="browser-pane" aria-label="Browser">
      <form className="workspace-strip" onSubmit={go}>
        <button type="button" className="icon-btn" disabled={!page?.canBack} aria-label="Back" onClick={() => act('back')}>
          <Icon name="arrow-left" />
        </button>
        <button type="button" className="icon-btn" disabled={!page?.canForward} aria-label="Forward" onClick={() => act('forward')}>
          <Icon name="arrow-right" />
        </button>
        <button type="button" className="icon-btn" disabled={!page} aria-label="Reload" onClick={() => act('reload')}>
          <Icon name="refresh-cw" />
        </button>
        <input
          className="input"
          ref={input}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          aria-label="Page address"
          placeholder="Web address or local port"
        />
        <button className="btn btn-sm" disabled={!address.trim()}>
          Go
        </button>
        <button
          className="icon-btn"
          type="button"
          aria-label="New page"
          onClick={() => {
            setAdding(true);
            setAddress('');
            input.current.focus();
          }}
        >
          <Icon name="plus" />
        </button>
        <button className="icon-btn" type="button" aria-label="Show beside the chat" aria-pressed={beside} onClick={onBeside}>
          <Icon name="panel-right" />
        </button>
        <button className="icon-btn" type="button" aria-label="Hide browser" onClick={onLeave}>
          <Icon name="x" />
        </button>
      </form>
      {page && (
        <div className="workspace-strip">
          <span className="muted">{session?.chat ? 'Add to chat' : 'Open a chat to share'}</span>
          {['picture', 'point', 'errors'].map((kind, i) => (
            <button
              key={kind}
              className="btn btn-sm"
              disabled={!session?.chat || sending || (i === 2 && !page.problems.length)}
              onClick={() => share(kind)}
            >
              {['Screenshot', 'Pick element', 'Errors (' + page.problems.length + ')'][i]}
            </button>
          ))}
          <button className="btn btn-sm" onClick={() => act('window')}>
            Separate window
          </button>
        </div>
      )}
      {ask && (
        <div className="workspace-strip">
          <span>{ask.words}</span>
          {[false, true].map((yes) => (
            <button
              className="btn btn-sm"
              key={String(yes)}
              onClick={() => call('browser:answer', { ask: ask.id, yes }).catch((err) => toast(err.message))}
            >
              {yes ? ask.yes : ask.no}
            </button>
          ))}
        </div>
      )}
      {(error || page?.said || page?.waiting || page?.failed) && (
        <p className="pad" role="status">
          {error || lineWords(page) || page.failed?.words}
        </p>
      )}
      <div className="page-host" ref={host}>
        {!page && (
          <div className="empty">
            <Icon name="globe" size={28} />
            <h2>Preview your work</h2>
            <p className="muted">Enter a local port or a web address above.</p>
          </div>
        )}
      </div>
    </section>
  );
}
