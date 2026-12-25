/**
 * ChatRows.jsx — the messages and steps of a conversation with a coding tool, drawn in order: a message of the
 * person, a message of the tool as it wrote it (paragraphs, headings, lists, code), each thing the tool did as one
 * line opened for its details, and runs of steps folded into one line once the tool has moved on. The same rows
 * draw a live chat (ChatView.jsx) and an earlier conversation read again (Sessions.jsx).
 *
 * `ChatRowsContext` carries what the chat around the rows wants of them: the steps the find bar needs open, and
 * the notice that confirms a copy.
 */
import { createContext, useContext, useMemo, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { CodeBlock, CopyButton } from './ChatCopy.jsx';

/** @type {import('react').Context<{ open: Set<string>, toast: ((words: string, tone?: string) => void)|null }>} */
export const ChatRowsContext = createContext({ open: new Set(), toast: null });

/** Bold, code and links inside a line of a message. */
function inline(text, key) {
  const out = [];
  const pattern = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\))|(https?:\/\/[^\s<>)\]]+)/g;
  let last = 0;
  let n = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${(n += 1)}`;
    if (m[1]) out.push(<code key={k}>{m[1].slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={k}>{m[2].slice(2, -2)}</strong>);
    else {
      const url = m[4] || m[5];
      const words = m[3] ? m[3].slice(1, m[3].indexOf('](')) : url;
      out.push(
        <a
          key={k}
          href={url}
          onClick={(event) => {
            event.preventDefault();
            call('open:link', url).catch(() => {});
          }}
        >
          {words}
        </a>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A message's text the way the tool wrote it: paragraphs, headings, lists, code. Drawn as elements, never as markup. */
export function Rich({ text }) {
  const { toast } = useContext(ChatRowsContext);
  const blocks = useMemo(() => {
    const out = [];
    const parts = String(text || '').split(/^[ \t]*```/m);
    parts.forEach((part, i) => {
      if (i % 2 === 1) {
        // a block of code: its first line names the language
        const at = part.indexOf('\n');
        out.push({ kind: 'code', text: (at === -1 ? '' : part.slice(at + 1)).replace(/\n$/, '') });
        return;
      }
      let list = null;
      let para = [];
      const endPara = () => {
        if (para.length) out.push({ kind: 'p', text: para.join('\n') });
        para = [];
      };
      for (const line of part.split('\n')) {
        const item = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
        const head = /^(#{1,6})\s+(.*)$/.exec(line);
        if (item) {
          endPara();
          const kind = item[1] ? 'ol' : 'ul';
          if (list?.kind !== kind) out.push((list = { kind, start: Number(item[1]) || 1, items: [] }));
          list.items.push(item[2]);
          continue;
        }
        // an indented line under a point goes on with that point
        if (list && !head && /^\s+\S/.test(line)) {
          list.items[list.items.length - 1] += ` ${line.trim()}`;
          continue;
        }
        list = null;
        if (head) {
          endPara();
          out.push({ kind: 'h', level: head[1].length, text: head[2] });
        } else if (/^\s*\|.*\|\s*$/.test(line)) {
          // a table keeps its columns: drawn in the code font, as written
          endPara();
          const lastBlock = out[out.length - 1];
          if (lastBlock?.kind === 'table') lastBlock.text += `\n${line}`;
          else out.push({ kind: 'table', text: line });
        } else if (!line.trim()) endPara();
        else para.push(line);
      }
      endPara();
    });
    return out;
  }, [text]);
  return (
    <div className="chat-rich">
      {blocks.map((b, i) => {
        if (b.kind === 'code') return <CodeBlock key={i} text={b.text} toast={toast} />;
        if (b.kind === 'table')
          return (
            <pre key={i} className="chat-code">
              {b.text}
            </pre>
          );
        if (b.kind === 'h')
          return (
            <p key={i} className={`chat-h chat-h${b.level}`}>
              {inline(b.text, i)}
            </p>
          );
        if (b.kind === 'ul' || b.kind === 'ol') {
          const items = b.items.map((item, n) => <li key={n}>{inline(item, `${i}-${n}`)}</li>);
          return b.kind === 'ul' ? (
            <ul key={i}>{items}</ul>
          ) : (
            <ol key={i} start={b.start}>
              {items}
            </ol>
          );
        }
        return <p key={i}>{inline(b.text, i)}</p>;
      })}
    </div>
  );
}

/** One thing the tool did: a line that says what, opened for what it was given and what came back. */
function Step({ item }) {
  const { open: forced, toast } = useContext(ChatRowsContext);
  const [open, setOpen] = useState(false);
  const thinking = item.kind === 'thinking';
  const d = item.detail;
  const has = thinking || d || item.result;
  // (the find bar opens a step whose folded words match; the person's own press still closes it again)
  const shown = open || (forced.has(item.id) && open !== null);
  return (
    <div className={`chat-tool ${item.result?.error ? 'is-error' : ''}`} data-step={item.id}>
      <button type="button" className="chat-tool-line" aria-expanded={shown} disabled={!has} onClick={() => setOpen(shown ? null : true)}>
        <Icon name={shown ? 'chevron-down' : 'chevron-right'} size={12} />
        <span className="chat-tool-name">{thinking ? 'Thought' : item.name}</span>
        <span className="chat-tool-what">{thinking ? item.text.split('\n')[0] : item.summary}</span>
        {!thinking && !item.result && <span className="pulse" title="Running" />}
        {item.result?.error && <span className="chat-tool-failed">failed</span>}
      </button>
      {shown && (
        <div className="chat-tool-body">
          {thinking && <CodeBlock text={item.text} toast={toast} />}
          {d?.before !== undefined && <CodeBlock text={d.before} className="is-removed" toast={toast} />}
          {d?.after !== undefined && <CodeBlock text={d.after} className="is-added" toast={toast} />}
          {d?.text !== undefined && <CodeBlock text={d.text} toast={toast} />}
          {item.result && item.result.text && <CodeBlock text={item.result.text} className="chat-result" toast={toast} />}
        </div>
      )}
    </div>
  );
}

