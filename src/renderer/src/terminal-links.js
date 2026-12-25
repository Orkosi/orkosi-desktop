/**
 * terminal-links.js — what can be opened from the text of a terminal: a web address (Cmd/Ctrl+click opens it, a
 * site of this computer in the browser pane and any other in the person's browser) and a file path with an
 * optional line and column (`src/app.js:12:5`, `src/x.ts(12,5)`, `File "./a/b.py", line 7`, a path with spaces
 * when it is quoted), which opens that file in the file pane at that line. Nothing here draws: TerminalView.jsx
 * registers the provider made here with xterm, the terminal library's own way of adding kinds of links, which asks
 * for the links of one line only when the mouse is over it, so a terminal printing thousands of lines pays nothing.
 */

// the characters a path is made of, the ending of a file name, and what may follow a path to name a place in it
const PATH_CHARS = String.raw`[\w@%+=,~\u00C0-\uFFFF-]`;
const PATH_WORD = String.raw`(?:${PATH_CHARS}+(?:\.${PATH_CHARS}+)*)`;
const UNQUOTED = String.raw`(?:~\/|\.{1,2}\/|\/)?\.?${PATH_WORD}(?:\/${PATH_WORD})*\/?`;
const QUOTED = String.raw`"([^"\n]{1,400})"|'([^'\n]{1,400})'`;
const PLACE = String.raw`(?::(\d{1,7})(?::(\d{1,5}))?|\((\d{1,7})(?:,\s?(\d{1,5}))?\)|,\s*line\s+(\d{1,7})(?:,\s*(?:column|col)\s+(\d{1,5}))?)?`;
const URL_RE = /\bhttps?:\/\/[^\s<>"'`{}|\\^\][)]+/g;
const PATH_RE = new RegExp(`(?<![\\w@%/.:-])(?:${QUOTED}|(${UNQUOTED}))${PLACE}`, 'g');
const TRAIL = /[.,;:!?'")\]}>]+$/;

/** Whether the words look like a path at all: a folder in them, or a file ending, never a bare word or a number. */
const looksLikePath = (p) => {
  if (!p || /^\d+(\.\d+)*$/.test(p) || /^\.+$/.test(p) || p.length > 400) return false;
  if (p.includes('/')) return !/\/\/|^\/$/.test(p);
  return /^[^.]+\.[A-Za-z][\w-]{0,15}$/.test(p) || /^\.[\w-]{1,40}$/.test(p); // "app.js", "README.md", ".env"
};

/**
 * Every web address and path in one line of text.
 * @returns {{ start: number, end: number, text: string, kind: 'url', url: string }[]|{ start: number, end: number, text: string, kind: 'file', path: string, line: number|null, column: number|null }[]}
 */
export function linksInText(text) {
  const line = String(text || '');
  const found = [];
  const taken = (a, b) => found.some((f) => a < f.end && b > f.start);
  for (const m of line.matchAll(URL_RE)) {
    let url = m[0].replace(TRAIL, '');
    // a bracket that opened before the address is not part of it
    const opened = (line[m.index - 1] || '') === '(' && url.endsWith(')');
    if (opened) url = url.slice(0, -1);
    if (url.length < 11) continue;
    found.push({ start: m.index, end: m.index + url.length, text: url, kind: 'url', url });
  }
  for (const m of line.matchAll(PATH_RE)) {
    const quoted = m[1] ?? m[2] ?? null;
    let path = quoted ?? m[3] ?? '';
    const start = m.index;
    if (!quoted) path = path.replace(TRAIL, '');
    if (!looksLikePath(path) || /^https?:/.test(path)) continue;
    const line_ = m[4] ?? m[6] ?? m[8] ?? null;
    const column = m[5] ?? m[7] ?? m[9] ?? null;
    // the match ends where the path (and its place) ends; punctuation cut from the end of a bare path is not in it
    const whole = m[0];
    const end = start + whole.length - (quoted ? 0 : (m[3] ?? '').length - path.length);
    if (taken(start, end)) continue;
    found.push({
      start,
      end,
      text: line.slice(start, end),
      kind: 'file',
      path,
      line: line_ === null ? null : Number(line_),
      column: column === null ? null : Number(column),
    });
  }
  return found.sort((a, b) => a.start - b.start);
}

/**
 * One line of the terminal as the person reads it: the row the mouse is on and the rows it wraps over, as one text,
 * with the cell each character came from. `buffer` is xterm's active buffer, `y` a 0-based row of it.
 * @returns {{ text: string, cells: { x: number, y: number, width: number }[], start: number, end: number }}
 */
export function logicalLine(buffer, y) {
  let start = y;
  while (start > 0 && buffer.getLine(start)?.isWrapped) start -= 1;
  let end = y;
  while (buffer.getLine(end + 1)?.isWrapped) end += 1;
  let text = '';
  const cells = [];
  for (let row = start; row <= end; row += 1) {
    const line = buffer.getLine(row);
    if (!line) break;
    let rowText = '';
    const rowCells = [];
    for (let x = 0; x < line.length; x += 1) {
      const cell = line.getCell(x);
      if (!cell) continue;
      const width = cell.getWidth();
      if (width === 0) continue; // the second half of a wide character
      const chars = cell.getChars() || ' ';
      for (let k = 0; k < chars.length; k += 1) rowCells.push({ x, y: row, width });
      rowText += chars;
    }
    if (row === end) {
      const kept = rowText.replace(/\s+$/, '');
      rowCells.length = kept.length;
      rowText = kept;
    }
    text += rowText;
    cells.push(...rowCells);
  }
  return { text, cells, start, end };
}

/** The range xterm wants (1-based, inclusive) for the characters `from` to `to` (exclusive) of a logical line. */
export function rangeOf(cells, from, to) {
  const first = cells[from];
  const last = cells[Math.max(from, to - 1)];
  if (!first || !last) return null;
  return { start: { x: first.x + 1, y: first.y + 1 }, end: { x: last.x + last.width, y: last.y + 1 } };
}

const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent || '');
/** What the hover says: the key to hold, and what opens. */
export function hoverWords(link, mac = isMac) {
  const key = mac ? 'Cmd' : 'Ctrl';
  if (link.kind === 'url') return `${key}+click opens this address`;
  const at = link.line ? ` at line ${link.line}` : '';
  return `${key}+click opens ${link.rel || link.path}${at}`;
}

/**
 * The provider xterm asks for the links of a row. `check` is asked which paths exist (answers, in the same order,
 * `{ exists, rel, workspaceId }` for each); `open` is given the link that was Cmd/Ctrl+clicked; `hover` and
 * `leave` draw and hide the words of the hover.
 * @param {import('@xterm/xterm').Terminal} term
 * @param {{ check: (paths: { path: string, line: number|null, column: number|null }[]) => Promise<any[]>,
 *   open: (link: any) => void, hover?: (link: any, event: MouseEvent) => void, leave?: () => void }} deps
 */
export function createLinkProvider(term, { check, open, hover = () => {}, leave = () => {} }) {
  const make = (link, cells) => {
    const range = rangeOf(cells, link.start, link.end);
    if (!range) return null;
    return {
      range,
      text: link.text,
      decorations: { underline: true, pointerCursor: true },
      activate: (event) => {
        if (!event || (!event.metaKey && !event.ctrlKey)) return;
        event.preventDefault?.();
        open(link);
      },
      hover: (event) => hover(link, event),
      leave: () => leave(link),
    };
  };
  return {
    provideLinks(bufferLineNumber, callback) {
      let line;
      try {
        line = logicalLine(term.buffer.active, bufferLineNumber - 1);
      } catch {
        return callback(undefined);
      }
      const found = linksInText(line.text);
      if (!found.length) return callback(undefined);
      const urls = found.filter((f) => f.kind === 'url');
      const files = found.filter((f) => f.kind === 'file');
      const answer = (links) => {
        const made = links
          .sort((a, b) => a.start - b.start)
          .map((l) => make(l, line.cells))
          .filter(Boolean);
        callback(made.length ? made : undefined);
      };
      if (!files.length) return answer(urls);
      return Promise.resolve()
        .then(() => check(files.map(({ path, line: at, column }) => ({ path, line: at, column }))))
        .then((answers) => {
          const kept = files
            .map((f, i) => (answers?.[i]?.exists ? { ...f, rel: answers[i].rel, workspaceId: answers[i].workspaceId } : null))
            .filter(Boolean);
          answer([...urls, ...kept]);
        })
        .catch(() => answer(urls));
    },
  };
}
