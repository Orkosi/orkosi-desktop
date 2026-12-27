/**
 * TerminalView.jsx — draws one terminal of the app (main/terminals.js holds the real one). Keys go to the process,
 * its output comes back; a terminal drawn again (another tab, a reloaded window) first replays what was kept.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { createLinkProvider, hoverWords } from './terminal-links.js';
import { openFileAt } from './browser-bus.js';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebglAddon } from '@xterm/addon-webgl';
import { SearchAddon } from '@xterm/addon-search';
import { call, desktop } from './desktop.js';
import TerminalFind, { isFindKeys, readFindKeys } from './TerminalFind.jsx';

// What every terminal shows, as text: the screen is drawn on a canvas, so a test (or a screen reader's helper)
// reads it from here instead of from the page.
const open = new Map();
window.orkosiScreens = () =>
  [...open.values()].map((t) => {
    const lines = [];
    const buffer = t.buffer.active;
    // A soft wrap belongs to the same logical line. Preserve a final space in a full row,
    // but strip the blank cells after the last word of the line.
    for (let i = 0; i < buffer.length; i += 1) {
      const row = buffer.getLine(i);
      if (!row) continue;
      const text = row.translateToString(!buffer.getLine(i + 1)?.isWrapped);
      if (row.isWrapped && lines.length) lines[lines.length - 1] += text;
      else lines.push(text);
    }
    return lines.join('\n').trimEnd();
  });

// the size of the text, the person's choice in Settings: every terminal that is drawn follows a change at once
let textSize = 13;
const following = new Set();
/** @param {number} size */
export function setTerminalSize(size) {
  if (!Number.isInteger(size) || size === textSize) return;
  textSize = size;
  for (const follow of following) follow();
}

// (and the size each drawn terminal has now, for a test to read)
window.orkosiTextSizes = () => [...open.values()].map((t) => t.options.fontSize);

// the find bar of each drawn terminal, opened from the Build menu as well as with the keys in the terminal
const finders = new Map();
/** @param {string} id */
export const findIn = (id) => finders.get(id)?.();

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const theme = () => ({
  background: css('--term-bg'),
  foreground: css('--term-fg'),
  cursor: css('--primary'),
  cursorAccent: css('--term-bg'),
  selectionBackground: css('--term-selection'),
});
const findColours = () => ({ primary: css('--primary'), background: css('--term-bg') });

/**
 * `active`: drawn (two terminals are drawn side by side in a split). `focused`: the one the keys go to.
 * @param {{ id: string, active: boolean, focused?: boolean, place?: number, onFocus?: () => void }} props
 *   `place`: where it is drawn in a split (0 the first place)
 */
