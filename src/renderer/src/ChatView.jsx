/**
 * ChatView.jsx — a coding tool's conversation as messages. Two kinds, one screen:
 *  - a chat of the app (`term.direct`): the person's own installed Claude Code is driven directly, without a
 *    terminal (main/direct-chat.js). Its words arrive as they are written, and what it asks leave for (a command,
 *    a question with choices, a plan) is answered here;
 *  - a chat over a terminal: the tool runs in that terminal, the messages are read from the file the tool itself
 *    writes (main/transcript.js), and what is written here is typed into the terminal. Anything that chat cannot
 *    show (a sign-in, a question with choices) is one press away, in the terminal.
 * The rows are ChatRows.jsx; around the box: the queue of messages written while the tool works (ChatQueue.jsx),
 * the find bar (ChatFind.jsx), "/" (SlashPicker.jsx), the tool's to-do list (ChatTodos.jsx), the meter and the
 * cost (ChatMeter.jsx), copying (ChatCopy.jsx).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { onInsertInChat } from './browser-bus.js';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import Composer from './Composer.jsx'; // the one message box, the same whichever tool is behind it

import { ForkControl } from './ChatFork.jsx'; // the conversation continued in a new chat (its own file)
import { cutClass, useCutEdges } from './cut-edges.js';
import { ChatRows, ChatRowsContext, ICONS, Rich, pairedRows } from './ChatRows.jsx';
import { doingWords, durationWords, insideFolder, kindOf, liveSteps, stepWords, turnEndOf } from './chat-steps.js';
import DirectAsk from './ChatAsk.jsx';
import ChatQueue, { useChatQueue } from './ChatQueue.jsx';
import ChatFind, { useChatFinder } from './ChatFind.jsx';
import { isFindKeys } from './TerminalFind.jsx';
import SlashPicker, { useSlash } from './SlashPicker.jsx';
import ChatTodos from './ChatTodos.jsx';
import { todoListOf } from './chat-todos.js';
import { ChatCost } from './ChatMeter.jsx';
import { short } from './chat-meter.js';
import { ChatMore } from './ChatCopy.jsx';
import { useToolModels } from './use-tool-models.js';
import { choiceEffect, effectWords, modelOf } from './model-choice.js';

export { Rich, ChatRows, stepsLine } from './ChatRows.jsx';

const same = (a, b) => String(a).replace(/\s+/g, ' ').trim() === String(b).replace(/\s+/g, ' ').trim();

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

const NO_STEPS = new Set();
const NO_TOOLS = [];

/**
 * While the tool works: a quiet ring, "Working for 1m 12s" (counted from when the turn began) and one line that
 * says what it is doing right now. @param {{ since: number|null, now: string }} props
 */
