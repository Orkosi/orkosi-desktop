/**
 * markdown-parts.js — a Markdown file cut into the parts its rendered view draws each in its own way: code, tables,
 * pictures, quotes and lines across; everything between them is text for the app's one Markdown renderer (Rich in
 * ChatView.jsx). What stands inside a block of code is never cut.
 */

const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const PICTURE = /^\s*!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)\s*$/;

/** The cells of one line of a table; a bar written `\|` belongs to its cell. */
export function cellsOf(line) {
  const cells = [];
  let cell = '';
  const text = line.trim().replace(/^\|/, '');
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\' && text[i + 1] === '|') {
      cell += '|';
      i += 1;
    } else if (text[i] === '|') {
      cells.push(cell.trim());
      cell = '';
    } else cell += text[i];
  }
  if (cell.trim()) cells.push(cell.trim());
  return cells;
}

/** Where a picture named in a Markdown file is in the workspace; null when it is elsewhere (the web, out of the folder). */
export function pictureAt(file, src) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//')) return null;
  let named = src.split(/[?#]/)[0];
  try {
    named = decodeURIComponent(named);
  } catch {
    /* a name with a percent sign of its own */
  }
  const parts = named.startsWith('/') ? [] : file.split('/').slice(0, -1);
  for (const part of named.split('/')) {
    if (part === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/') || null;
}

/**
 * @param {string} source
 * @returns {({ kind: 'text'|'code'|'quote'|'facts', text: string } | { kind: 'rule' } | { kind: 'picture', alt: string, src: string }
 *   | { kind: 'table', head: string[], rows: string[][] })[]} `facts`: the block of settings some files start with
 */
export function markdownParts(source) {
  const lines = String(source)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const parts = [];
  let text = [];
  const endText = () => {
    if (text.some((line) => line.trim())) parts.push({ kind: 'text', text: text.join('\n') });
    text = [];
  };
  let at = 0;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      if (end > 1) parts.push({ kind: 'facts', text: lines.slice(1, end).join('\n') });
      at = end + 1;
    }
  }
  let fence = null;
  for (; at < lines.length; at += 1) {
    const line = lines[at];
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence.mark[0] && mark.length >= fence.mark.length && line.trim() === mark) {
        parts.push({ kind: 'code', text: fence.lines.join('\n') });
        fence = null;
      } else fence.lines.push(line);
      continue;
    }
    if (mark) {
      endText();
      fence = { mark, lines: [] };
      continue;
    }
    const picture = PICTURE.exec(line);
    if (picture) {
      endText();
      parts.push({ kind: 'picture', alt: picture[1], src: picture[2] });
    } else if (line.includes('|') && lines[at + 1]?.includes('-') && lines[at + 1].includes('|') && TABLE_RULE.test(lines[at + 1])) {
      endText();
      const head = cellsOf(line);
      const rows = [];
      at += 1;
      while (lines[at + 1]?.includes('|')) rows.push(cellsOf(lines[(at += 1)]));
      parts.push({ kind: 'table', head, rows });
    } else if (/^\s{0,3}>/.test(line)) {
      endText();
      const quote = [line];
      while (/^\s{0,3}>/.test(lines[at + 1] || '')) quote.push(lines[(at += 1)]);
      parts.push({ kind: 'quote', text: quote.map((l) => l.replace(/^\s{0,3}> ?/, '')).join('\n') });
    } else if (/^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)) {
      endText();
      parts.push({ kind: 'rule' });
    } else text.push(line);
  }
  // (one that is never closed runs to the end, as Markdown says)
  if (fence) parts.push({ kind: 'code', text: fence.lines.join('\n') });
  endText();
  return parts;
}

/** A line of words cut at its backticks: what is written as code is drawn as code. `[{ code, text }]`. */
export function codeSpans(words) {
  const parts = [];
  const text = String(words ?? '');
  const span = /`([^`\n]+)`/g;
  let at = 0;
  for (let m = span.exec(text); m; m = span.exec(text)) {
    if (m.index > at) parts.push({ code: false, text: text.slice(at, m.index) });
    parts.push({ code: true, text: m[1] });
    at = m.index + m[0].length;
  }
  if (at < text.length || !parts.length) parts.push({ code: false, text: text.slice(at) });
  return parts;
}
