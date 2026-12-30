import GitReview from './GitReview.jsx';
/**
 * Workspace.jsx — one folder of work on this computer: its terminals (the coding tool, plain shells) and what changed
 * in it. A task of an Orkosi product also has the way back to Orkosi (hand back, or let Orkosi build it); any other
 * folder has commit, push and new branches in folders of their own.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import { call, desktop } from './desktop.js';
import TerminalView, { findIn } from './TerminalView.jsx';
import { showPage } from './bus.js';
import ChatView from './ChatView.jsx';
import { findInChat } from './ChatFind.jsx';
import { CommitDialog, HandBack, NoteDialog, PointDialog, PullDialog, RemoveDialog, WorktreeDialog } from './Dialogs.jsx';
import FileTabs, { useFileTabs } from './FileTabs.jsx';
import { useBrowserPane } from './BrowserTabs.jsx';
import AllChanges from './AllChanges.jsx';
import { useReviewNotes } from './ReviewNotes.jsx';
import Sessions from './Sessions.jsx';
import Schedules from './Schedules.jsx';
import Commands from './Commands.jsx';
import Kit from './Kit.jsx';
import Side from './Side.jsx';
import RemoteSide from './RemoteSide.jsx';
import { SentBack, TaskChip, TaskReport, useTaskState } from './TaskState.jsx';
import Told from './Told.jsx';
import { ChecksLine } from './OwnChecks.jsx';
import StartBox from './StartBox.jsx'; // the message box before a conversation has begun

const MOST_PANES = 4; // terminals drawn at one time

/** The name of this computer, asked once for the window (what stands under the message box). */
let machineName = null;
function useMachineName() {
  const [name, setName] = useState(machineName);
  useEffect(() => {
    if (machineName) return;
    call('machine:get')
      .then((m) => {
        machineName = m?.name || 'This computer';
        setName(machineName);
      })
      .catch(() => setName('This computer'));
  }, []);
  return name || 'This computer';
}

/** "~/work/sites/harbor/my-site" → "…/harbor/my-site": the top line names a folder by its last two names. */
export const shortPath = (dir) => {
  const parts = dir.split(/[\\/]/).filter(Boolean);
  return parts.length > 3 ? `…/${parts.slice(-2).join('/')}` : dir;
};