export default function TerminalView({ id, active, focused = active, place = 0, onFocus }) {
  const host = useRef(null);
  const term = useRef(null);
  const fit = useRef(null);
  const [search, setSearch] = useState(null);
  const [finding, setFinding] = useState(0); // the find bar: 0 closed, else how many times it was asked for
  const findOpen = useRef(false);
  findOpen.current = finding > 0;
  const endFind = useCallback(() => {
    setFinding(0);
    term.current?.focus();
  }, []);

  useEffect(() => {
    const t = new Terminal({
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", Menlo, Consolas, monospace',
      fontSize: textSize,
      lineHeight: 1.25,
      cursorBlink: true,
      scrollback: 8000,
      allowProposedApi: true,
      macOptionIsMeta: true,
      theme: theme(),
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.registerLinkProvider(
      createLinkProvider(t, {
        check: (paths) => call('links:check', { terminal: id, paths }),
        open: (link) =>
          link.kind === 'url'
            ? call('open:link', link.url, id).catch(() => {})
            : openFileAt(link.workspaceId, link.rel, link.line, link.column),
        hover: (link) => {
          if (host.current) host.current.title = hoverWords(link);
        },
        leave: () => host.current?.removeAttribute('title'),
      }),
    );
    // the widths of today's characters (the symbols and emoji a coding tool draws its screen with)
    t.loadAddon(new Unicode11Addon());
    t.unicode.activeVersion = '11';
    t.open(host.current);
    // drawn by the graphics card when it can be; the plain drawing takes over if that is lost
    try {
      const gl = new WebglAddon();
      gl.onContextLoss(() => gl.dispose());
      t.loadAddon(gl);
    } catch {
      /* no graphics card for this window */
    }
    const find = new SearchAddon();
    t.loadAddon(find);
    setSearch(find);
    readFindKeys();
    const openFind = () => setFinding((n) => n + 1);
    finders.set(id, openFind);
    // Shift+Enter is a new line in the message of a coding tool (what Option+Enter sends), not "send"
    t.attachCustomKeyEventHandler((event) => {
      if (isFindKeys(event)) {
        event.preventDefault(); // (nor does the menu open it a second time)
        if (event.type === 'keydown') openFind();
        return false;
      }
      if (event.key !== 'Enter' || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return true;
      if (event.type === 'keydown') desktop.send('term:write', id, '\x1b\r');
      return false;
    });
    term.current = t;
    fit.current = f;
    open.set(id, t);

    let live = true;
    // output that arrives while the screen is being fetched waits; what the fetched screen already holds
    // (pieces numbered up to `n`) is not written a second time
    const pending = [];
    let replayed = false;
    let held = 0;
    const offData = desktop.on('terminal:data', (msg) => {
      if (msg.id !== id) return;
      if (replayed) t.write(msg.data);
      else pending.push(msg);
    });
    const offExit = desktop.on('terminal:exit', (msg) => {
      if (msg.id === id) t.write(`\r\n\x1b[2m[ended${msg.exitCode ? ` with code ${msg.exitCode}` : ''}]\x1b[0m\r\n`);
    });
    call('term:replay', id)
      .then((kept) => {
        if (!live) return;
        if (kept?.data) t.write(kept.data);
        held = kept?.n || 0;
      })
      .catch(() => {})
      .finally(() => {
        replayed = true;
        for (const msg of pending) if (!msg.n || msg.n > held) t.write(msg.data);
      });

    const typed = t.onData((data) => desktop.send('term:write', id, data));
    const sized = t.onResize(({ cols, rows }) => desktop.send('term:resize', id, cols, rows));
    const refit = () => {
      if (host.current && host.current.offsetWidth > 0 && host.current.offsetHeight > 0) {
        try {
          f.fit();
        } catch {
          /* not laid out yet */
        }
      }
    };
    const observer = new ResizeObserver(refit);
    observer.observe(host.current);
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const recolour = () => {
      t.options.theme = theme();
    };
    scheme.addEventListener('change', recolour);
    const resize = () => {
      t.options.fontSize = textSize;
      refit();
    };
    following.add(resize);
    refit();

    return () => {
      live = false;
      following.delete(resize);
      open.delete(id);
      finders.delete(id);
      setSearch(null);
      setFinding(0);
      offData();
      offExit();
      typed.dispose();
      sized.dispose();
      observer.disconnect();
      scheme.removeEventListener('change', recolour);
      term.current = null;
      fit.current = null;
      t.dispose();
    };
  }, [id]);

  useLayoutEffect(() => {
    if (!active) return;
    // A user can move into another field between closing an editor and the next paint.
    // Fitting the terminal must never redirect that field's keystrokes to the running shell.
    const previous = document.activeElement;
    const frame = requestAnimationFrame(() => {
      // a terminal closed meanwhile, or one whose pane has no size yet, has nothing to fit or paint
      const t = term.current;
      if (!t || !host.current || host.current.offsetWidth === 0 || host.current.offsetHeight === 0) return;
      try {
        fit.current?.fit();
        // what was written while this terminal was not drawn (a screen fetched for a hidden tab) is painted now
        t.refresh(0, t.rows - 1);
      } catch {
        /* not laid out yet */
      }
      if (focused && !findOpen.current && (document.activeElement === previous || document.activeElement === document.body)) t.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [active, focused]);

  // the padding lives on the pane: xterm paints its own element edge to edge
  return (
    <div
      className={`term-pane place-${place}`}
      hidden={!active}
      onMouseDownCapture={onFocus}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        // a file dropped on a terminal is typed as its path, the way a terminal does it
        event.preventDefault();
        const paths = [...event.dataTransfer.files].map((file) => desktop.pathOf(file)).filter(Boolean);
        if (!paths.length) return;
        const quoted = paths.map((p) => (/^[\w@%+=:,./-]+$/.test(p) ? p : `'${p.replace(/'/g, `'\\''`)}'`));
        desktop.send('term:write', id, `${quoted.join(' ')} `);
        term.current?.focus();
      }}
    >
      <div className="term-host" ref={host} />
      {finding > 0 && search && <TerminalFind search={search} asked={finding} colours={findColours} onClose={endFind} />}
    </div>
  );
}
