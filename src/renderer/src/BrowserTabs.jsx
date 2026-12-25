/**
 * BrowserTabs.jsx — the pages of the browser pane in the tab line of a folder, and the hook that holds the pane's
 * state for Workspace.jsx: which pages the folder has (the main process owns them, browser-pane.js), the one in
 * front, whether the pane stands in front of the terminals or beside them, and what the Build menu asks of it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import BrowserPane from './BrowserPane.jsx';
import { fromKept, tabWords } from './browser-view.js';

const keyOf = (workspaceId) => `orkosi.browser.${workspaceId}`;
const read = (workspaceId) => {
  try {
    return fromKept(JSON.parse(localStorage.getItem(keyOf(workspaceId)) || 'null'));
  } catch {
    return fromKept(null);
  }
};

/**
 * @param {{ workspaceId: string, active: boolean, inFront: string|null, session: { id: string, chat: boolean, name: string }|null,
 *   covered: boolean, toast: Function, onShowSession?: (id: string) => void }} props
 *   `inFront`: the terminal in front (a change of it puts the pane behind the terminals); `session`: the coding
 *   tool a picture or a chosen part of a page goes to; `covered`: a file pane lies over the terminals
 */
export function useBrowserPane({ workspaceId, active, inFront, session, covered, toast, onShowSession = () => {} }) {
  const kept = useMemo(() => read(workspaceId), [workspaceId]);
  const [pages, setPages] = useState(null); // null: not asked yet
  const [front, setFront] = useState(kept.front);
  const [shown, setShown] = useState(kept.shown);
  const [beside, setBeside] = useState(kept.beside);
  const [addressAsked, setAddressAsked] = useState(0);
  useEffect(() => {
    let live = true;
    call('browser:list', workspaceId)
      .then((list) => {
        if (!live) return;
        setPages(list);
        if (!list.length) setShown(false);
      })
      .catch(() => live && setPages([]));
    const off = desktop.on('browser:pages', (msg) => {
      if (msg.workspaceId !== workspaceId) return;
      setPages(msg.pages);
      if (!msg.pages.length) setShown(false);
      // a page the main process just opened (a port, a link in a terminal): it comes to the front, and so does the pane
      if (msg.opened && msg.front) {
        setFront(msg.front);
        setShown(true);
      }
    });
    return () => {
      live = false;
      off();
    };
  }, [workspaceId]);
  const list = pages || [];
  const page = list.find((p) => p.id === front) || list[list.length - 1] || null;
  useEffect(() => {
    if (page && page.id !== front) setFront(page.id);
  }, [page, front]);
  useEffect(() => {
    localStorage.setItem(keyOf(workspaceId), JSON.stringify({ front, shown, beside }));
  }, [workspaceId, front, shown, beside]);

  // a terminal brought to the front (its tab pressed, a new one started) puts the pane behind the terminals
  const was = useRef(inFront);
  useEffect(() => {
    if (was.current !== inFront) setShown(false);
    was.current = inFront;
  }, [inFront]);
  useEffect(() => {
    const press = (event) => {
      if (event.target.closest?.('.tabs .tab-main:not(.browser-tab-main)')) setShown(false);
    };
    document.addEventListener('click', press, true);
    return () => document.removeEventListener('click', press, true);
  }, []);

  const show = useCallback((id) => {
    setFront(id);
    setShown(true);
  }, []);
  const close = useCallback(
    (id) => {
      call('browser:act', { id, action: 'close' }).catch((err) => toast(err.message));
    },
    [toast],
  );
  const open = useCallback(
    (url) =>
      call('browser:open', { workspaceId, url })
        .then((made) => made && show(made.id))
        .catch((err) => toast(err.message)),
    [workspaceId, show, toast],
  );
  const toggleBeside = useCallback(() => setBeside((b) => !b), []);
  const leave = useCallback(() => {
    setShown(false);
    setBeside(false);
  }, []);

  // the Build menu: the pane, its address line
  useEffect(() => {
    if (!active) return undefined;
    return desktop.on('menu:action', (action) => {
      if (action === 'browser') {
        if (beside && list.length) leave();
        else setShown((s) => !s);
        if (!list.length) setAddressAsked((n) => n + 1);
      } else if (action === 'address') {
        setShown(true);
        setAddressAsked((n) => n + 1);
      }
    });
  }, [active, list.length, beside, leave]);
  // Cmd/Ctrl+L pressed inside the page itself
  useEffect(
    () =>
      desktop.on('browser:key', (msg) => {
        if (msg.key === 'address' && page && msg.id === page.id) setAddressAsked((n) => n + 1);
      }),
    [page],
  );

  const drawn = (shown || beside) && (page || shown);
  return {
    pages: list,
    page,
    shown,
    beside,
    drawn: Boolean(drawn),
    show,
    open,
    /** The class the terminals' room takes when the pane stands beside them. */
    className: drawn && beside ? 'has-browser-beside' : '',
    tabs: list.length ? <BrowserTabs pages={list} front={page?.id || null} on={Boolean(drawn)} onShow={show} onClose={close} /> : null,
    button: (
      <button
        type="button"
        className={`icon-btn ${drawn ? 'is-on' : ''}`}
        aria-label="Browser pane"
        aria-pressed={Boolean(drawn)}
        title={drawn ? 'Back to the terminals' : 'A page of your work: a server of this folder, documentation'}
        onClick={() => (drawn ? leave() : (setShown(true), !list.length && setAddressAsked((n) => n + 1)))}
      >
        <Icon name="globe" />
        <span className="tool-words">Browser</span>
      </button>
    ),
    pane: drawn ? (
      <BrowserPane
        workspaceId={workspaceId}
        page={page}
        beside={beside}
        session={session}
        covered={covered || !active}
        addressAsked={addressAsked}
        toast={toast}
        onOpen={open}
        onClose={close}
        onBeside={toggleBeside}
        onLeave={leave}
        onShowSession={onShowSession}
      />
    ) : null,
  };
}

/** The pages of the pane as tabs, after the terminals'. */
export function BrowserTabs({ pages, front, on, onShow, onClose }) {
  return pages.map((p) => (
    <div key={p.id} className={`tab browser-tab ${on && p.id === front ? 'is-active' : ''}`}>
      <button
        type="button"
        role="tab"
        aria-selected={on && p.id === front}
        className="tab-main browser-tab-main"
        title={p.url}
        onClick={() => onShow(p.id)}
      >
        <Icon name="globe" />
        <span className="tab-words">{tabWords(p)}</span>
        {p.loading && <span className="pulse" title="Loading" />}
        {!p.loading && p.problems.length > 0 && (
          <span className="dot" title={`${p.problems.length} ${p.problems.length === 1 ? 'problem' : 'problems'} on this page`} />
        )}
      </button>
      <button type="button" className="tab-x" aria-label={`Close ${tabWords(p)}`} onClick={() => onClose(p.id)}>
        <Icon name="x" size={12} />
      </button>
    </div>
  ));
}
