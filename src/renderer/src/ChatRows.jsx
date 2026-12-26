/**
 * ChatRows.jsx — the messages and the work of a conversation with a coding tool, drawn to be read: a message of
 * the person as a bubble, a message of the tool as the tool wrote it (ChatRich.jsx), a thought as "Thought for
 * 11s", a run of tool calls as one quiet line in plain words ("Read 3 files, ran 2 commands") that opens to each
 * step and, one level further, to what the step was given and what came back, and each file the tool changed as
 * a small card that opens the file in the app. The same rows draw a live chat (ChatView.jsx) and an earlier
 * conversation read again (Sessions.jsx). The rules of the words are chat-steps.js.
 */
import { useContext, useMemo, useState } from 'react';
import { Icon } from './icons.jsx';
import { CodeBlock, CopyButton } from './ChatCopy.jsx';
import { ChatRowsContext } from './chat-rows-context.js';
import { Rich } from './ChatRich.jsx';
import { changedFiles, foldRows, groupWords, insideFolder, isLive, kindOf, stepWords, thoughtWords, verbOf, whatOf } from './chat-steps.js';
import { chosenWords } from './chat-ask.js';
import './chat-view.css';

export { ChatRowsContext, Rich };
/** "Read 3 files, ran 2 commands": what a run of steps came to, in a line. */
export const stepsLine = groupWords;

/** The pixel icon of each kind of step. */
export const ICONS = {
  read: 'file-text',
  search: 'search',
  edit: 'file-pen',
  run: 'square-terminal',
  web: 'globe',
  agent: 'bot',
  wait: 'clock',
  ask: 'message-square',
  other: 'wrench',
  think: 'brain',
};

/**
 * What a tool call answered is put on the call itself; a sub-agent left in the background is marked finished
 * when the tool hears from it (a `done` item naming the agent).
 */
function rowsOf(items) {
  const out = [];
  const calls = new Map();
  const agents = new Map(); // agent id → the call that started it
  for (const item of items) {
    if (item.kind === 'result') {
      const made = calls.get(item.toolId);
      if (made) {
        made.result = item;
        if (item.agentId) agents.set(item.agentId, made);
      }
      continue;
    }
    if (item.kind === 'done') {
      const made = agents.get(item.taskId);
      if (made) {
        made.finished = true;
        made.finishedAt = item.at || null;
        if (item.status && !/^(?:completed|done|ok|success)$/i.test(item.status)) made.result = { ...made.result, error: true };
      }
      continue;
    }
    if (item.kind === 'usage' || item.kind === 'title') continue;
    const row = { ...item };
    if (item.kind === 'tool') calls.set(item.id, row);
    out.push(row);
  }
  return out;
}

/**
 * One call of the tool: what it did, opened for what it was given and what came back. `alone`: the only call of
 * its run, drawn as the run's own line (one press opens what came back, no second line in between).
 */
function Step({ item, alone = false }) {
  const { open: forced, toast } = useContext(ChatRowsContext);
  const [open, setOpen] = useState(false);
  const kind = kindOf(item);
  const d = item.detail;
  const has = Boolean(d || item.result || item.todos);
  // (the find bar opens a step whose folded words match; the person's own press still closes it again)
  const shown = open || (forced.has(item.id) && open !== null);
  const running = isLive(item);
  return (
    <div className={`chat-tool is-${kind} ${item.result?.error ? 'is-error' : ''}`} data-step={item.id}>
      <button
        type="button"
        className={alone ? 'chat-steps-line chat-tool-line is-alone' : 'chat-tool-line'}
        aria-expanded={shown}
        disabled={!has}
        title={`${item.name}${item.summary ? `: ${item.summary}` : ''}`}
        onClick={() => setOpen(shown ? null : true)}
      >
        <Icon name={ICONS[kind]} size={13} className="chat-tool-icon" />
        {alone ? (
          <span className="chat-steps-words">{stepWords(item, running ? 'now' : 'past')}</span>
        ) : (
          <>
            <span className="chat-tool-name">{verbOf(item)}</span>
            <span className="chat-tool-what">{whatOf(item)}</span>
          </>
        )}
        {running && <span className="pulse" title="Running" />}
        {item.result?.error && <span className="chat-tool-failed">failed</span>}
        {has && <Icon name={shown ? 'chevron-down' : 'chevron-right'} size={11} className="chat-tool-chevron" />}
      </button>
      {shown && (
        <div className="chat-tool-body">
          {d?.before !== undefined && <CodeBlock text={d.before} className="is-removed" toast={toast} />}
          {d?.after !== undefined && <CodeBlock text={d.after} className="is-added" toast={toast} />}
          {d?.text !== undefined && <CodeBlock text={d.text} toast={toast} />}
          {item.result && item.result.text && (
            <>
              <div className="chat-tool-out">{item.result.error ? 'What came back (it failed)' : 'What came back'}</div>
              <CodeBlock text={item.result.text} className="chat-result" toast={toast} />
            </>
          )}
          {item.result && !item.result.text && <div className="chat-tool-out">Nothing came back.</div>}
        </div>
      )}
    </div>
  );
}

/** A file the tool wrote or changed: its name, where it is, the lines added and taken away; a press opens it. */
function FileCard({ file }) {
  const { openFile, dir: root } = useContext(ChatRowsContext);
  // where the file is, from the folder of the conversation (the whole path only for a file outside it)
  const inside = insideFolder(file.path, root);
  const where = inside ?? file.path;
  const dir = where.slice(0, Math.max(0, where.length - file.name.length)).replace(/[/\\]$/, '');
  return (
    <button
      type="button"
      className="chat-file"
      title={openFile ? `Open ${file.path}` : file.path}
      disabled={!openFile}
      onClick={() => openFile?.(file.path)}
    >
      <Icon name="file-text" size={13} />
      <span className="chat-file-name">{file.name}</span>
      {dir && <span className="chat-file-dir">{dir}</span>}
      <span className="chat-file-lines">
        {file.added > 0 && <span className="chat-file-added">+{file.added}</span>}
        {file.removed > 0 && <span className="chat-file-removed">−{file.removed}</span>}
      </span>
      {openFile && <Icon name="chevron-right" size={11} />}
    </button>
  );
}

