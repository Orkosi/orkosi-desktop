/**
 * ChatView.jsx — a coding tool's conversation as messages. Two kinds, one screen:
 *  - a chat of the app (`term.direct`): the person's own installed Claude Code is driven directly, without a
 *    terminal (main/direct-chat.js). Its words arrive as they are written, and what it asks leave for (a command,
 *    a question with choices, a plan) is answered here;
 *  - a chat over a terminal: the tool runs in that terminal, the messages are read from the file the tool itself
 *    writes (main/transcript.js), and what is written here is typed into the terminal. Anything that chat cannot
 *    show (a sign-in, a question with choices) is one press away, in the terminal.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import { call, desktop } from './desktop.js';
import { ContextRing, ModeMenu, ModelMenu, short } from './ChatControls.jsx';
import { cutClass, useCutEdges } from './cut-edges.js';

const same = (a, b) => String(a).replace(/\s+/g, ' ').trim() === String(b).replace(/\s+/g, ' ').trim();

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
        if (b.kind === 'code' || b.kind === 'table')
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
  const [open, setOpen] = useState(false);
  const thinking = item.kind === 'thinking';
  const d = item.detail;
  const has = thinking || d || item.result;
  return (
    <div className={`chat-tool ${item.result?.error ? 'is-error' : ''}`}>
      <button type="button" className="chat-tool-line" aria-expanded={open} disabled={!has} onClick={() => setOpen((o) => !o)}>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
        <span className="chat-tool-name">{thinking ? 'Thought' : item.name}</span>
        <span className="chat-tool-what">{thinking ? item.text.split('\n')[0] : item.summary}</span>
        {!thinking && !item.result && <span className="pulse" title="Running" />}
        {item.result?.error && <span className="chat-tool-failed">failed</span>}
      </button>
      {open && (
        <div className="chat-tool-body">
          {thinking && <pre className="chat-code">{item.text}</pre>}
          {d?.before !== undefined && <pre className="chat-code is-removed">{d.before}</pre>}
          {d?.after !== undefined && <pre className="chat-code is-added">{d.after}</pre>}
          {d?.text !== undefined && <pre className="chat-code">{d.text}</pre>}
          {item.result && item.result.text && <pre className="chat-code chat-result">{item.result.text}</pre>}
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
  const [open, setOpen] = useState(false);
  const failed = steps.some((s) => s.result?.error);
  return (
    <div className="chat-steps">
      <button type="button" className="chat-steps-line" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>{stepsLine(steps)}</span>
        {failed && <span className="chat-tool-failed">one failed</span>}
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
      </button>
      {open && steps.map((item) => <Step key={item.id} item={item} />)}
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
  const long = text.length > 700 || text.split('\n').length > 9;
  const [whole, setWhole] = useState(false);
  return (
    <div className="chat-msg is-user">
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

/** The messages and steps of a conversation, in order. @param {{ items: any[] }} props */
export function ChatRows({ items }) {
  const rows = useMemo(() => foldedOf(rowsOf(items)), [items]);
  return rows.map((item) => {
    if (item.kind === 'steps') return <Steps key={item.id} steps={item.steps} />;
    if (item.kind === 'user') return <Said key={item.id} text={item.text} />;
    if (item.kind === 'assistant')
      return (
        <div key={item.id} className={`chat-msg is-assistant ${item.error ? 'is-error' : ''}`}>
          <Rich text={item.text} />
        </div>
      );
    if (item.kind === 'note')
      return (
        <div key={item.id} className="chat-note">
          {item.text}
        </div>
      );
    return <Step key={item.id} item={item} />;
  });
}