/** What a tool call answered is shown with the call. */
function rowsOf(items) {
  const out = [];
  const calls = new Map();
  for (const item of items) {
    if (item.kind === 'result') {
      const made = calls.get(item.toolId);
      if (made) made.result = item;
      continue;
    }
    const row = { ...item };
    if (item.kind === 'tool') calls.set(item.id, row);
    out.push(row);
  }
  return out;
}

const isStep = (item) => item.kind === 'tool' || item.kind === 'thinking';
const LOOKED = new Set(['Read', 'Grep', 'Glob', 'LS', 'NotebookRead', 'WebFetch', 'WebSearch']);
const WROTE = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** "Explored 3 files, ran 2 commands, changed 1 file": what a run of steps came to, in a line. */
export function stepsLine(steps) {
  const tools = steps.filter((s) => s.kind === 'tool');
  const looked = tools.filter((s) => LOOKED.has(s.name)).length;
  const ran = tools.filter((s) => s.name === 'Bash').length;
  const wrote = tools.filter((s) => WROTE.has(s.name)).length;
  const other = tools.length - looked - ran - wrote;
  const parts = [];
  if (looked) parts.push(`explored ${count(looked, 'file', 'files')}`);
  if (ran) parts.push(`ran ${count(ran, 'command', 'commands')}`);
  if (wrote) parts.push(`changed ${count(wrote, 'file', 'files')}`);
  if (other) parts.push(`used ${count(other, 'other tool', 'other tools')}`);
  if (!parts.length) return 'Thought';
  const line = parts.join(', ');
  return line[0].toUpperCase() + line.slice(1);
}

/** The steps between two messages, folded into one line once the tool has moved on (opened for each of them). */
function Steps({ steps }) {
  const { open: forced } = useContext(ChatRowsContext);
  const [open, setOpen] = useState(false);
  const failed = steps.some((s) => s.result?.error);
  const shown = open || (open !== null && steps.some((s) => forced.has(s.id)));
  return (
    <div className="chat-steps">
      <button type="button" className="chat-steps-line" aria-expanded={shown} onClick={() => setOpen(shown ? null : true)}>
        <span>{stepsLine(steps)}</span>
        {failed && <span className="chat-tool-failed">one failed</span>}
        <Icon name={shown ? 'chevron-down' : 'chevron-right'} size={12} />
      </button>
      {shown && steps.map((item) => <Step key={item.id} item={item} />)}
    </div>
  );
}

/** Runs of four steps or more that something follows are one line; the steps at the end stay open (it is at work). */
export function foldedOf(rows, least = 4) {
  const out = [];
  let run = [];
  const end = (followed) => {
    if (followed && run.length >= least) out.push({ kind: 'steps', id: `steps-${run[0].id}`, steps: run });
    else out.push(...run);
    run = [];
  };
  for (const row of rows) {
    if (isStep(row)) run.push(row);
    else {
      end(true);
      out.push(row);
    }
  }
  end(false);
  return out;
}

/** A message of the person. A long one is folded to its first lines, with the rest one press away. */
function Said({ text }) {
  const { toast } = useContext(ChatRowsContext);
  const long = text.length > 700 || text.split('\n').length > 9;
  const [whole, setWhole] = useState(false);
  return (
    <div className="chat-msg is-user">
      <CopyButton text={text} label="Copy this message" toast={toast} className="chat-msg-copy" />
      <div className={`chat-bubble ${long && !whole ? 'is-folded' : ''}`}>
        <div className="chat-bubble-words">{text}</div>
        {long && (
          <button type="button" className="chat-more" aria-expanded={whole} onClick={() => setWhole((w) => !w)}>
            {whole ? 'Show less' : 'Show more'} <Icon name={whole ? 'chevron-up' : 'chevron-down'} size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

/** A message of the tool, with its copy button (the message's own Markdown goes to the clipboard). */
function Answer({ item }) {
  const { toast } = useContext(ChatRowsContext);
  return (
    <div className={`chat-msg is-assistant ${item.error ? 'is-error' : ''}`}>
      <Rich text={item.text} />
      <CopyButton text={item.text} label="Copy this message" toast={toast} className="chat-msg-copy" />
    </div>
  );
}

/** The messages and steps of a conversation, in order. @param {{ items: any[] }} props */
export function ChatRows({ items }) {
  const rows = useMemo(() => foldedOf(rowsOf(items)), [items]);
  return rows.map((item) => {
    if (item.kind === 'steps') return <Steps key={item.id} steps={item.steps} />;
    if (item.kind === 'user') return <Said key={item.id} text={item.text} />;
    if (item.kind === 'assistant') return <Answer key={item.id} item={item} />;
    if (item.kind === 'note')
      return (
        <div key={item.id} className="chat-note">
          {item.text}
        </div>
      );
    return <Step key={item.id} item={item} />;
  });
}
