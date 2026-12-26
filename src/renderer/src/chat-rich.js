/**
 * chat-rich.js — how the Markdown of a message is read, without drawing anything (ChatRich.jsx draws): the blocks
 * of a text (headings, paragraphs, code with its language, quotes, tables, lists nested by their indent with their
 * ticks, lines across) and the pieces of one line (code, bold, italics, struck words, links). Tested on its own.
 */
import { cellsOf } from './markdown-parts.js';

const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const LIST_ITEM = /^(\s*)(?:([-*+•])|(\d{1,3})[.)])\s+(.*)$/;

/** The blocks of a Markdown text. */
export function blocksOf(source) {
  const lines = String(source || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const out = [];
  let para = [];
  const endPara = () => {
    if (para.length) out.push({ kind: 'p', text: para.join('\n') });
    para = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = /^\s{0,3}(`{3,}|~{3,})\s*(\S*)/.exec(line);
    if (fence) {
      endPara();
      const mark = fence[1];
      // closed by a line of the same mark, at least as long (one never closed runs to the end, as Markdown says)
      const closes = (l) => new RegExp(`^\\s{0,3}[${mark[0]}]{${mark.length},}\\s*$`).test(l);
      const code = [];
      i += 1;
      while (i < lines.length && !closes(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      out.push({ kind: 'code', lang: fence[2] || '', text: code.join('\n') });
      continue;
    }
    const head = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (head) {
      endPara();
      out.push({ kind: 'h', level: head[1].length, text: head[2] });
      continue;
    }
    if (/^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)) {
      endPara();
      out.push({ kind: 'rule' });
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      endPara();
      const quote = [line];
      while (i + 1 < lines.length && /^\s{0,3}>/.test(lines[i + 1])) quote.push(lines[(i += 1)]);
      out.push({ kind: 'quote', text: quote.map((l) => l.replace(/^\s{0,3}> ?/, '')).join('\n') });
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_RULE.test(lines[i + 1])) {
      endPara();
      const head = cellsOf(line);
      const rows = [];
      i += 1;
      while (i + 1 < lines.length && lines[i + 1].includes('|') && lines[i + 1].trim()) rows.push(cellsOf(lines[(i += 1)]));
      out.push({ kind: 'table', head, rows });
      continue;
    }
    const item = LIST_ITEM.exec(line);
    if (item) {
      endPara();
      // the lines of a list: its items and what is indented under them, until a blank line followed by plain text
      // or by a list of the other kind (numbered after plain points, or the other way round)
      const ordered = Boolean(item[3]);
      const sameKind = (l) => {
        const m = LIST_ITEM.exec(l);
        return m && (m[1].length > 0 || Boolean(m[3]) === ordered);
      };
      const taken = [line];
      while (i + 1 < lines.length) {
        const next = lines[i + 1];
        if (sameKind(next) || (!LIST_ITEM.test(next) && /^\s+\S/.test(next))) taken.push(lines[(i += 1)]);
        else if (!next.trim() && i + 2 < lines.length && (sameKind(lines[i + 2]) || /^\s{2,}\S/.test(lines[i + 2]))) {
          taken.push(lines[(i += 1)]);
        } else break;
      }
      out.push(listOf(taken));
      continue;
    }
    if (!line.trim()) endPara();
    else para.push(line);
  }
  endPara();
  return out;
}

/** A list from its lines: items nested by their indent, each with its text and, under it, its own list. */
function listOf(lines) {
  const root = { kind: 'list', ordered: false, start: 1, items: [] };
  const stack = []; // the lists open, the deepest last: { indent, list }
  let last = null;
  for (const line of lines) {
    const m = LIST_ITEM.exec(line);
    if (!m) {
      if (last && line.trim()) last.text += `\n${line.trim()}`;
      continue;
    }
    const indent = m[1].length;
    if (!stack.length) {
      root.ordered = Boolean(m[3]);
      root.start = Number(m[3]) || 1;
      stack.push({ indent, list: root });
    } else {
      while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
      const top = stack[stack.length - 1];
      if (indent >= top.indent + 2 && top.list.items.length) {
        // deeper than the list in hand: a list under its last item
        const parent = top.list.items[top.list.items.length - 1];
        parent.list = { kind: 'list', ordered: Boolean(m[3]), start: Number(m[3]) || 1, items: [] };
        stack.push({ indent, list: parent.list });
      }
    }
    const tick = /^\[([ xX])\]\s+(.*)$/.exec(m[4]);
    last = { text: tick ? tick[2] : m[4], check: tick ? (tick[1] !== ' ' ? 'done' : 'todo') : null, list: null };
    stack[stack.length - 1].list.items.push(last);
  }
  return root;
}

const INLINE =
  /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|(\*\*|__)(?=\S)([\s\S]*?\S)\3|(\*|_)(?=\S)([^*_\n]*?\S)\5(?![\w*])|~~(?=\S)([\s\S]*?\S)~~|!?\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|(https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:!?'"])/g;

/** The pieces of one line of words: code, bold, italics, struck words, links, plain text. */
export function inlineOf(text) {
  const out = [];
  let last = 0;
  // (a pattern of this call's own: the pieces inside bold or a link are read by a call within this one)
  const pattern = new RegExp(INLINE.source, 'g');
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) });
    if (m[1]) out.push({ kind: 'code', text: m[2].replace(/^ (.*) $/, '$1') });
    else if (m[3]) out.push({ kind: 'strong', parts: inlineOf(m[4]) });
    else if (m[5]) out.push({ kind: 'em', parts: inlineOf(m[6]) });
    else if (m[7] !== undefined) out.push({ kind: 'del', parts: inlineOf(m[7]) });
    else if (m[9]) out.push({ kind: 'link', href: m[9], parts: m[8] ? inlineOf(m[8]) : [{ kind: 'text', text: m[9] }] });
    else out.push({ kind: 'link', href: m[10], parts: [{ kind: 'text', text: m[10] }] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}