export default function Workspace({
  active,
  workspace,
  idea,
  setIdea,
  agents: toolsHere,
  allAgents,
  editors = [],
  home = '',
  defaultAgent,
  toolOpens = 'chat',
  showTerminal,
  pointed,
  wanted,
  onWanted,
  onPointed,
  command = null,
  toast,
  onChanged,
  onClosed,
  onAdded,
  startNow = false,
  onStarted = null,
}) {
  // a folder on another computer: the coding tools are the ones found there, not the ones of this computer
  const remote = workspace.remote || null;
  const agents = useMemo(
    () => (remote ? allAgents.filter((a) => (remote.tools || []).includes(a.id)) : toolsHere),
    [remote, allAgents, toolsHere],
  );
  const [terms, setTerms] = useState([]);
  const [shown, setShown] = useState(null);
  // a split: up to three more terminals drawn beside the first, and which of them the keys (and the next tab) go to
  const [beside, setBeside] = useState([]);
  const [pane, setPane] = useState(0);
  // how a split is laid out: beside each other, or one above the other (the person's last choice is kept)
  const [stacked, setStacked] = useState(() => localStorage.getItem('orkosi.splitStacked') === '1');
  const turnSplit = () =>
    setStacked((was) => {
      localStorage.setItem('orkosi.splitStacked', was ? '0' : '1');
      return !was;
    });
  // a coding tool's terminal drawn as a chat (its conversation as messages) or as the terminal it is; the last
  // choice is the one the next session opens with
  const [views, setViews] = useState({});
  const [status, setStatus] = useState(null);
  const files = useFileTabs(workspace.id, active);
  const { file, openFile } = files;
  const [sideHidden, setSideHidden] = useState(() => localStorage.getItem('orkosi.sideHidden') === '1');
  const toggleSide = () =>
    setSideHidden((was) => {
      localStorage.setItem('orkosi.sideHidden', was ? '0' : '1');
      return !was;
    });
  const [dialog, setDialog] = useState(null); // 'hand-back' | 'commit' | 'worktree' | 'sessions' | 'pull' | { remove: script }
  const [pushing, setPushing] = useState(false);
  const [pullRequest, setPullRequest] = useState(null);
  // the tool chosen here, else the one this workspace was opened with, else the person's usual one (the list of
  // tools found on the computer may arrive after this is drawn)
  const [picked, setAgent] = useState('');
  const agent = [picked, workspace.agent, defaultAgent].find((id) => agents.some((a) => a.id === id)) || agents[0]?.id || '';
  const [menu, setMenu] = useState(false);

  const loadStatus = useCallback(
    () =>
      call('ws:status', workspace.id)
        .then(setStatus)
        .catch(() => {}),
    [workspace.id],
  );

  const [listed, setListed] = useState(false); // the terminals this folder already has were asked for
  useEffect(() => {
    call('term:list', workspace.id).then((list) => {
      setTerms(list);
      setShown((s) => s || list[0]?.id || null);
      setListed(true);
    });
    loadStatus();
  }, [workspace.id, loadStatus]);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(loadStatus, 5000);
    return () => clearInterval(timer);
  }, [active, loadStatus]);
  // what Orkosi says about the task now, once it is no longer being built here
  const [task, loadTask] = useTaskState(workspace, active);
  const [retaking, setRetaking] = useState(false);
  // the pull request of the branch and its checks: asked of GitHub once a minute while this workspace is in front
  const [pull, setPull] = useState(null);
  const loadPull = useCallback(
    () =>
      call('ws:pull-request', workspace.id)
        .then(setPull)
        .catch(() => {}),
    [workspace.id],
  );
  useEffect(() => {
    if (!active) return undefined;
    loadPull();
    const timer = setInterval(loadPull, 60000);
    return () => clearInterval(timer);
  }, [active, loadPull]);
  useEffect(() => {
    const patch = (id, change) => setTerms((list) => list.map((t) => (t.id === id ? { ...t, ...change } : t)));
    const offExit = desktop.on('terminal:exit', (msg) => {
      patch(msg.id, { running: false, exitCode: msg.exitCode });
      if (msg.workspaceId === workspace.id) loadStatus();
    });
    const offActivity = desktop.on('terminal:activity', (msg) =>
      patch(msg.id, {
        activity: msg.activity,
        why: msg.why,
        ask: msg.ask || null,
        ...(msg.running ? { running: true, exitCode: null, startedAt: msg.startedAt, chat: msg.chat } : {}),
      }),
    );
    const offChat = desktop.on('terminal:chat', (msg) => patch(msg.id, { chat: true }));
    const offTopic = desktop.on('terminal:topic', (msg) => patch(msg.id, { topic: msg.topic }));
    const offSession = desktop.on('chat:session', (msg) => patch(msg.id, { session: msg.session }));
    const offModels = desktop.on('terminal:models', (msg) =>
      patch(msg.id, { models: msg.models, wanted: msg.wanted, effort: msg.effort || null, efforts: msg.efforts || [] }),
    );
    const offMode = desktop.on('terminal:mode', (msg) => patch(msg.id, { mode: msg.mode }));
    const offSite = desktop.on('terminal:site', (msg) => patch(msg.id, { site: msg.site }));
    return () => (offExit(), offActivity(), offChat(), offTopic(), offModels(), offSession(), offMode(), offSite());
  }, [workspace.id, loadStatus]);
  // a terminal the app started itself (a schedule's tool) joins the tabs of its folder
  useEffect(
    () =>
      desktop.on('terminal:started', (msg) => {
        if (msg.workspaceId !== workspace.id) return;
        call('term:list', workspace.id)
          .then((list) => setTerms((had) => [...had, ...list.filter((t) => !had.some((h) => h.id === t.id))]))
          .catch(() => {});
      }),
    [workspace.id],
  );
  // the terminal in front no longer asks for attention
  // the terminals that are drawn, in the order of their places
  const panes = [shown, ...beside.filter((id, i) => id !== shown && beside.indexOf(id) === i && terms.some((t) => t.id === id))].filter(
    Boolean,
  );
  const front = terms.find((t) => t.id === (panes[pane] || shown));
  const [focused, setFocused] = useState(() => document.hasFocus());
  useEffect(() => {
    const on = () => setFocused(true);
    const off = () => setFocused(false);
    window.addEventListener('focus', on);
    window.addEventListener('blur', off);
    return () => (window.removeEventListener('focus', on), window.removeEventListener('blur', off));
  }, []);
  // (why it waits is asked too: a tool that was answered and finished at once goes from "asks" to "finished"
  // without ever being drawn as working, and its mark would stay on the folder the person is looking at)
  useEffect(() => {
    if (active && focused && front?.activity === 'waiting') desktop.send('term:seen', front.id);
  }, [active, focused, front?.id, front?.activity, front?.why]);
  useEffect(() => {
    if (showTerminal) setShown(showTerminal);
  }, [showTerminal]);

  const split = panes.length > 1;
  /** Brings a terminal to the front: in a split it takes the place that was used last. */
  const show = (id) => {
    if (panes.includes(id)) return setPane(panes.indexOf(id));
    if (split && pane > 0 && pane < panes.length) return setBeside(panes.slice(1).map((had, i) => (i === pane - 1 ? id : had)));
    setPane(0);
    return setShown(id);
  };
  /** One more place in the split, for this terminal (the fourth place is taken over when all are in use). */
  const putBeside = (id) => {
    const others = panes.slice(1).filter((had) => had !== id);
    const next = others.length >= MOST_PANES - 1 ? [...others.slice(0, MOST_PANES - 2), id] : [...others, id];
    setBeside(next);
    setPane(next.indexOf(id) + 1);
  };
  /** A kept command, or a script of the project, in a new terminal of the folder (main/commands.js). */
  const runCommand = async (run) => {
    try {
      const made = await call('term:run', { workspaceId: workspace.id, ...run, cols: 110, rows: 32 });
      setTerms((list) => [...list, made]);
      show(made.id);
    } catch (err) {
      toast(err.message);
    }
  };
  /**
   * `session`: an earlier conversation to continue ({ agent, id }), by the tool that had it. A tool the app can
   * drive without a terminal opens as a chat of the app (main/direct-chat.js) unless `inTerminal` or the person's
   * setting says its terminal; "continue the last one" is something only the tool's terminal offers.
   */
  const start = async (kind, first = true, resume = false, aside = false, session = null, inTerminal = false, chosen = null) => {
    try {
      const input = session
        ? { agent: session.agent, session: session.id, first: false }
        : { agent: chosen?.agent || agent, first, resume };
      const asChat =
        kind === 'agent' &&
        !remote &&
        (!resume || Boolean(session)) &&
        !inTerminal &&
        toolOpens !== 'terminal' &&
        Boolean(allAgents.find((a) => a.id === input.agent)?.direct);
      // what the message box chose for this conversation: the model, how hard it thinks, its first message
      const picked = chosen
        ? {
            model: chosen.model || null,
            effort: chosen.effort || null,
            fast: chosen.fast === true,
            message: chosen.message || null,
            mode: chosen.mode || null,
          }
        : {};
      const made = asChat
        ? await call('chat:start', { workspaceId: workspace.id, agent: input.agent, session: input.session, first: input.first, ...picked })
        : await call('term:start', { workspaceId: workspace.id, kind, ...input, ...picked, cols: 110, rows: 32 });
      // an empty conversation this one takes the place of
      if (chosen?.replace) await close(chosen.replace);
      setTerms((list) => [...list, made]);
      if (aside) putBeside(made.id);
      else show(made.id);
      if (chosen?.agent && chosen.agent !== agent) setAgent(chosen.agent);
      return made;
    } catch (err) {
      toast(err.message);
      return null;
    }
  };
  /** A new conversation with the tool and model the message box chose (another tool cannot take over a running one). */
  const startWith = (what) => start('agent', !what.message && isTask, false, false, null, false, what);
  const close = async (id) => {
    await call('term:close', id).catch(() => {});
    setTerms((list) => {
      const rest = list.filter((t) => t.id !== id);
      // the first place is taken by the terminal that was beside it, else by the last one that is left
      setShown((s) => (s === id ? panes.find((had) => had !== id) || rest[rest.length - 1]?.id || null : s));
      return rest;
    });
    if (panes.includes(id)) {
      const next = panes.filter((had) => had !== id);
      setBeside(next.slice(1));
      setPane(0);
    }
  };
  const update = async () => {
    setMenu(false);
    try {
      const now = await call('ws:update', workspace.id);
      setStatus(now);
      toast(now.moved ? `${now.moved} newer ${now.moved === 1 ? 'commit' : 'commits'} brought in.` : 'Already up to date.', 'ok');
    } catch (err) {
      toast(err.message);
    }
  };
  /** What the review of the pull request asks for, or its failed checks, handed to the coding tool at work here. */
  const askAbout = async (about) => {
    if (!askTool) return;
    try {
      await call('ws:pr-ask', { id: workspace.id, terminal: askTool.id, about });
      show(askTool.id);
      toast(`Sent to ${askTool.name}.`, 'ok');
    } catch (err) {
      toast(err.message);
    }
  };
  const mute = () => {
    setMenu(false);
    call('ws:mute', { id: workspace.id, muted: !workspace.muted })
      .then(onChanged)
      .catch((err) => toast(err.message));
  };
  const giveBack = async () => {
    setMenu(false);
    if (!window.confirm('Let Orkosi build this task instead? The folder stays on this computer until you remove it.')) return;
    try {
      await call('ws:give-back', workspace.id);
      toast('Orkosi builds this task now.', 'ok');
      onChanged();
    } catch (err) {
      toast(err.message);
    }
  };
  /**
   * Removes the folder. `archive`: whether the project's own clean-up script runs first (undefined: not asked yet;
   * a project that has one is shown it before anything happens).
   */
  const remove = async (force = false, archive = undefined) => {
    setMenu(false);
    try {
      if (archive === undefined) {
        const script = await call('ws:archive', workspace.id);
        if (script) return setDialog({ remove: script });
      }
      await call('ws:remove', { id: workspace.id, force, archive: Boolean(archive) });
      onClosed();
    } catch (err) {
      const ask = isTask
        ? 'This folder holds work that was not handed back. Remove it anyway? The work is lost.'
        : 'This folder holds changes that are in no commit. Remove it anyway? They are lost.';
      if (err.code === 'UNSAVED_WORK' && window.confirm(ask)) return remove(true, Boolean(archive));
      if (err.code === 'ARCHIVE_FAILED' && window.confirm(`${err.message}\n\nRemove the folder without it?`)) return remove(force, false);
      if (!['UNSAVED_WORK', 'ARCHIVE_FAILED'].includes(err.code)) toast(err.message);
    }
    return undefined;
  };

  const push = async () => {
    setPushing(true);
    try {
      const now = await call('ws:push', workspace.id);
      setStatus(now);
      setPullRequest(now.pullRequestUrl || null);
      toast('The branch was sent.', 'ok');
      loadPull();
    } catch (err) {
      toast(err.message);
    } finally {
      setPushing(false);
    }
  };

  // a task that was just taken: the person's coding tool starts on its brief by itself, once (a folder that is only
  // opened again starts nothing)
  const startedNow = useRef(false);
  useEffect(() => {
    if (!startNow || startedNow.current || !listed || !agent) return;
    startedNow.current = true;
    onStarted?.();
    if (!terms.some((t) => t.kind === 'agent')) start('agent', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the folder's terminals are known
  }, [startNow, listed, agent]);

  /** A task the review sent back is taken again: same folder, a fresh brief with the reason, the tool started on it. */
  const buildAgain = async () => {
    setRetaking(true);
    try {
      await call('ws:open', { taskId: workspace.taskId, agent, productSlug: workspace.product });
      onChanged();
      if (agent) await start('agent', true);
    } catch (err) {
      toast(err.message);
    } finally {
      setRetaking(false);
    }
  };

  /** The project's own setup script, shown first, then run in a terminal of its own. */
  const runSetup = async () => {
    setMenu(false);
    try {
      const script = await call('ws:setup', workspace.id);
      if (!script) return toast('This project has no setup script.');
      const shownScript = script.length > 700 ? `${script.slice(0, 700)}\n…` : script;
      if (!window.confirm(`Run this project's setup script in this folder?\n\n${shownScript}`)) return;
      const made = await call('term:setup', { workspaceId: workspace.id, cols: 110, rows: 32 });
      setTerms((list) => [...list, made]);
      show(made.id);
    } catch (err) {
      toast(err.message);
    }
  };

  /** One more terminal beside the ones drawn: another that is already open, or a new plain terminal. */
  const addPane = () => {
    const other = [...terms].reverse().find((t) => !panes.includes(t.id));
    if (!other) return start('shell', false, false, true);
    return putBeside(other.id);
  };
  /** Terminals side by side, or one again. */
  const toggleSplit = () => {
    if (!split) return addPane();
    setBeside([]);
    return setPane(0);
  };
  const inFront = panes[pane] || shown;
  // the site a program of this folder says it serves (the last one a running terminal printed)
  const served = [...terms].reverse().find((t) => t.running && t.site) || null;
  const toolOf = (t) => allAgents.find((a) => a.id === t?.agent);
  // a tool whose conversation this app reads (Claude Code, Codex, Gemini CLI, Cursor Agent, opencode) can be a
  // chat; on another computer, only one whose file of lines is read through the same ssh (not a database there)
  const canChat = (t) => Boolean(t && t.kind === 'agent' && (t.remote ? toolOf(t)?.remoteChat : toolOf(t)?.canChat));
  /** Why a coding tool's conversation is not a chat, in one line; '' when it is, or when it is no coding tool. */
  const whyNoChat = (t) => {
    if (!t || t.kind !== 'agent' || canChat(t)) return '';
    const name = toolOf(t)?.name || t.title;
    if (t.remote && toolOf(t)?.canChat) return `${name} keeps its conversation in a database on ${remote?.host || 'the other computer'}.`;
    return `${name} keeps no conversation this app can read.`;
  };
  // a chat of the app has no terminal at all: the tool is driven directly. A tool whose conversation can be read
  // (Claude Code, Codex) opens as a chat unless the person chose the terminal in Settings; the choice made with the
  // switch is kept for that conversation, and is what the next one starts with
  const viewOf = (t) => {
    if (t?.direct) return 'chat';
    if (!canChat(t)) return 'terminal';
    const kept = views[t.id] || localStorage.getItem(`orkosi.toolView.${t.id}`) || localStorage.getItem('orkosi.toolView');
    if (kept === 'chat' || kept === 'terminal') return kept;
    // (the setting speaks of the tool the app can drive itself: a person who sends that one to its terminal reads
    // it there; any other tool whose conversation can be read, Codex among them, is read as a chat)
    const direct = Boolean(allAgents.find((a) => a.id === t.agent)?.direct);
    return toolOpens === 'terminal' && direct ? 'terminal' : 'chat';
  };
  const setView = (id, view) => {
    localStorage.setItem('orkosi.toolView', view);
    localStorage.setItem(`orkosi.toolView.${id}`, view);
    setViews((v) => ({ ...v, [id]: view }));
  };
  const frontTerm = terms.find((t) => t.id === inFront);
  // the coding tool a note from the editor goes to: the one in front, else the last one still running
  const toolTerm = [frontTerm, ...[...terms].reverse()].find((t) => t && t.kind === 'agent' && t.running);
  const askTool = toolTerm ? { id: toolTerm.id, name: allAgents.find((a) => a.id === toolTerm.agent)?.name || toolTerm.title } : null;

  // the tools of this computer that can draft a commit message or a pull request, the one used here first
  const drafters = allAgents.filter((a) => a.installed && a.canDraft).sort((a, b) => Number(b.id === agent) - Number(a.id === agent));
  const review = useReviewNotes({ workspaceId: workspace.id, enabled: !remote, tick: status, tool: askTool, toast });

  // the Build menu and its shortcuts act on the workspace in front
  const act = useRef(null);
  act.current = (action) => {
    if (['browser', 'address'].includes(action)) openFile(null);
    if (action === 'new-agent' && agents.length > 0) start('agent', isTask && !terms.some((t) => t.kind === 'agent'));
    else if (action === 'resume-agent' && tool?.canResume) start('agent', false, true);
    else if (action === 'new-agent' || action === 'new-terminal') start('shell');
    else if (action === 'close-terminal' && inFront) close(inFront);
    else if (action === 'split' && terms.length > 0) toggleSplit();
    else if (action === 'split-more' && terms.length > 0 && panes.length < MOST_PANES) addPane();
    else if (action === 'find') !file && !dialog && (viewOf(frontTerm) === 'terminal' ? findIn(inFront) : findInChat(inFront));
    else if (action === 'git-review' && workspace.repoDir && !remote) setDialog({ git: 'changes' });
    else if (action === 'sessions') setDialog('sessions');
    else if (action === 'schedules') setDialog('schedules');
    else if (action === 'commands') setDialog('commands');
    else if (action === 'kit') setDialog('kit');
    else if (action.startsWith('run:id:')) runCommand({ id: action.slice(7) });
    else if (action.startsWith('run:script:')) runCommand({ script: action.slice(11) });
    else if (action === 'orchestrate' && askTool) {
      // the tool at work is told the command exists; what it does with it is in its own terminal, in front of the person
      call('chat:send', {
        id: askTool.id,
        revision: askTool.revision,
        text: 'You can hand parts of this work to other coding tools, each in a branch and folder of its own, and read what they come to. Run "$ORKOSI_DESKTOP_CLI" help in this terminal and follow it.',
      })
        .then(() => toast(`Said to ${askTool.name}.`, 'ok'))
        .catch((err) => toast(err.message));
    } else if ((action === 'next-terminal' || action === 'previous-terminal') && terms.length > 1) {
      const at = terms.findIndex((t) => t.id === inFront);
      show(terms[(at + (action === 'next-terminal' ? 1 : terms.length - 1)) % terms.length].id);
    } else if (action === 'toggle-chat' && canChat(frontTerm) && !frontTerm.direct)
      setView(frontTerm.id, viewOf(frontTerm) === 'chat' ? 'terminal' : 'chat');
  };
  useEffect(() => (active ? desktop.on('menu:action', (action) => act.current(action)) : undefined), [active]);
  // what was chosen in "go to anything": something to do here, or a file to open
  const done = useRef(command?.n); // what was asked of the folder that was in front before is not asked of this one
  useEffect(() => {
    if (!command || command.n === done.current) return;
    done.current = command.n;
    if (command.file) openFile({ path: command.file, view: 'file', asked: command.n });
    else act.current(command.action);
  }, [command, openFile]);

  // an earlier conversation the search found in this folder: shown in the list of its conversations
  const [want, setWant] = useState(null);
  useEffect(() => {
    if (!wanted || wanted.workspaceId !== workspace.id) return;
    setWant({ agent: wanted.agent, id: wanted.id });
    setDialog('sessions');
    onWanted();
  }, [wanted, workspace.id, onWanted]);

  // asked of the other computer when its folder comes to the front: a tool installed there since, its branch now
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;
  const isRemote = Boolean(remote);
  useEffect(() => {
    if (!isRemote) return;
    call('remote:look', workspace.id)
      .then((now) => now && changedRef.current())
      .catch(() => {});
  }, [workspace.id, isRemote]);

  const isTask = workspace.kind !== 'folder';
  const building = isTask && workspace.state === 'building';
  // under the message box: the computer, the folder (shown on this computer on a press) and the branch (switched or
  // made in the git dialog, where this folder allows it)
  const machine = useMachineName();
  const whereUnder = {
    machine: remote ? remote.host : machine,
    folder: workspace.dir ? workspace.dir.split(/[\\/]/).filter(Boolean).pop() || workspace.title : workspace.title,
    onFolder: remote ? null : () => call('ws:reveal', workspace.id),
    branch: status?.branch || workspace.branch || null,
    onBranch: !remote && workspace.repoDir ? () => setDialog({ git: isTask || workspace.worktree ? 'changes' : 'branches' }) : null,
  };
  const tool = allAgents.find((a) => a.id === agent);
  const started = terms.some((t) => t.kind === 'agent');
  // the chosen tool opens as a chat of the app (no terminal), not as a program in a terminal
  const asChat = Boolean(tool?.direct) && !remote && toolOpens !== 'terminal';
  const changed = status ? status.files.length : 0;

  // one line at the top, as the coding apps have it: the name of the work with its conversations and terminals beside
  // it. What is done with the work (the folder, a branch, commit, push, hand back) stands over the message box while
  // a chat is in front, and in that line otherwise; what can be opened (a tool, a terminal, earlier conversations, a
  // schedule, commands) is listed beside the work, and in that line when the list is put away.
  const chatFront = Boolean(frontTerm && terms.length > 0 && viewOf(frontTerm) === 'chat' && !file && !split);
  const actions = (
    <div className="ws-actions no-drag">
      {chatFront && changed > 0 && (
        <button type="button" className="btn btn-sm ws-changes" onClick={() => openFile({ all: true })} title="Every change in one view">
          Changes <span className="side-count is-some">{changed}</span>
        </button>
      )}
      <TaskChip workspace={workspace} task={task} />
      <TaskReport workspace={workspace} />
      {remote ? (
        <span className="chip">On {remote.host}</span>
      ) : chatFront ? null : (
        <button
          type="button"
          className="btn btn-sm"
          title="Show the folder on this computer"
          onClick={() => call('ws:reveal', workspace.id)}
        >
          <Icon name="folder-open" /> Folder
        </button>
      )}
      {/* one filled button in the line: the next real action (hand a task still being built back; push what is ahead) */}
      {isTask ? (
        <button
          type="button"
          className={`btn btn-sm ${building ? 'btn-primary' : ''}`}
          title="Hand the task back to Orkosi"
          onClick={() => setDialog('hand-back')}
          disabled={!status || status.missing || (changed === 0 && status.ahead === 0)}
        >
          <Icon name="cloud-upload" /> Hand back
        </button>
      ) : (
        workspace.repoDir && (
          <>
            <button type="button" className="btn btn-sm" title="A new branch in a folder of its own" onClick={() => setDialog('worktree')}>
              <Icon name="git-branch" /> New branch
            </button>
            <button
              type="button"
              className="btn btn-sm"
              title="Commit the changes"
              onClick={() => setDialog('commit')}
              disabled={!status?.uncommitted}
            >
              <Icon name="check" /> Commit
            </button>
            {pullRequest && (
              <button
                type="button"
                className="btn btn-sm"
                title={`Open the ${pull?.gitlab ? 'merge' : 'pull'} request in your browser`}
                onClick={() => call('open:external', pullRequest)}
              >
                <Icon name="external-link" /> Open {pull?.gitlab ? 'merge' : 'pull'} request
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm ${!chatFront && status?.ahead > 0 ? 'btn-primary' : ''}`}
              onClick={push}
              disabled={pushing || !status?.branch}
            >
              <Icon name={pushing ? 'loader-circle' : 'upload'} className={pushing ? 'spin' : ''} /> Push
            </button>
          </>
        )
      )}
    </div>
  );
  // (many tabs: the strip scrolls, and the one in front is always within it)
  const browser = useBrowserPane({
    workspaceId: workspace.id,
    active: active && !remote,
    inFront,
    session: askTool && { ...askTool, chat: viewOf(toolTerm) === 'chat' },
    covered: Boolean(file || dialog || menu),
    toast,
    onShowSession: show,
  });
  const browserFront = browser.drawn && !browser.beside;
  const tabStrip = useRef(null);
  useEffect(() => {
    tabStrip.current?.querySelector('[role="tab"][aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [inFront, terms.length, browser.page?.id, browserFront]);
  const tabs = (
    <div
      className="tabs no-drag"
      role="tablist"
      onClickCapture={(e) => {
        if (e.target.closest('.browser-tab-main')) openFile(null);
      }}
      ref={tabStrip}
      style={{ '--tabs': terms.length + browser.pages.length }}
    >
      {terms.map((t) => (
        <div key={t.id} className={`tab ${!browserFront && panes.includes(t.id) ? 'is-active' : ''}`}>
          <button
            type="button"
            role="tab"
            aria-selected={!browserFront && t.id === inFront}
            className="tab-main"
            onClick={() => {
              openFile(null);
              show(t.id);
            }}
          >
            {t.kind === 'agent' || t.direct ? <ToolIcon tool={t.agent} name="" size={14} plain={!t.running} /> : <Icon name="terminal" />}
            <span className="tab-words" title={t.topic ? `${t.title}: ${t.topic}` : undefined}>
              {t.topic || t.title}
            </span>
            {t.running && t.activity === 'working' && <span className="pulse" title="Working" />}
            {t.activity === 'waiting' && t.id !== inFront && (
              <span className="dot dot-wait" title={t.why === 'done' ? 'Finished' : 'Asks for you'} />
            )}
            {!t.running && !t.restartable && !t.direct && (
              <span className="tab-ended" title="Ended">
                <Icon name="circle-stop" size={12} />
              </span>
            )}
          </button>
          <button type="button" className="tab-x" aria-label={`Close ${t.title}`} onClick={() => close(t.id)}>
            <Icon name="x" size={12} />
          </button>
        </div>
      ))}
      {browser.tabs}
      <div className="tabs-actions">
        {canChat(frontTerm) && !frontTerm.direct && (
          <div className="seg" role="group" aria-label="How this session is shown">
            {[
              ['chat', 'Chat', 'message-square'],
              ['terminal', 'Terminal', 'terminal'],
            ].map(([view, words, icon]) => (
              <button
                key={view}
                type="button"
                className={viewOf(frontTerm) === view ? 'is-on' : ''}
                aria-pressed={viewOf(frontTerm) === view}
                onClick={() => setView(frontTerm.id, view)}
              >
                <Icon name={icon} size={12} /> {words}
              </button>
            ))}
          </div>
        )}
        {whyNoChat(frontTerm) && (
          <>
            {/* a coding tool whose conversation cannot be read: the choice stays, Chat cannot be pressed, and
                the line above the terminal says why; the terminal is what is shown */}
            <div className="seg" role="group" aria-label="How this session is shown">
              <button type="button" disabled title={whyNoChat(frontTerm)}>
                <Icon name="message-square" size={12} /> Chat
              </button>
              <button type="button" className="is-on" aria-pressed="true">
                <Icon name="terminal" size={12} /> Terminal
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
  const toolbar = (
    <div className="ws-tools no-drag">
      {!remote && (
        <span className="browser-tool" onClickCapture={() => openFile(null)}>
          {browser.button}
        </span>
      )}
      {agents.length > 0 && (
        <>
          <select
            className={`input select select-sm ${agents.length === 1 ? 'is-only' : ''}`}
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            aria-label="Coding tool"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-sm" onClick={() => start('agent', isTask && !started)}>
            <Icon name="plus" />
            <span>
              <span className="tool-words">New </span>
              <span className="tool-which">{tool?.name || 'Tool'}</span>
              <span className="tool-words"> session</span>
            </span>
          </button>
        </>
      )}
      {served && (
        <button
          type="button"
          className="icon-btn"
          aria-label="Preview"
          title={`Open ${served.site} in the preview`}
          onClick={() =>
            call('browser:open', { workspaceId: workspace.id, url: served.site, inWindow: true }).catch((err) => toast(err.message))
          }
        >
          <Icon name="external-link" />
          <span className="tool-words">Preview</span>
        </button>
      )}
      {!remote && allAgents.some((a) => a.canChat) && (
        <button
          type="button"
          className="icon-btn"
          aria-label="Earlier conversations"
          title="Earlier conversations in this folder"
          onClick={() => setDialog('sessions')}
        >
          <Icon name="clock" />
          <span className="tool-words">Earlier conversations</span>
        </button>
      )}
      {agents.length > 0 && (
        <button
          type="button"
          className="icon-btn"
          aria-label="On a schedule"
          title="Start a tool here at set times, or when something happens"
          onClick={() => setDialog('schedules')}
        >
          <Icon name="calendar-clock" />
          <span className="tool-words">On a schedule</span>
        </button>
      )}
      <button
        type="button"
        className="icon-btn"
        aria-label="Commands"
        title="Run a command of this project"
        onClick={() => setDialog('commands')}
      >
        <Icon name="play" />
        <span className="tool-words">Commands</span>
      </button>
      <button type="button" className="icon-btn" aria-label="New terminal" title="New terminal" onClick={() => start('shell')}>
        <Icon name="terminal" />
        <span className="tool-words">New terminal</span>
      </button>
      {terms.length > 0 && (
        <button
          type="button"
          className={`icon-btn ${split ? 'is-on' : ''}`}
          aria-label="Two terminals side by side"
          title={split ? 'Back to one terminal' : 'Two terminals side by side'}
          aria-pressed={split}
          onClick={toggleSplit}
        >
          <Icon name="copy" />
          <span className="tool-words">Side by side</span>
        </button>
      )}
      {split && (
        <button
          type="button"
          className={`icon-btn ${stacked ? 'is-on' : ''}`}
          aria-label="One above the other"
          title={stacked ? 'Beside each other again' : 'One above the other'}
          aria-pressed={stacked}
          onClick={turnSplit}
        >
          <Icon name={stacked ? 'columns-3' : 'rows-3'} />
          <span className="tool-words">One above the other</span>
        </button>
      )}
      {split && panes.length < MOST_PANES && (
        <button
          type="button"
          className="icon-btn"
          aria-label="One more beside these"
          title="One more terminal beside these"
          onClick={addPane}
        >
          <Icon name="plus" />
          <span className="tool-words">One more beside these</span>
        </button>
      )}
    </div>
  );
  const toolsInList = !remote && !sideHidden;

  return (
    <div className="ws">
      <header className="bar drag">
        <div className="ws-head">
          <div className="bar-title">{workspace.title}</div>
          <div className="task-meta">
            {isTask ? (
              <>
                {workspace.product} · #{workspace.taskId} · <span className="mono">{workspace.branch}</span>
              </>
            ) : remote ? (
              <span className="mono" title="On another computer, through your own ssh">
                {remote.host}:{remote.dir}
                {remote.branch ? ` · ${remote.branch}` : ''}
              </span>
            ) : (
              <>
                <span className="mono" title={workspace.dir}>
                  {shortPath(home && workspace.dir.startsWith(home) ? `~${workspace.dir.slice(home.length)}` : workspace.dir)}
                </span>
                {status?.branch ? (
                  <>
                    {' '}
                    · <span className="mono">{status.branch}</span>
                  </>
                ) : null}
              </>
            )}
          </div>
        </div>
        {!remote && workspace.repoDir && (
          <button
            type="button"
            className="icon-btn no-drag"
            aria-label="Git history and changes"
            title={'Git history and changes · ' + (status?.branch || 'Branches')}
            onClick={() => setDialog({ git: isTask || workspace.worktree ? 'changes' : 'branches' })}
          >
            <Icon name="git-branch" />
          </button>
        )}
        {tabs}
        <div className="bar-group no-drag">
          {!toolsInList && toolbar}
          {!chatFront && actions}
          <div className="menu-wrap">
            <button type="button" className="icon-btn" aria-label="More" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <Icon name="ellipsis" />
            </button>
            {menu && (
              <div className="menu" role="menu">
                {isTask && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => (setMenu(false), showPage('tasks', workspace.taskId ? { task: workspace.taskId } : {}))}
                  >
                    <Icon name="list-todo" /> Show this task in Orkosi
                  </button>
                )}
                {!remote && (
                  <button type="button" role="menuitem" onClick={() => (setMenu(false), call('ws:reveal', workspace.id))}>
                    <Icon name="folder-open" /> Show the folder on this computer
                  </button>
                )}
                {(remote ? [] : editors).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    role="menuitem"
                    onClick={() => (
                      setMenu(false),
                      call('ws:open-editor', { id: workspace.id, editor: e.id }).catch((err) => toast(err.message))
                    )}
                  >
                    <Icon name="external-link" /> Open in {e.name}
                  </button>
                ))}
                {!isTask && status?.branch && (
                  <button type="button" role="menuitem" onClick={update}>
                    <Icon name="refresh-cw" /> Get the latest of this branch
                  </button>
                )}
                {status?.setup && (
                  <button type="button" role="menuitem" onClick={runSetup}>
                    <Icon name="package" /> Run the project&apos;s setup
                  </button>
                )}
                {tool?.canResume && (
                  <button type="button" role="menuitem" onClick={() => (setMenu(false), start('agent', false, true))}>
                    <Icon name="undo-2" /> Continue the last {tool.name} session
                  </button>
                )}
                {asChat && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => (setMenu(false), start('agent', isTask && !started, false, false, null, true))}
                  >
                    <Icon name="terminal" /> {tool.name} in its terminal
                  </button>
                )}
                {building && (
                  <button type="button" role="menuitem" onClick={giveBack}>
                    <Icon name="undo-2" /> Let Orkosi build it
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setDialog('note'))}>
                  <Icon name="message-square" /> {workspace.note ? 'Change the note' : 'Write a note'}
                </button>
                <button type="button" role="menuitem" onClick={mute}>
                  <Icon name={workspace.muted ? 'bell' : 'bell-off'} /> {workspace.muted ? 'Unmute this folder' : 'Mute this folder'}
                </button>
                <button type="button" role="menuitem" onClick={() => remove(false)}>
                  <Icon name="trash-2" /> {isTask || workspace.worktree ? 'Remove the folder' : 'Remove from this list'}
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            className={`icon-btn ${sideHidden ? '' : 'is-on'}`}
            aria-label="The list of this folder"
            aria-pressed={!sideHidden}
            title={sideHidden ? 'Show the changes and files of this folder' : 'Hide the changes and files of this folder'}
            onClick={toggleSide}
          >
            <Icon name="panel-right" />
          </button>
        </div>
      </header>

      <SentBack workspace={workspace} task={task} busy={retaking} onAgain={buildAgain} />
      <Told workspace={workspace} tool={tool} onOpen={(path) => openFile({ path, view: 'file', asked: Date.now() })} />
      <ChecksLine workspace={workspace} />
      <div className={`ws-body ${sideHidden ? 'no-side' : ''}`}>
        <div className={'ws-terms ' + browser.className}>
          {/* a coding tool whose conversation this app cannot read: one line says why, above its terminal */}
          {whyNoChat(frontTerm) && <div className="chat-why">{whyNoChat(frontTerm)}</div>}
          <div className={`term-stack ${split ? `is-split panes-${panes.length} ${stacked ? 'is-stacked' : ''}` : ''}`}>
            {terms.length === 0 ? (
              <div className="empty">
                {tool ? <ToolIcon tool={tool.id} name="" size={28} /> : <Icon name="bot" size={28} />}
                <h2>
                  {tool
                    ? `Start ${tool.name} ${isTask ? 'on this task' : workspace.issue ? `on issue #${workspace.issue.number}` : workspace.linear ? `on ${workspace.linear.id}` : workspace.pull ? `on ${workspace.pull.gitlab ? 'merge request !' : 'pull request #'}${workspace.pull.number}` : 'in this folder'}`
                    : 'Open a terminal in this folder'}
                </h2>
                <p>
                  {tool
                    ? remote
                      ? `${tool.name} runs on ${remote.host}, in this folder there, through your own ssh. It is your own tool and your own sign-in on that computer.`
                      : `${tool.name} opens in this ${isTask ? "task's folder with the brief of the task" : 'folder'}. It is your own tool and your own sign-in${asChat ? '' : ': if it is not signed in, it asks in its terminal'}.`
                    : remote
                      ? `None of the coding tools this app knows was found on ${remote.host}. You can still work in a terminal there.`
                      : 'No coding tool was found on this computer. You can still work in a plain terminal, or install a tool (Settings shows how).'}
                </p>
                {tool ? (
                  <div className="row">
                    <button type="button" className="btn btn-primary btn-lg" onClick={() => start('agent', true)}>
                      <ToolIcon tool={tool.id} name="" size={15} plain /> Start {tool.name}
                    </button>
                    {asChat && (
                      <button
                        type="button"
                        className="btn btn-lg"
                        title={`${tool.name} as the program it is, in a terminal of this folder`}
                        onClick={() => start('agent', true, false, false, null, true)}
                      >
                        <Icon name="terminal" /> In its terminal
                      </button>
                    )}
                  </div>
                ) : (
                  <button type="button" className="btn btn-primary btn-lg" onClick={() => start('shell')}>
                    <Icon name="terminal" /> Open a terminal
                  </button>
                )}
                {/* the same message box as a conversation's: the tool and its model are chosen in it, and sending starts the tool */}
                {tool && !remote && (
                  <StartBox
                    workspaceId={workspace.id}
                    idea={idea}
                    setIdea={setIdea}
                    tools={agents}
                    agent={agent}
                    onAgent={setAgent}
                    isTask={isTask}
                    toast={toast}
                    under={whereUnder}
                    onStart={async (what) => {
                      if (!(await startWith(what))) throw new Error(`${tool.name} did not start.`);
                    }}
                  />
                )}
              </div>
            ) : (
              terms.map((t) => {
                const place = panes.indexOf(t.id); // where it is drawn: 0 is the first place, -1 nowhere
                const drawn = active && place >= 0 && !browserFront;
                const chat = viewOf(t) === 'chat';
                const onFocus = () => setPane(Math.max(0, place));
                // the terminal stays (it is where the tool runs); the chat is drawn in its place. A chat of the app has
                // no terminal: the tool is driven directly
                return [
                  !t.direct && (
                    <TerminalView
                      key={t.id}
                      id={t.id}
                      active={drawn && !chat}
                      focused={drawn && !file && t.id === inFront && !chat}
                      place={split ? place : 0}
                      onFocus={onFocus}
                    />
                  ),
                  chat && (
                    <ChatView
                      key={`chat-${t.id}`}
                      id={t.id}
                      workspaceId={workspace.id}
                      active={drawn}
                      focused={drawn && !file && t.id === inFront}
                      place={split ? place : 0}
                      term={t}
                      product={workspace.product || null}
                      toolName={allAgents.find((a) => a.id === t.agent)?.name || t.title}
                      above={chatFront && t.id === inFront ? actions : null}
                      toast={toast}
                      where={whereUnder}
                      tools={agents}
                      onStartWith={startWith}
                      dir={workspace.dir}
                      onOpenFile={(path) => openFile({ path, view: 'file', asked: Date.now() })}
                      onTerminal={() => (t.direct ? start('shell') : setView(t.id, 'terminal'))}
                      onMode={(mode) => setTerms((list) => list.map((had) => (had.id === t.id ? { ...had, mode } : had)))}
                      onModel={(now) =>
                        setTerms((list) =>
                          list.map((had) =>
                            had.id === t.id
                              ? {
                                  ...had,
                                  wanted: now.wanted,
                                  models: now.models,
                                  effort: now.effort,
                                  efforts: now.efforts,
                                  session: now.session,
                                }
                              : had,
                          ),
                        )
                      }
                      onFocus={onFocus}
                    />
                  ),
                ];
              })
            )}
          </div>
          {browser.pane}
          {file?.all && (
            <AllChanges
              workspaceId={workspace.id}
              tick={status}
              review={review}
              tool={askTool}
              toast={toast}
              onOpen={(path) => openFile({ path, view: 'changes', asked: Date.now() })}
              onClose={() => openFile(null)}
            />
          )}
          <FileTabs
            state={files}
            workspaceId={workspace.id}
            tick={workspace.remote ? null : status}
            tool={askTool}
            review={review}
            toast={toast}
            onSaved={loadStatus}
          />
        </div>

        {remote ? (
          <RemoteSide
            workspace={workspace}
            remote={remote}
            agents={agents}
            busy={terms.filter((t) => t.running && t.activity === 'working').length}
            brought={terms.filter((t) => t.running && t.forward)}
            onStarted={(made) => {
              setTerms((list) => (list.some((t) => t.id === made.id) ? list : [...list, made]));
              show(made.id);
            }}
            onChanged={onChanged}
            onOpen={(path, _view, line) => openFile({ path, view: 'file', line, asked: Date.now() })}
            toast={toast}
          />
        ) : (
          <Side
            workspaceId={workspace.id}
            status={status}
            open={file?.all || file?.path || null}
            review={review}
            onOpenAll={() => openFile({ all: true })}
            pull={pull}
            tool={askTool}
            onAsk={askAbout}
            onPull={() => setDialog('pull')}
            onRemove={workspace.worktree && !isTask ? () => remove(false) : null}
            onRefresh={() => (loadStatus(), loadPull(), loadTask())}
            onOpen={(path, view, line) => openFile({ path, view, line, asked: Date.now() })}
            toast={toast}
            name={isTask ? workspace.product : workspace.title}
            tools={toolsInList ? toolbar : null}
          />
        )}
      </div>

      {dialog?.git && (
        <GitReview
          workspace={workspace}
          initial={dialog.git}
          onClose={() => setDialog(null)}
          onChanged={() => {
            loadStatus();
            loadPull();
          }}
        />
      )}
      {dialog === 'hand-back' && status && (
        <HandBack
          workspace={workspace}
          status={status}
          tool={askTool}
          toast={toast}
          onCancel={() => setDialog(null)}
          onAsked={(asked) => {
            setDialog(null);
            show(asked.id);
            toast(`Gave the failures to ${asked.name}.`, 'ok');
          }}
          onDone={() => {
            setDialog(null);
            toast('Handed back. Orkosi runs its checks and review now.', 'ok');
            onChanged();
          }}
        />
      )}
      {dialog === 'commit' && status && (
        <CommitDialog
          workspace={workspace}
          status={status}
          tool={askTool}
          drafters={drafters}
          toast={toast}
          onCancel={() => setDialog(null)}
          onAsked={(asked) => {
            setDialog(null);
            show(asked.id);
            toast(`Asked ${asked.name} to commit.`, 'ok');
          }}
          onDone={(now) => {
            setDialog(null);
            setStatus(now);
          }}
        />
      )}
      {dialog === 'sessions' && (
        <Sessions
          workspace={workspace}
          allAgents={allAgents}
          initial={want}
          onClose={() => (setDialog(null), setWant(null))}
          onShow={(id) => {
            setDialog(null);
            show(id);
          }}
          onContinue={(session) => {
            setDialog(null);
            start('agent', false, true, false, session);
          }}
        />
      )}
      {pointed && !dialog && (
        <PointDialog
          pointed={pointed}
          tool={askTool}
          toast={toast}
          onCancel={onPointed}
          onDone={() => {
            toast(`Said to ${askTool.name}.`, 'ok');
            onPointed();
          }}
        />
      )}
      {dialog === 'kit' && <Kit workspace={workspace} toast={toast} onClose={() => setDialog(null)} />}
      {dialog === 'commands' && (
        <Commands
          workspace={workspace}
          toast={toast}
          onClose={() => setDialog(null)}
          onRun={(run) => {
            setDialog(null);
            runCommand(run);
          }}
        />
      )}
      {dialog === 'schedules' && (
        <Schedules
          workspace={workspace}
          agents={agents}
          defaultAgent={agent}
          toast={toast}
          onClose={() => setDialog(null)}
          onShow={(id) => {
            setDialog(null);
            show(id);
          }}
          onFolder={(id) => (setDialog(null), onAdded({ id }))}
        />
      )}
      {dialog?.remove && (
        <RemoveDialog
          script={dialog.remove}
          onCancel={() => setDialog(null)}
          onDone={(run) => {
            setDialog(null);
            remove(false, run);
          }}
        />
      )}
      {dialog === 'note' && (
        <NoteDialog
          workspace={workspace}
          toast={toast}
          onCancel={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            onChanged();
          }}
        />
      )}
      {dialog === 'pull' && status && (
        <PullDialog
          workspace={workspace}
          status={status}
          gitlab={Boolean(pull?.gitlab)}
          drafters={drafters}
          toast={toast}
          onCancel={() => setDialog(null)}
          onDone={(now) => {
            setDialog(null);
            setPull(now);
            toast(now?.gitlab ? 'The merge request is open.' : 'The pull request is open.', 'ok');
          }}
        />
      )}
      {dialog === 'worktree' && (
        <WorktreeDialog
          workspace={workspace}
          status={status}
          toast={toast}
          onCancel={() => setDialog(null)}
          onDone={(made) => {
            setDialog(null);
            onAdded(made);
          }}
        />
      )}
    </div>
  );
}