/** A path as it is written into a message: quoted when it holds anything a shell would read. */
const quoted = (p) => (/^[\w@%+=:,./-]+$/.test(p) ? p : `'${p.replace(/'/g, `'\\''`)}'`);

/** The files a few letters after "@" may mean: a name that begins with them first, then any path that holds them. */
export function mentioned(files, query, max = 8) {
  const q = query.toLowerCase();
  const found = [];
  for (const file of files) {
    const low = file.toLowerCase();
    const at = low.indexOf(q);
    if (at === -1) continue;
    const name = low.slice(low.lastIndexOf('/') + 1);
    found.push({ file, score: (name.startsWith(q) ? 0 : name.includes(q) ? 1000 : 2000) + at + file.length / 1000 });
  }
  return found
    .sort((a, b) => a.score - b.score)
    .slice(0, max)
    .map((f) => f.file);
}

/**
 * What a chat of the app asks leave for: a tool to use (allow once or refuse), a question with choices, or a plan to
 * agree to. Answered here; nothing of it is in a terminal.
 * @param {{ ask: any, toolName: string, onAnswer: (allow: boolean, more?: any) => void }} props
 */
function DirectAsk({ ask, toolName, onAnswer }) {
  const [chosen, setChosen] = useState({});
  const [other, setOther] = useState({});
  const [words, setWords] = useState('');
  if (ask.questions) {
    const valueOf = (q) => {
      const typed = (other[q.question] || '').trim();
      const picked = chosen[q.question] || [];
      return [...picked, ...(typed ? [typed] : [])].join(', ');
    };
    const ready = ask.questions.every((q) => valueOf(q));
    const pick = (q, label) =>
      setChosen((c) => {
        const had = c[q.question] || [];
        const next = q.multi ? (had.includes(label) ? had.filter((l) => l !== label) : [...had, label]) : [label];
        return { ...c, [q.question]: next };
      });
    return (
      <div className="chat-ask-box" role="group" aria-label={`${toolName} asks`}>
        {ask.questions.map((q) => (
          <div key={q.question} className="chat-question">
            <p className="chat-question-words">{q.question}</p>
            <div className="chat-choices">
              {q.options.map((o) => (
                <button
                  key={o.label}
                  type="button"
                  className={`chat-choice ${(chosen[q.question] || []).includes(o.label) ? 'is-on' : ''}`}
                  aria-pressed={(chosen[q.question] || []).includes(o.label)}
                  title={o.description || undefined}
                  onClick={() => pick(q, o.label)}
                >
                  <span>{o.label}</span>
                  {o.description && <span className="chat-choice-more">{o.description}</span>}
                </button>
              ))}
            </div>
            <input
              className="input"
              aria-label={`Another answer to: ${q.question}`}
              placeholder="Or write another answer"
              value={other[q.question] || ''}
              onChange={(event) => setOther((o) => ({ ...o, [q.question]: event.target.value }))}
            />
          </div>
        ))}
        <div className="row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!ready}
            onClick={() => onAnswer(true, { answers: Object.fromEntries(ask.questions.map((q) => [q.question, valueOf(q)])) })}
          >
            Answer
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAnswer(false, { words: 'The person did not answer the question.' })}
          >
            Skip the question
          </button>
        </div>
      </div>
    );
  }
  if (ask.plan) {
    return (
      <div className="chat-ask-box" role="group" aria-label={`${toolName} proposes a plan`}>
        <p className="chat-question-words">{toolName} proposes this plan and waits for your word before it changes anything:</p>
        <div className="chat-plan">
          <Rich text={ask.plan} />
        </div>
        <input
          className="input"
          aria-label="What to change in the plan"
          placeholder="What to change in the plan (when you want it to keep planning)"
          value={words}
          onChange={(event) => setWords(event.target.value)}
        />
        <div className="row">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onAnswer(true)}>
            Go ahead
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAnswer(false, { words: words.trim() || 'The person wants the plan changed before anything is done.' })}
          >
            Keep planning
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="notice notice-warn chat-ask">
      <Icon name="circle-alert" />
      <span>
        {toolName} asks to use <strong>{ask.tool}</strong>
        {ask.summary ? (
          <>
            : <code>{ask.summary}</code>
          </>
        ) : null}
      </span>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => onAnswer(true)}>
        Allow once
      </button>
      <button type="button" className="btn btn-sm" onClick={() => onAnswer(false)}>
        Refuse
      </button>
    </div>
  );
}

/**
 * @param {{ id: string, workspaceId: string, active: boolean, focused?: boolean, place?: number, term: any,
 *   toolName: string, where?: { branch: string|null, place: string }, onTerminal: () => void,
 *   onMode?: (mode: string) => void, onModel?: (now: object) => void, onFocus?: () => void, toast: (words: string, tone?: string) => void }} props
 */
/** The one canvas the width of a message is measured on. */
const wordsPen = { canvas: null };

export default function ChatView({
  id,
  workspaceId,
  active,
  focused = active,
  place = 0,
  term,
  toolName,
  where = null,
  onTerminal,
  onMode,
  onModel,
  above = null,
  onFocus,
  toast,
}) {
  // a chat of the app: the tool is driven directly, there is no terminal behind this screen
  const direct = Boolean(term?.direct);
  const [chat, setChat] = useState({ known: false, items: [], title: null, usage: null, cutStart: false });
  // what the tool is writing right now, before it is a message (a chat of the app only)
  const [live, setLive] = useState({ text: '', thinking: '' });
  const [pending, setPending] = useState([]);
  const [draft, setDraft] = useState('');
  // "@" and a few letters: the files of the folder they may mean, one of which is written into the message
  const [mention, setMention] = useState(null); // { from, to, list, at }
  const files = useRef(null);
  const scroller = useRef(null);
  const [watchCut, cut] = useCutEdges();
  const input = useRef(null);
  const stick = useRef(true);

  useEffect(() => {
    let alive = true;
    setChat({ known: false, items: [], title: null, usage: null, cutStart: false });
    setLive({ text: '', thinking: '' });
    setPending([]);
    const off = desktop.on('chat:items', (msg) => {
      if (msg.id !== id) return;
      setChat((c) =>
        msg.reset
          ? { known: true, items: msg.items || [], title: msg.title || null, usage: msg.usage || null, cutStart: Boolean(msg.cutStart) }
          : {
              ...c,
              known: true,
              items: [...c.items, ...(msg.items || [])].slice(-800),
              title: msg.title || c.title,
              usage: msg.usage || c.usage,
            },
      );
    });
    const offLive = desktop.on('chat:live', (msg) => {
      if (msg.id === id) setLive({ text: msg.text || '', thinking: msg.thinking || '' });
    });
    call('chat:open', id)
      .then((now) => {
        if (!alive) return;
        setChat((c) => (c.items.length > now.items.length ? c : now));
        if (now.live) setLive(now.live);
      })
      .catch(() => {});
    return () => {
      alive = false;
      off();
      offLive();
      desktop.send('chat:close', id);
    };
  }, [id]);

  // a tool that does not name its conversation file writes it a moment after it starts: asked for until found
  useEffect(() => {
    if (direct || chat.known || !term?.running) return undefined;
    const timer = setInterval(() => call('chat:find', id).catch(() => {}), 2000);
    return () => clearInterval(timer);
  }, [direct, chat.known, term?.running, id]);

  // a message of the person that arrived is no longer "being sent"
  useEffect(() => {
    setPending((list) => {
      if (!list.length) return list;
      const said = chat.items.filter((i) => i.kind === 'user');
      // the tool's clock may be a moment behind the press of Send
      const after = (i, p) => !i.at || Date.parse(i.at) >= Date.parse(p.at) - 2000;
      const left = list.filter((p) => !said.some((i) => after(i, p) && same(i.text, p.text)));
      return left.length === list.length ? list : left;
    });
  }, [chat.items]);

  // the newest message stays in view, unless the person scrolled up to read
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat.items, pending, live, term?.activity, term?.ask, active]);
  useEffect(() => {
    if (active && focused) input.current?.focus();
  }, [active, focused]);

  // the message box is one row while the words fit beside what is chosen; words that do not fit take a row of
  // their own over it, as wide as the box (measured, because the box only knows its height once it has wrapped)
  const [tall, setTall] = useState(false);
  useLayoutEffect(() => {
    const el = input.current;
    const form = el?.closest('.chat-form');
    if (!form || !draft) return setTall(false);
    if (draft.includes('\n')) return setTall(true);
    const style = getComputedStyle(el);
    const pen = (wordsPen.canvas ||= document.createElement('canvas')).getContext('2d');
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const fixed = [...form.children].flatMap((child) =>
      child === el ? [] : child.matches('.chat-form-row') ? [...child.children] : [child],
    );
    const taken = fixed.reduce((sum, child) => sum + (child.matches('.grow') ? 0 : child.offsetWidth + 8), 0);
    return setTall(pen.measureText(draft).width > form.clientWidth - taken - 40);
  }, [draft, active, term?.mode, term?.effort, term?.wanted, chat.usage]);

  const running = Boolean(term?.running);
  // a chat of the app whose program ended is started again, where it was, by the next message
  const open = direct || running;
  const working = (direct || running) && term?.activity === 'working';
  const asks = (direct || running) && term?.activity === 'waiting' && term?.why === 'asks';

  const send = async () => {
    const text = draft.trim();
    if (!text || !open) return;
    setDraft('');
    stick.current = true;
    setPending((list) => [...list, { text, at: new Date().toISOString() }]);
    try {
      await call('chat:send', { id, text });
    } catch (err) {
      setPending((list) => list.filter((p) => p.text !== text));
      toast(err.message);
    }
  };
  // the answer names the question it is for: the tool may have asked another one since this one was drawn
  const answer = (allow, more = {}) =>
    call('chat:answer', { id, allow, requestId: term.ask?.requestId, ...more }).catch((err) => toast(err.message));
  const setMode = (mode) =>
    call('chat:mode', { id, mode })
      .then((now) => onMode?.(now.mode))
      .catch((err) => toast(err.message));
  // the model is one of those the person's own tool says it offers; it answers with it from the next message on
  const setModel = (value) =>
    call('chat:model', { id, model: value })
      .then((now) => onModel?.(now))
      .catch((err) => toast(err.message));
  const setEffort = (value) =>
    call('chat:effort', { id, effort: value })
      .then((now) => onModel?.(now))
      .catch((err) => toast(err.message));

  /** Writes something at the caret (or over `from`..`to`) of the message. */
  const insert = (words, from = null, to = null) => {
    const el = input.current;
    const a = from ?? el?.selectionStart ?? draft.length;
    const b = to ?? el?.selectionEnd ?? draft.length;
    const before = draft.slice(0, a);
    const text = `${before}${before && !/\s$/.test(before) ? ' ' : ''}${words} `;
    setDraft(text + draft.slice(b));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(text.length, text.length);
    });
  };
  /** What "@…" just before the caret may mean, looked up in the folder's files (asked for once). */
  const lookUp = async (text, caret) => {
    const found = /(?:^|\s)@([^\s@]*)$/.exec(text.slice(0, caret));
    if (!found) return setMention(null);
    if (!files.current) files.current = call('file:list', workspaceId).catch(() => []);
    const list = mentioned(await files.current, found[1]);
    return setMention(list.length ? { from: caret - found[1].length - 1, to: caret, list, at: 0 } : null);
  };
  const choose = (file) => {
    // "@path" is how Claude Code and Codex are pointed at a file
    const word = `@${quoted(file)}`;
    const a = mention.from;
    const text = `${draft.slice(0, a)}${word} `;
    setDraft(text + draft.slice(mention.to));
    setMention(null);
    requestAnimationFrame(() => input.current?.setSelectionRange(text.length, text.length));
  };
  /** A picture pasted into the message is kept as a file, and the tool is given its path. */
  const paste = async (event) => {
    const pictures = [...event.clipboardData.items].filter((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (!pictures.length) return;
    event.preventDefault();
    try {
      const paths = [];
      for (const item of pictures) {
        const blob = item.getAsFile();
        paths.push(await call('chat:attach', { id, type: blob.type, data: new Uint8Array(await blob.arrayBuffer()) }));
      }
      insert(paths.map(quoted).join(' '));
    } catch (err) {
      toast(err.message);
    }
  };

  const model = chat.usage?.model || term?.model || '';
  // the models the tool itself offers; the one in use is the person's choice here, else the tool's own first one
  const models = direct && Array.isArray(term?.models) ? term.models : [];
  const chosenModel = models.some((m) => m.value === term?.wanted) ? term.wanted : models[0]?.value || '';
  return (
    <div
      className={`term-pane chat place-${place} ${direct ? 'is-direct' : ''} ${cutClass(cut)}`}
      hidden={!active}
      onMouseDownCapture={onFocus}
    >
      <div
        className="chat-scroll"
        ref={(el) => {
          scroller.current = el;
          watchCut(el); // (the tabs over the conversation get a line under them while it is scrolled)
        }}
        onScroll={(event) => {
          const el = event.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {!chat.known ? (
          direct ? (
            <div className="empty chat-empty">
              <Icon name="loader-circle" size={28} className="spin" />
              <h2>Opening the conversation</h2>
            </div>
          ) : (
            <div className="empty chat-empty">
              <Icon name="message-square" size={28} />
              <h2>The conversation appears here once {toolName} has started</h2>
              <p>Until then it is in its terminal: a sign-in, or a question about this folder, is answered there.</p>
              <button type="button" className="btn" onClick={onTerminal}>
                <Icon name="terminal" /> Show the terminal
              </button>
            </div>
          )
        ) : (
          <div className="chat-list">
            {chat.cutStart && (
              <div className="chat-note">
                Earlier messages are {direct ? '' : 'in the terminal and '}in {toolName}&apos;s own history.
              </div>
            )}
            {chat.items.length === 0 && pending.length === 0 && !working && (
              <div className="chat-hello">
                <Icon name="message-square" size={26} />
                <h2>What should {toolName} do here?</h2>
                <p>
                  {direct
                    ? `It is the ${toolName} installed on this computer, with its own sign-in, working in this folder.`
                    : 'Write the first message below.'}
                </p>
              </div>
            )}
            <ChatRows items={chat.items} />
            {pending.map((p) => (
              <div
                key={p.at}
                className="chat-msg is-user is-pending"
                title={direct ? 'Being given to the tool' : 'Typed into the terminal; shown here as sent once the tool has read it'}
              >
                <div className="chat-bubble">{p.text}</div>
              </div>
            ))}
            {live.thinking && !live.text && (
              <div className="chat-thinking" aria-label="Thinking">
                <span className="pulse" /> <span className="chat-thinking-words">{live.thinking.trim().split('\n').pop().slice(-160)}</span>
              </div>
            )}
            {live.text && (
              <div className="chat-msg is-assistant is-live" aria-live="polite">
                <Rich text={live.text} />
              </div>
            )}
            {working && !live.text && !live.thinking && (
              <div className="chat-working">
                <span className="pulse" /> {toolName} is working
              </div>
            )}
            {!direct && !running && <div className="chat-note">This session has ended.</div>}
          </div>
        )}
      </div>

      {asks && direct && term.ask && (
        <DirectAsk key={term.ask.requestId || term.ask.summary + term.ask.tool} ask={term.ask} toolName={toolName} onAnswer={answer} />
      )}
      {asks && !direct && (
        <div className="notice notice-warn chat-ask">
          <Icon name="circle-alert" />
          <span>
            {term.ask?.question ? (
              <>
                {toolName} asks: <strong>{term.ask.summary || 'a question'}</strong> The choices are in its terminal.
              </>
            ) : term.ask ? (
              <>
                {toolName} asks to use <strong>{term.ask.tool}</strong>
                {term.ask.summary ? (
                  <>
                    : <code>{term.ask.summary}</code>
                  </>
                ) : null}
              </>
            ) : (
              <>{toolName} asks for you in its terminal.</>
            )}
          </span>
          {term.ask && !term.ask.question && (
            <>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => answer(true)}>
                Allow once
              </button>
              <button type="button" className="btn btn-sm" onClick={() => answer(false)}>
                Refuse
              </button>
            </>
          )}
          <button type="button" className="btn btn-sm" onClick={onTerminal}>
            <Icon name="terminal" /> {term.ask ? 'Answer in the terminal' : 'Show the terminal'}
          </button>
        </div>
      )}

      {mention && (
        <div className="chat-mention" role="listbox" aria-label="Files">
          {mention.list.map((file, n) => (
            <button
              key={file}
              type="button"
              role="option"
              aria-selected={n === mention.at}
              className={n === mention.at ? 'is-at' : ''}
              // the message keeps the keys: a press here must not take them away first
              onMouseDown={(event) => {
                event.preventDefault();
                choose(file);
              }}
            >
              <span className="chat-mention-name">{file.slice(file.lastIndexOf('/') + 1)}</span>
              <span className="chat-mention-dir">{file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : ''}</span>
            </button>
          ))}
        </div>
      )}
      {above && <div className="chat-above">{above}</div>}
      <form
        className={`chat-form ${tall ? 'is-tall' : ''}`}
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        {direct && <ModeMenu mode={term.mode || 'ask'} toolName={toolName} onChoose={setMode} />}
        <button
          type="button"
          className="chat-plus"
          aria-label="Name a file of this folder"
          title="Name a file of this folder (@). A picture can be pasted, a file dropped."
          disabled={!open}
          onClick={() => {
            // the same as typing "@": the files of the folder are listed to choose from
            const text = `${draft}${draft && !/\s$/.test(draft) ? ' ' : ''}@`;
            setDraft(text);
            lookUp(text, text.length);
            requestAnimationFrame(() => {
              input.current?.focus();
              input.current?.setSelectionRange(text.length, text.length);
            });
          }}
        >
          <Icon name="plus" size={14} />
        </button>
        <textarea
          ref={input}
          className="chat-input"
          rows={1}
          placeholder={
            !open ? 'This session has ended' : chat.items.length ? 'Send a follow-up' : `Ask ${toolName} for a change, or about this folder`
          }
          aria-label={`Message ${toolName}`}
          value={draft}
          disabled={!open}
          onChange={(event) => {
            setDraft(event.target.value);
            lookUp(event.target.value, event.target.selectionStart);
          }}
          onBlur={() => setMention(null)}
          onPaste={paste}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            // a file dropped on the message is written as its path, the way the terminal does it: the tool reads it
            const paths = [...event.dataTransfer.files].map((f) => desktop.pathOf(f)).filter(Boolean);
            if (!paths.length) return;
            event.preventDefault();
            insert(paths.map(quoted).join(' '));
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (mention) {
              // the list of files has the arrows, Enter and Tab until it is closed
              const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
              if (move) setMention((m) => m && { ...m, at: (m.at + move + m.list.length) % m.list.length });
              else if (event.key === 'Enter' || event.key === 'Tab') choose(mention.list[mention.at]);
              else if (event.key === 'Escape') setMention(null);
              else return;
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            if (event.key === 'ArrowUp' && !draft) {
              // the last message again, to send it once more or change it
              const last = [...chat.items].reverse().find((i) => i.kind === 'user');
              if (last) {
                event.preventDefault();
                setDraft(last.text);
              }
              return;
            }
            if (event.key !== 'Enter' || event.shiftKey) return;
            event.preventDefault();
            send();
          }}
        />
        <div className="chat-form-row">
          <span className="grow" />
          <span className="chat-tool-label" title={`Your own ${toolName}, with its own sign-in`}>
            <ToolIcon tool={term?.agent} name="" size={13} />
            {models.length > 0 ? '' : toolName}
            {!models.length && model ? ` · ${model}` : ''}
          </span>
          {models.length > 0 && (
            <ModelMenu
              models={models}
              model={chosenModel}
              efforts={direct ? term?.efforts : []}
              effort={term?.effort || null}
              toolName={toolName}
              onModel={setModel}
              onEffort={setEffort}
            />
          )}
          <ContextRing usage={chat.usage} />
          {working ? (
            <button
              type="button"
              className="chat-round is-stop"
              aria-label="Stop"
              title={direct ? 'Stop what it is doing' : 'Stop what it is doing (Escape in its terminal)'}
              onClick={() => call('chat:stop', id).catch(() => {})}
            >
              <Icon name="circle-stop" />
            </button>
          ) : (
            <button type="submit" className="chat-round" aria-label="Send" title="Send (Enter)" disabled={!open || !draft.trim()}>
              <Icon name="arrow-up" />
            </button>
          )}
        </div>
      </form>
      {/* under the box, as the coding apps have it: where the work is, and what the tool holds of the conversation */}
      <div className="chat-under">
        <span className="chat-chip" title={`Your own ${toolName}, with its own sign-in`}>
          {toolName}
        </span>
        {where?.branch && (
          <span className="chat-chip" title="The branch of this folder">
            <Icon name="git-branch" size={12} /> {where.branch}
          </span>
        )}
        {where?.place && (
          <span className="chat-chip" title="Where the tool runs">
            <Icon name="monitor" size={12} /> {where.place}
          </span>
        )}
        <span className="grow" />
        {/* (the ring in the box says how full the conversation is; a tool that names no limit is told in words) */}
        {chat.usage && !chat.usage.window && (
          <span className="chat-meta" title="What the tool said it had in front of it for its last answer">
            {chat.usage.model ? `${chat.usage.model} · ` : ''}
            {short(chat.usage.tokens)} tokens in the conversation
          </span>
        )}
      </div>
    </div>
  );
}