function WorkingRow({ since, now }) {
  const [, tickOver] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tickOver((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const ms = since ? Date.now() - since : 0;
  return (
    <div className="chat-work" role="status" aria-live="polite">
      <span className="chat-work-ring" aria-hidden="true" />
      <span className="chat-work-words">{ms >= 1000 ? `Working for ${durationWords(ms)}` : 'Working'}</span>
      {now && <span className="chat-work-now">{now}</span>}
    </div>
  );
}

/**
 * What is still going, as a pill over the end of the conversation ("2 sub-agents · 1 command"), the way the coding
 * apps show it; a press opens it to each one's line (the sub-agent's task, the command).
 * @param {{ live: { steps: any[], words: string } }} props
 */
function LivePill({ live }) {
  const [open, setOpen] = useState(false);
  if (!live.steps.length) return null;
  return (
    <div className="chat-live">
      {open && (
        <div className="chat-live-list" role="list" aria-label="Still going">
          {live.steps.map((step) => (
            <div key={step.id} className="chat-live-item" role="listitem">
              <Icon name={ICONS[kindOf(step)]} size={13} />
              <span className="chat-live-words">{stepWords(step, 'now')}</span>
            </div>
          ))}
        </div>
      )}
      <button type="button" className="chat-live-pill" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="chat-live-mark" aria-hidden="true" />
        {live.words}
        <Icon name={open ? 'chevron-down' : 'chevron-up'} size={11} />
      </button>
    </div>
  );
}

/** How the last turn ended: finished and how long it took, failed, or stopped (stopped is the tool's own note). */
function EndLine({ end }) {
  if (!end || end.state === 'stopped') return null;
  if (end.state === 'failed')
    return (
      <div className="chat-end is-failed">
        <Icon name="circle-alert" size={12} /> It did not finish: its last message says what went wrong.
      </div>
    );
  return (
    <div className="chat-end is-done">
      <Icon name="check" size={12} /> {end.ms != null && end.ms >= 1000 ? `Finished in ${durationWords(end.ms)}` : 'Finished'}
    </div>
  );
}

/**
 * @param {{ id: string, workspaceId: string, active: boolean, focused?: boolean, place?: number, term: any,
 *   toolName: string, where?: { branch: string|null, machine: string, folder?: string|null, onFolder?: (() => void)|null, onBranch?: (() => void)|null },
 *   tools?: { id: string, name: string, direct?: boolean }[], onStartWith?: ((what: object) => void)|null, onTerminal: () => void,
 *   onMode?: (mode: string) => void, onModel?: (now: object) => void, onFocus?: () => void, toast: (words: string, tone?: string) => void,
 *   dir?: string|null, onOpenFile?: ((path: string) => void)|null }} props
 *   `dir`, `onOpenFile`: the folder of the conversation and how a file of it is opened in the app (a file the tool
 *   changed, a file a message links to). `tools`: the coding tools installed on this computer (the model picker's
 *   rail); `onStartWith`: a new conversation in this folder with another tool or model, when this one cannot take it
 */
export default function ChatView({
  id,
  workspaceId,
  product = null,
  active,
  focused = active,
  place = 0,
  term,
  toolName,
  where = null,
  tools = NO_TOOLS,
  onStartWith = null,
  onTerminal,
  onMode,
  onModel,
  above = null,
  onFocus,
  toast,
  dir = null,
  onOpenFile = null,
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
  const attachScroller = useCallback(
    (el) => {
      scroller.current = el;
      watchCut(el);
    },
    [watchCut],
  );
  const pauseScroll = useCallback(() => {
    stick.current = false;
  }, []);
  const input = useRef(null);
  const stick = useRef(true);
  // the find bar: opened by its keys or the menu (each press selects the words again); the steps it needs open
  const [finding, setFinding] = useState(0);
  const [openSteps, setOpenSteps] = useState(NO_STEPS);
  const openFind = useCallback(() => setFinding((n) => n + 1), []);
  useChatFinder(id, openFind);
  // the messages written while the tool works, sent one by one as its turns end
  const { queue, ask: askQueue } = useChatQueue(id, toast);
  // "/" at the start of the message: what the tool offers
  useEffect(
    () =>
      onInsertInChat((msg) => {
        if (msg.id === id) {
          setDraft((was) => (was ? was + '\n' + msg.text : msg.text));
          requestAnimationFrame(() => input.current?.focus());
        }
      }),
    [id],
  );
  const slash = useSlash({ id, draft, setDraft, input });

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
              execution: msg.execution ?? c.execution,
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
    if (direct || (chat.known && (term?.chat || term?.remote)) || !term?.running) return undefined;
    const timer = setInterval(() => call('chat:find', id).catch(() => {}), 2000);
    return () => clearInterval(timer);
  }, [direct, chat.known, term?.chat, term?.remote, term?.running, id]);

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
  }, [chat.items, pending.length]);

  // the newest message stays in view, unless the person scrolled up to read
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat.items, pending, live, term?.activity, term?.ask, active]);
  useEffect(() => {
    if (active && focused) input.current?.focus();
  }, [active, focused]);

  const running = Boolean(term?.running);
  // a chat of the app whose program ended is started again, where it was, by the next message
  const ended = !direct && !running;
  const canRestart = ended && term?.restartable;
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState('');
  const [plan, setPlan] = useState(null);
  const startedAt = term?.startedAt;
  const revision = term?.revision;
  useEffect(() => {
    if (!canRestart) return undefined;
    let active = true;
    call('chat:continuation', { id, workspaceId, revision, product, startedAt })
      .then((session) => active && setPlan({ startedAt, session }))
      .catch((err) => active && setPlan({ startedAt, error: err.message }));
    return () => {
      active = false;
    };
  }, [canRestart, id, workspaceId, revision, product, startedAt]);
  const ready = canRestart && plan?.startedAt === startedAt;
  const open = direct || running || (ready && !plan.error);
  const status = !canRestart
    ? 'This session has ended.'
    : !ready
      ? 'Checking the conversation…'
      : plan.error ||
        (plan.session
          ? `Send a message to resume this ${toolName} conversation.`
          : `Your next message starts a new ${toolName} conversation in this folder. Earlier messages won’t be sent.`);
  const working = (direct || running) && term?.activity === 'working';
  const asks = (direct || running) && term?.activity === 'waiting' && term?.why === 'asks';
  // the rows with each call's answer on it: what the tool is doing now, and how the last turn ended
  const rows = useMemo(() => pairedRows(chat.items), [chat.items]);
  const doing = working ? doingWords(rows) : '';
  const end = useMemo(() => turnEndOf(rows, working), [rows, working]);
  // the calls still going (a command without its answer, a sub-agent at work in the background): the pill
  const going = useMemo(() => (direct || running ? liveSteps(rows) : { steps: [], words: '' }), [rows, direct, running]);
  // when the turn began: the moment the tool started working, else the person's last message
  const [workSince, setWorkSince] = useState(null);
  useEffect(() => {
    if (!working) setWorkSince(null);
    else
      setWorkSince((had) => {
        if (had) return had;
        const asked = [...rows].reverse().find((r) => r.kind === 'user');
        const at = Date.parse(asked?.at || '');
        return Number.isFinite(at) && Date.now() - at < 6 * 3600 * 1000 ? at : Date.now();
      });
  }, [working, rows]);
  /** A file the tool named (often by its whole path) is opened in the app when it is inside this folder. */
  const openFile = useCallback(
    (file) => {
      if (!onOpenFile) return;
      const inside = insideFolder(file, dir);
      if (inside) onOpenFile(inside);
      else toast('That file is outside this folder.');
    },
    [onOpenFile, dir, toast],
  );
  const rowsContext = useMemo(
    () => ({ open: openSteps, toast, openFile: onOpenFile ? openFile : null, dir }),
    [openSteps, toast, openFile, onOpenFile, dir],
  );

  /** Enter: the message goes to the tool; while the tool works it joins the queue instead. `now`: sent at once (asked first). */
  const sending = useRef(false);
  const edits = useRef(0);
  // Some tools accept a launch and fail later, before recording the message.
  // Keep the text available without overwriting anything already being typed.
  useEffect(() => {
    if (!canRestart || term?.exitCode === 0) return;
    const failed = pending.find((p) => p.restart === startedAt);
    if (!failed) return;
    setPending((list) => list.filter((p) => p !== failed));
    setDraft((was) => (was ? failed.text + '\n' + was : failed.text));
    setRestartError('The tool stopped before confirming your message. Check the conversation before retrying.');
  }, [canRestart, term?.exitCode, pending, startedAt]);
  const send = async (now = false) => {
    const text = draft;
    const version = edits.current;
    if (!text.trim() || !open || sending.current) return;
    const el = input.current;
    const selection = [el.selectionStart, el.selectionEnd, el.selectionDirection];
    sending.current = true;
    setRestartError('');
    if (ended) setRestarting(true);
    slash.close();
    try {
      if (working) {
        const got = await askQueue('add', { text, revision: term?.revision });
        if (!got) return;
        if (now && got.list.length) setSendNow(got.list.at(-1));
      } else {
        const sent = ended
          ? await call('chat:restart', { id, text, workspaceId, revision, product, startedAt, session: plan.session })
          : await call('chat:send', { id, text, revision });
        if (ended ? !sent?.startedAt : sent !== true) throw Error('Message not sent. Review this session and retry.');
        stick.current = true;
        setPending((list) => [...list, { text, at: new Date().toISOString(), restart: sent.startedAt }]);
      }
      if (version === edits.current) setDraft((was) => (was === text ? '' : was));
    } catch (err) {
      if (ended) setRestartError(err.message);
      else toast(err.message);
    } finally {
      sending.current = false;
      setRestarting(false);
      if (el.isConnected && el.value === text && document.activeElement?.matches('.chat-form button[type=submit]')) {
        el.focus();
        el.setSelectionRange(...selection);
      }
    }
  };
  const [sendNow, setSendNow] = useState(null); // a message just queued with Cmd/Ctrl+Enter: ChatQueue asks before it interrupts
  /** Stop: the tool is stopped and the queue waits for the person's word (a stop is not "go on with the next"). */
  const stop = () => {
    if (queue.list.length) askQueue('hold');
    call('chat:stop', id).catch(() => {});
  };
  // the answer names the question it is for: the tool may have asked another one since this one was drawn
  const answer = (allow, more = {}) =>
    call('chat:answer', { id, allow, requestId: term.ask?.requestId, ...more }).catch((err) => toast(err.message));
  const setMode = (mode) =>
    call('chat:mode', { id, mode })
      .then((now) => onMode?.(now.mode))
      .catch((err) => toast(err.message));

  // the model picker: every installed tool's list, the conversation's own tool first; what the tool itself said
  // it offers when it is driven directly (term.models) is taken as it is
  const ownList =
    direct && Array.isArray(term?.models) && term.models.length ? { id: term.agent, models: term.models, fast: term.fast } : null;
  const toolsHere = useMemo(() => {
    const own = tools.find((t) => t.id === term?.agent);
    const list = [...(own ? [own] : term?.agent ? [{ id: term.agent, name: toolName }] : []), ...tools.filter((t) => t.id !== term?.agent)];
    return list;
  }, [tools, term?.agent, toolName]);
  const { tools: pickerTools, ask: askModels } = useToolModels(toolsHere, ownList);
  const ownTool = pickerTools.find((t) => t.id === term?.agent) || null;
  // what this conversation answers with: the person's choice (a chat of the app), else what the tool last said
  const models = ownList ? ownList.models : [];
  const chosenModel = models.some((m) => m.value === term?.wanted) ? term.wanted : models[0]?.value || '';
  const said = chat.usage?.model || term?.model || null;
  const pickerValue = {
    tool: term?.agent || '',
    model: direct ? chosenModel || null : said || ownTool?.current || null,
    effort: direct ? term?.effort || null : chat.usage?.effort || null,
    fast: false,
  };
  const [note, setNote] = useState(null); // the quiet line under the box after a choice
  useEffect(() => setNote(null), [id]);
  /** What choosing does, honestly: this tool takes it the way it allows; another tool starts a new conversation. */
  const choose = async (next) => {
    const pickedTool = pickerTools.find((t) => t.id === next.tool) || { id: next.tool, name: next.tool };
    const picked = modelOf(pickedTool, next.model);
    const effect = choiceEffect(
      { agent: term?.agent || null, direct, hasMessages: chat.items.length > 0 || pending.length > 0, running: direct || running, working },
      next,
    );
    const line = effectWords(effect, {
      toolName,
      pickedToolName: pickedTool.name,
      modelName: picked?.name || next.model || 'its own model',
      currentName: modelOf(ownTool, pickerValue.model)?.name || pickerValue.model || null,
    });
    call('tool:choose', { workspaceId, agent: next.tool, model: next.model, effort: next.effort, fast: next.fast }).catch(() => {});
    const startIt = () => onStartWith?.({ agent: next.tool, model: next.model, effort: next.effort, fast: next.fast });
    try {
      if (effect.kind === 'next-message') {
        // (a new model takes back a level it does not have by itself: the level is sent alone only when the model stays)
        if (next.model !== pickerValue.model) onModel?.(await call('chat:model', { id, model: next.model }));
        else if (next.effort !== pickerValue.effort) onModel?.(await call('chat:effort', { id, effort: next.effort }));
      } else if (effect.kind === 'typed') {
        await call('chat:model', { id, model: next.model, effort: next.effort, fast: next.fast });
      } else if (effect.kind === 'start') {
        // nothing was said here yet: that tool starts in this folder in place of this empty conversation
        onStartWith?.({ agent: next.tool, model: next.model, effort: next.effort, fast: next.fast, replace: id });
        return;
      }
      setNote({
        words: line.words,
        action:
          line.action && onStartWith
            ? { words: `Start a new conversation with ${pickedTool.name} in this folder`, onPress: startIt }
            : null,
      });
    } catch (err) {
      toast(err.message);
    }
  };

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
  const chooseFile = (file) => {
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

  const todos = todoListOf(chat.items);
  const placeholder = !open
    ? canRestart
      ? ready
        ? 'Chat unavailable'
        : 'Checking this chat…'
      : 'This session has ended'
    : working
      ? `Write the next message: it is sent when ${toolName} has finished`
      : 'Ask anything, @ or /';
  return (
    <div
      className={`term-pane chat place-${place} ${direct ? 'is-direct' : ''} ${cutClass(cut)}`}
      hidden={!active}
      onMouseDownCapture={onFocus}
      onKeyDownCapture={(event) => {
        // the keys of the find bar, anywhere in the conversation (the menu's "Find" opens it too)
        if (!isFindKeys(event)) return;
        event.preventDefault();
        openFind();
      }}
    >
      {finding > 0 && (
        <ChatFind
          asked={finding}
          items={chat.items}
          root={scroller}
          onOpen={setOpenSteps}
          onMoved={pauseScroll}
          onClose={() => {
            setFinding(0);
            setOpenSteps(NO_STEPS);
            input.current?.focus();
          }}
        />
      )}
      <div
        className="chat-scroll"
        ref={attachScroller}
        onScroll={(event) => {
          const el = event.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {restarting && !chat.known ? (
          <div className="empty chat-empty" role="status">
            Starting {toolName}…
          </div>
        ) : !chat.known && !ended && !pending.length ? (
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
            {ended && !chat.items.length && !pending.length && (
              <div className="chat-hello">
                <Icon name="message-square" size={26} />
                <h2>
                  {toolName} stopped{term.exitCode ? ' with an error' : ''}
                </h2>
                <p>No messages were available to display. Your files are still in this folder.</p>
              </div>
            )}
            {!ended && chat.items.length === 0 && pending.length === 0 && !working && (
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
            <ChatRowsContext.Provider value={rowsContext}>
              <ChatRows items={chat.items} />
            </ChatRowsContext.Provider>
            {!working && <EndLine end={end} />}
            {pending.map((p) => (
              <div
                key={p.at}
                className={`chat-msg is-user${ended ? '' : ' is-pending'}`}
                title={
                  ended
                    ? 'Sent to the tool'
                    : direct
                      ? 'Being given to the tool'
                      : 'Typed into the terminal; shown here as sent once the tool has read it'
                }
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
            {working && !live.text && !live.thinking && <WorkingRow since={workSince} now={doing} />}
            {ended && (
              <div className="chat-note" role="status">
                {status}
              </div>
            )}
          </div>
        )}
      </div>

      <LivePill live={going} />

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
                chooseFile(file);
              }}
            >
              <span className="chat-mention-name">{file.slice(file.lastIndexOf('/') + 1)}</span>
              <span className="chat-mention-dir">{file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : ''}</span>
            </button>
          ))}
        </div>
      )}
      <SlashPicker slash={slash} />
      {restartError && (
        <div className="chat-note" role="alert">
          {restartError}
        </div>
      )}
      <Composer
        draft={draft}
        setDraft={setDraft}
        inputRef={input}
        placeholder={placeholder}
        open={open}
        working={working}
        label={`Message ${toolName}`}
        onSend={send}
        onStop={stop}
        onPlus={() => {
          // the same as typing "@": the files of the folder are listed to choose from
          const text = `${draft}${draft && !/\s$/.test(draft) ? ' ' : ''}@`;
          setDraft(text);
          lookUp(text, text.length);
          requestAnimationFrame(() => {
            input.current?.focus();
            input.current?.setSelectionRange(text.length, text.length);
          });
        }}
        onChange={(event) => {
          edits.current++;
          setDraft(event.target.value);
          lookUp(event.target.value, event.target.selectionStart);
          slash.look(event.target.value, event.target.selectionStart);
        }}
        onBlur={() => {
          setMention(null);
          slash.close();
        }}
        onPaste={paste}
        onDrop={(event) => {
          // a file dropped on the message is written as its path, the way the terminal does it: the tool reads it
          const paths = [...event.dataTransfer.files].map((f) => desktop.pathOf(f)).filter(Boolean);
          if (!paths.length) return;
          event.preventDefault();
          insert(paths.map(quoted).join(' '));
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (slash.keyDown(event)) return;
          if (mention) {
            // the list of files has the arrows, Enter and Tab until it is closed
            const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (move) setMention((m) => m && { ...m, at: (m.at + move + m.list.length) % m.list.length });
            else if (event.key === 'Enter' || event.key === 'Tab') chooseFile(mention.list[mention.at]);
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
          // Cmd/Ctrl+Enter while the tool works: sent now, once the person has said yes to stopping it
          send(working && (event.metaKey || event.ctrlKey));
        }}
        toast={toast}
        // how much it asks: chosen here for a chat of the app; in the tool's own terminal otherwise
        mode={direct ? { kind: 'menu', mode: term.mode || 'ask', toolName, onChoose: setMode } : { kind: 'tool', toolName, onTerminal }}
        picker={term?.agent ? { tools: pickerTools, value: pickerValue, onChoose: choose, onOpen: askModels } : null}
        usage={chat.usage}
        note={note}
        above={
          <>
            {above && <div className="chat-above">{above}</div>}
            <ChatTodos list={todos} toolName={toolName} />
            <ChatQueue
              queue={queue}
              working={working}
              toolName={toolName}
              ask={(op, data) => askQueue(op, { ...data, revision: term?.revision })}
              sendNow={sendNow}
              onAsked={() => setSendNow(null)}
            />
          </>
        }
        under={{
          machine: where?.machine || null,
          folder: where?.folder || null,
          onFolder: where?.onFolder || null,
          branch: where?.branch || null,
          onBranch: where?.onBranch || null,
          end: (
            <>
              <span className="chat-billing">
                {chat.execution?.actual
                  ? 'Served ' + chat.execution.actual + ' · '
                  : term?.agent === 'codex' && chat.usage?.model
                    ? 'Context ' + chat.usage.model + ' · '
                    : ''}
                {chat.execution?.requested && 'Requested ' + chat.execution.requested + ' · '}
                {chat.execution?.apiKey && 'API key · '}
                Billing unavailable
              </span>
              <ForkControl
                term={term}
                workspaceId={workspaceId}
                active={active}
                name={chat.title || term?.topic || toolName}
                toolName={toolName}
                hasItems={chat.items.length > 0}
                toast={toast}
              />
              {/* (the ring in the box says how full the conversation is; a tool that names no limit is told in words) */}
              {chat.usage && !chat.usage.window && chat.usage.tokens > 0 && (
                <span className="chat-meta" title="What the tool said it had in front of it for its last answer">
                  {short(chat.usage.tokens)} tokens in the conversation
                </span>
              )}
              <ChatCost usage={chat.usage} toolName={toolName} />
              <ChatMore title={chat.title || term?.topic || null} toolName={toolName} items={chat.items} toast={toast} />
            </>
          ),
        }}
      />
    </div>
  );
}