/**
 * A thought of the tool: how long it took; the thought itself one press away (a tool that keeps its thoughts to
 * itself, as Codex does, still says it thought and for how long: nothing to open).
 */
function Thought({ item }) {
  const { open: forced } = useContext(ChatRowsContext);
  const [open, setOpen] = useState(false);
  const has = Boolean(item.text && item.text.trim());
  const shown = has && (open || (forced.has(item.id) && open !== null));
  return (
    <div className="chat-thought" data-step={item.id}>
      <button
        type="button"
        className="chat-steps-line"
        aria-expanded={has ? shown : undefined}
        disabled={!has}
        title={has ? '' : 'The tool keeps this thought to itself'}
        onClick={() => setOpen(shown ? null : true)}
      >
        <Icon name="brain" size={13} className="chat-steps-icon" />
        <span className="chat-steps-words">{thoughtWords(item.ms)}</span>
        {has && <Icon name={shown ? 'chevron-down' : 'chevron-right'} size={11} className="chat-tool-chevron" />}
      </button>
      {shown && (
        <div className="chat-thought-body">
          <Rich text={item.text} />
        </div>
      )}
    </div>
  );
}

/** A run of calls between two messages: one line in words, opened for each step; the files it changed as cards. */
function Steps({ steps }) {
  const { open: forced } = useContext(ChatRowsContext);
  const [open, setOpen] = useState(false);
  // (a brief thought between two calls travels inside their run: it is read when the run is opened)
  const calls = steps.filter((s) => s.kind === 'tool');
  const failed = calls.filter((s) => s.result?.error).length;
  const running = calls.some(isLive);
  const shown = open || (open !== null && steps.some((s) => forced.has(s.id)));
  const kinds = [...new Set(calls.map(kindOf))];
  const icon = kinds.length === 1 ? ICONS[kinds[0]] : 'wrench';
  const files = changedFiles(calls);
  const cards = files.length > 0 && (
    <div className="chat-files">
      {files.map((file) => (
        <FileCard key={file.path} file={file} />
      ))}
    </div>
  );
  if (steps.length === 1) {
    return (
      <div className={`chat-steps is-one ${running ? 'is-running' : ''}`}>
        <Step item={steps[0]} alone />
        {cards}
      </div>
    );
  }
  return (
    <div className={`chat-steps ${running ? 'is-running' : ''}`}>
      <button type="button" className="chat-steps-line" aria-expanded={shown} onClick={() => setOpen(shown ? null : true)}>
        <Icon name={icon} size={13} className="chat-steps-icon" />
        <span className="chat-steps-words">{groupWords(calls)}</span>
        {running && <span className="pulse" title="Running" />}
        {failed > 0 && <span className="chat-tool-failed">{failed === 1 ? 'one failed' : `${failed} failed`}</span>}
        {!running && !failed && calls.length > 1 && <Icon name="check" size={11} className="chat-steps-ok" label="Done" />}
        <Icon name={shown ? 'chevron-down' : 'chevron-right'} size={11} className="chat-tool-chevron" />
      </button>
      {shown && (
        <div className="chat-steps-list">
          {steps.map((item) => (item.kind === 'thought' ? <Thought key={item.id} item={item} /> : <Step key={item.id} item={item} />))}
        </div>
      )}
      {cards}
    </div>
  );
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

/** The answer the person gave to a question with choices, once the card is gone: a quiet line, like a step. */
function Chosen({ item }) {
  const answers = Array.isArray(item.answers) ? item.answers : [];
  const given = answers.filter((a) => a.answer);
  const words =
    item.skipped || !given.length ? 'You skipped the question.' : `You chose: ${given.map((a) => chosenWords(a.answer)).join(' · ')}`;
  return (
    <div className="chat-steps-line chat-chosen" title={given.map((a) => `${a.question} ${a.answer}`).join('\n') || undefined}>
      <Icon name={item.skipped || !given.length ? 'undo-2' : 'check'} size={13} className="chat-steps-icon" />
      <span className="chat-steps-words">{words}</span>
    </div>
  );
}

/** The items with each call's answer on it, in order (for the chat around the rows). */
export const pairedRows = rowsOf;
/** The rows of a conversation, folded for reading (chat-steps.js foldRows), from its items. */
export const rowsFolded = (items) => foldRows(rowsOf(items));

/** The messages and steps of a conversation, in order. @param {{ items: any[] }} props */
export function ChatRows({ items }) {
  const rows = useMemo(() => rowsFolded(items), [items]);
  return rows.map((item) => {
    if (item.kind === 'steps') return <Steps key={item.id} steps={item.steps} />;
    if (item.kind === 'thought') return <Thought key={item.id} item={item} />;
    if (item.kind === 'user') return <Said key={item.id} text={item.text} />;
    if (item.kind === 'assistant') return <Answer key={item.id} item={item} />;
    if (item.kind === 'chosen') return <Chosen key={item.id} item={item} />;
    if (item.kind === 'note')
      return (
        <div key={item.id} className={`chat-note ${/stopped/i.test(item.text) ? 'is-stopped' : ''}`}>
          {/stopped/i.test(item.text) && <Icon name="circle-stop" size={12} />}
          {item.text}
        </div>
      );
    return null;
  });
}
