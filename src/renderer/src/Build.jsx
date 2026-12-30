/**
 * Build.jsx — "Build on this computer". At the top of the left bar: a new task, a new chat, and one list of the work
 * (the folders on this computer and the tasks of the product in front, one line each under the day it was last
 * touched). Beside it the one in front, with the person's own coding tool at work in it; with nothing in front, the
 * steps to a first task built here (Welcome.jsx). A folder of the person's own works without an Orkosi connection;
 * a task needs one.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Mark } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import { call, desktop, STATUS_WORDS, OWN_WORDS } from './desktop.js';
import Workspace from './Workspace.jsx';
import Palette from './Palette.jsx';
import Search from './Search.jsx';
import ProviderUsage from './ProviderUsage.jsx';
import { TaskMark, taskRun, LocalRun } from './TaskExecution.jsx';
import Usage from './Usage.jsx';
import Board from './Board.jsx';
import Cleanup from './Cleanup.jsx';
import { NeedDialog, NeedsList, useNeeds } from './Needs.jsx';
import { RemoteDialog } from './Dialogs.jsx';
import NewTask from './NewTask.jsx';
import OwnToolAsk from './OwnToolAsk.jsx';
import StopAsk from './StopAsk.jsx';
import { ReadyAsk } from './Ready.jsx';
import { onBuildTaskHere, onLocalIdea, onStartChat, showPage } from './bus.js';
import { FINDABLE } from './orkosi/nav.js';
import Welcome from './Welcome.jsx';
import RowMarks, { useUnread } from './RowMarks.jsx';
import RowState, { stateOf } from './RowState.jsx';
import { NameField, PinMark, PinnedGroup, RowMenu, keepName, togglePin, useChatMarks } from './ChatMarks.jsx';
import { lineKey, rowKey, shownName, splitPinned, stalePins } from './chat-marks.js';
import { ageOf, byDay, farStateOf, groupLineOf, groupsOf, linesOf, stepsOf, whoOf } from './worklist.js';
import { api, listOf } from './orkosi/api.js';
import ProductFace from './ProductFace.jsx';
import { Face } from './orkosi/screens/account/_face.jsx';

/**
 * How long a task Orkosi was asked to stop is waited for. Its builder holds a paused task for about a quarter of an
 * hour before it lets go (the platform's task_pause_hold_seconds), counted from where its own step stood: 15
 * minutes three times and 18 minutes once were measured. So the quarter hour is what the person is told to expect,
 * never the moment the app gives up: the wait ends when the task is taken, when Orkosi answers anything other than
 * "my builder still has it", or after two hours. Past the usual time the task is asked for less often.
 */
const LET_GO_MS = 2 * 60 * 60 * 1000;
const LET_GO_USUAL_MS = 20 * 60 * 1000;
const WAITING_KEY = 'orkosi.waitingForOrkosi';
/** The tasks that were waited for when the app was last open, while their wait still runs. */
function waitingKept() {
  try {
    const kept = JSON.parse(localStorage.getItem(WAITING_KEY) || '[]');
    return Array.isArray(kept) ? kept.filter((t) => Number.isInteger(Number(t?.id)) && Number(t.letGoBy) > Date.now()) : [];
  } catch {
    return [];
  }
}

/**
 * The first screen of this place while the computer has no key: signed in, one press makes it (no code, no page);
 * without an account, a key can be pasted or a folder opened as it is.
 */
function Connect({ state, onState, toast, onFolder }) {
  const [busy, setBusy] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');

  const start = () => {
    setBusy(true);
    call('connect:start')
      .then(onState)
      .catch((err) => toast(err.message))
      .finally(() => setBusy(false));
  };
  const paste = (event) => {
    event.preventDefault();
    call('connect:paste', pasted)
      .then(onState)
      .catch((err) => toast(err.message));
  };

  return (
    <div className="empty">
      <Icon name="laptop" size={28} />
      <h2>Build your products on this computer</h2>
      <p>
        Take a task of one of your Orkosi products, let the coding tool you already use build it in a folder here, and hand the work back.
        Orkosi checks it, reviews it and ships it as it does for every task.
      </p>
      {state.signedIn ? (
        <button type="button" className="btn btn-primary btn-lg" onClick={start} disabled={busy}>
          <Icon name={busy ? 'loader-circle' : 'plug'} className={busy ? 'spin' : ''} /> Connect this computer
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-lg"
          onClick={() => call('session:without-account', false).then(() => location.reload())}
        >
          <Icon name="log-in" /> Sign in to Orkosi
        </button>
      )}
      {pasting ? (
        <form className="row paste" onSubmit={paste}>
          <input
            className="input mono"
            placeholder="ak_…"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            aria-label="Orkosi key"
            autoFocus
          />
          <button type="submit" className="btn" disabled={!pasted.trim()}>
            Use this key
          </button>
        </form>
      ) : (
        <div className="row">
          <button type="button" className="link" onClick={() => setPasting(true)}>
            I have an Orkosi key
          </button>
          <button type="button" className="link" onClick={onFolder}>
            Open a folder without connecting
          </button>
        </div>
      )}
    </div>
  );
}

const keptJson = (name, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(name) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
};
/** How many lines a group shows before "N more". */

const GROUP_LINES = 6;

const keptFlag = (name) => {
  try {
    return localStorage.getItem(name) === '1';
  } catch {
    return false;
  }
};

/** The work on this computer in front (what is chosen in "go to anything" from a page of Orkosi is shown there). */
const toWork = () => call('app:set-tab', 'build').catch(() => {});

export default function BuildTab(props) {
  const { state, front, catalog, refreshCatalog, chooseProduct } = props;
  const [available, setAvailable] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [all, setAll] = useState([]);
  const { local, setLocal } = props;
  useEffect(() => setLocal(null), [front?.slug, setLocal]);
  const [handoff, setHandoff] = useState(null);
  const [letGo, setLetGo] = useState(waitingKept);
  useEffect(() => {
    localStorage.setItem(
      WAITING_KEY,
      JSON.stringify(letGo.map(({ id, title, product_slug, letGoBy }) => ({ id, title, product_slug, letGoBy }))),
    );
  }, [letGo]);
  const storageKey = 'orkosi.buildProduct:' + props.origin;
  const [picked, setPicked] = useState(() => localStorage.getItem(storageKey));
  const loadWorkspaces = useCallback(
    () =>
      call('ws:list')
        .then(setAll)
        .catch(() => {}),
    [],
  );
  const loadProducts = useCallback(async () => {
    try {
      if (state.signedIn) await refreshCatalog();
      else if (state.connected) setAvailable(await call('orkosi:products'));
      setLoadError('');
    } catch (err) {
      setAvailable([]);
      setLoadError(err.message);
    }
  }, [state.signedIn, state.connected, refreshCatalog]);
  useEffect(() => {
    if (!state.signedIn && state.connected) loadProducts();
  }, [state.signedIn, state.connected, loadProducts]);
  const products = state.signedIn ? catalog : state.connected ? available : null;
  const known = front || products?.find((p) => p.slug === picked) || products?.[0];
  // Unlinked work stays accessible. If a product is offline or archived, keep its
  // folders together by their saved slug without allowing new server tasks there.
  const extras = [...new Set(all.map((w) => w.product || ''))].filter((slug) => !products?.some((p) => p.slug === slug));
  const [idea, setIdea] = useState(null);
  const { onState, toast } = props;
  useEffect(
    () =>
      onLocalIdea(({ folder, words }) => {
        setAll((rows) => [...rows.filter((row) => row.id !== folder.id), folder]);
        setLocal({ front: known?.slug, slug: '' });
        setIdea({ id: folder.id, words });
        call('app:set-tab', 'build')
          .then(onState)
          .catch((err) => toast(err.message));
      }),
    [known?.slug, setLocal, onState, toast],
  );
  const localSlug = local && local.front === known?.slug && extras.includes(local.slug) ? local.slug : null;
  useEffect(() => {
    if (local && localSlug === null) setLocal(null);
  }, [local, localSlug, setLocal]);
  const product = localSlug === null ? known?.slug || '' : '';
  const folderProduct = localSlug ?? product;
  const selected = product ? known : folderProduct ? { slug: folderProduct } : null;
  const workspaces = useMemo(() => all.filter((w) => (w.product || '') === folderProduct), [all, folderProduct]);
  const select = (slug) => {
    if (extras.includes(slug)) return setLocal({ front: known?.slug, slug });
    setLocal(null);
    if (state.signedIn) chooseProduct(slug);
    else {
      localStorage.setItem(storageKey, slug);
      setPicked(slug);
    }
  };
  const onlyUnassigned = front && extras.length === 1 && extras[0] === '';
  const picker = !onlyUnassigned && Boolean((!front && products?.length) || (extras.length && (known || extras.some(Boolean)))) && (
    <select className="input select" value={folderProduct} onChange={(e) => select(e.target.value)} aria-label="Product">
      {(front ? [front] : products || []).map((p) => (
        <option key={p.slug} value={p.slug}>
          {p.name || p.slug}
        </option>
      ))}
      {!known && !extras.includes('') && <option value="">Unassigned</option>}
      {extras.map((slug) => (
        <option key={slug} value={slug}>
          {slug || 'Unassigned'}
        </option>
      ))}
    </select>
  );
  const transfer = (task, here) => {
    if (here) setHandoff(task);
    select(task.product_slug);
  };
  return (
    <ProductWork
      key={folderProduct}
      {...props}
      idea={folderProduct === '' ? idea : null}
      setIdea={setIdea}
      folderProduct={folderProduct}
      letGo={letGo}
      setLetGo={setLetGo}
      transfer={transfer}
      handoff={handoff}
      setHandoff={setHandoff}
      product={product}
      selected={selected}
      products={products}
      picker={picker}
      localSwitch={
        onlyUnassigned && (
          <button type="button" className="nav-row" onClick={() => select(product ? '' : front.slug)}>
            <Icon name="folder" />
            <span className="nav-words">{product ? 'Unassigned' : 'Back to ' + front.name}</span>
          </button>
        )
      }
      workspaces={workspaces}
      loadWorkspaces={loadWorkspaces}
      loadProducts={loadProducts}
      loadError={loadError}
    />
  );
}

function ProductWork({
  idea,
  setIdea,
  folderProduct,
  letGo,
  setLetGo,
  transfer,
  handoff,
  setHandoff,
  selected,
  origin,
  product,
  products,
  picker,
  localSwitch,
  workspaces,
  loadWorkspaces,
  loadProducts,
  loadError,
  active,
  state,
  onState,
  toast,
  slot,
  footSlot = null,

  me = null,
  onFolder = null,
  goFolder = null,
}) {
  const [tools, setTools] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [pointed, setPointed] = useState(null); // a part of the previewed page chosen for the coding tool
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [requested, setCurrent] = useState(null);
  const current = workspaces.some((w) => w.id === requested) ? requested : null;
  const unread = useUnread(active ? current : null); // the folders with something not seen yet
  const [opening, setOpening] = useState(null);
  const openingRef = useRef(null);
  openingRef.current = opening;
  const [step, setStep] = useState('');
  const [busyTerms, setBusyTerms] = useState({}); // terminal id → { workspaceId, activity }
  const [showTerminal, setShowTerminal] = useState(null);
  const [startNow, setStartNow] = useState(null); // the folder of a task just taken: its coding tool starts by itself
  const [built, setBuilt] = useState(() => keptFlag('orkosi.builtHere')); // a task was built on this computer before
  const [startHidden, setStartHidden] = useState(() => keptFlag('orkosi.startHidden'));
  const [allTasks, setAllTasks] = useState(false); // every task of the product listed, not only the newest
  // the list by who does the work (you, each agent of the workspace, Orkosi) or by the day it was last touched
  const [groupBy, setGroupBy] = useState(() => (localStorage.getItem('orkosi.groupBy') === 'day' ? 'day' : 'agent'));
  const [foldedGroups, setFoldedGroups] = useState(() => keptJson('orkosi.foldedGroups', {}));
  const [fullGroups, setFullGroups] = useState({}); // the groups whose every line is shown
  const [team, setTeam] = useState({ agents: [], who: new Map(), people: [] }); // the agents, and who each task is with
  // the pins, the given names and the forks of the chats (ChatMarks.jsx); the row whose name is being changed, its menu
  const marks = useChatMarks();
  const [renaming, setRenaming] = useState(null);
  const [rowMenu, setRowMenu] = useState(null);

  const agents = useMemo(() => (tools?.agents || []).filter((a) => a.installed), [tools]);
  const agent = agents.find((a) => a.id === state.defaultAgent)?.id || agents[0]?.id || '';

  const detect = useCallback(
    () =>
      call('tools:detect')
        .then(setTools)
        .catch(() => setTools({ agents: [], git: null })),
    [],
  );
  // The keyed view owns its selection and requests. A late creation must not
  // switch the parent back after the user has left this product.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const latest = useRef(0);
  const loadTasks = useCallback(async () => {
    if (!product) return;
    const request = ++latest.current;
    try {
      const rows = await call('orkosi:tasks', product);
      if (latest.current === request) setTasks(rows);
    } catch (err) {
      if (latest.current !== request) return;
      setTasks([]);
      toast(err.message);
    }
  }, [product, toast]);

  useEffect(() => {
    detect();
    loadWorkspaces();
  }, [detect, loadWorkspaces]);
  // what this computer still lacks for a task built here with the tool that would start (ready.js): read with the
  // tools, and again with every "Look again"; the steps screen and the take show these lines
  const [ready, setReady] = useState(null);
  useEffect(() => {
    if (!tools) return undefined;
    let gone = false;
    call('ready:check', { agent })
      .then((now) => !gone && setReady(now))
      .catch(() => !gone && setReady({ checks: [], blocked: false })); // (nothing could be read: nothing is said)
    return () => {
      gone = true;
    };
  }, [tools, agent]);
  const [readyAsk, setReadyAsk] = useState(null); // a take that found something missing: { task, ready, tool }
  useEffect(() => {
    setTasks(null);
    if (state.connected && product) loadTasks();
  }, [state.connected, product, loadTasks]);
  // the list follows Orkosi while the tab is in front (the API has no push: ask once a minute)
  useEffect(() => {
    if (!active || !state.connected || !product) return undefined;
    const timer = setInterval(() => loadTasks(), 60000);
    return () => clearInterval(timer);
  }, [active, state.connected, product, loadTasks]);
  // who each task is with, and the agents of the workspace: asked of Orkosi's own pages' routes when the person is
  // signed in (a computer connected with a key only knows the tasks, and lists them under Orkosi)
  const loadTeam = useCallback(async () => {
    if (!state.signedIn) return setTeam({ agents: [], who: new Map(), people: [] });
    const [agentsBody, board] = await Promise.all([
      api.get('/persona-agents/agents').catch(() => null),
      product ? api.get('/customer/tasks/board', { product, limit: 200 }).catch(() => null) : null,
    ]);
    return setTeam({
      agents: listOf(agentsBody, 'agents'),
      who: whoOf(listOf(board, 'tasks', 'cards')),
      people: Array.isArray(board?.people) ? board.people : [],
    });
  }, [state.signedIn, product]);
  useEffect(() => {
    loadTeam();
  }, [loadTeam, tasks]);
  useEffect(() => desktop.on('workspace:step', (msg) => setStep(msg.words)), []);
  // Orkosi said something new about a task that was handed back: the list shows it
  useEffect(() => desktop.on('workspace:task', () => loadWorkspaces()), [loadWorkspaces]);
  // which folders have a coding tool at work, or one that waits for the person
  useEffect(() => {
    call('term:list')
      .then((list) =>
        setBusyTerms(
          Object.fromEntries(
            list.map((t) => [
              t.id,
              {
                workspaceId: t.workspaceId,
                activity: t.activity,
                why: t.why,
                agent: t.agent || null,
                running: t.running,
                topic: t.topic || null,
                at: t.startedAt || 0,
                execution: t.execution,
              },
            ]),
          ),
        ),
      )
      .catch(() => {});
    const off = [
      desktop.on('chat:items', ({ id, usage, source, execution: report, workspaceId, agent }) => {
        if (report) {
          setBusyTerms((m) => ({ ...m, [id]: { ...m[id], workspaceId, agent, execution: report } }));
          return;
        }
        if (!source) return;
        setBusyTerms((m) => {
          const t = m[id];
          if (!t) return m;
          const execution = usage?.model
            ? { transcript: true, at: Date.now(), ...(source === 'codex' ? { context: usage.model } : { actual: usage.model }) }
            : null;
          return { ...m, [id]: { ...t, execution } };
        });
      }),
      desktop.on('terminal:activity', (msg) =>
        setBusyTerms((m) => ({ ...m, [msg.id]: { ...m[msg.id], ...msg, agent: msg.agent || m[msg.id]?.agent || null } })),
      ),
      desktop.on('terminal:exit', (msg) =>
        setBusyTerms((m) =>
          m[msg.id]
            ? { ...m, [msg.id]: { ...m[msg.id], activity: m[msg.id].activity === 'working' ? 'idle' : m[msg.id].activity, running: false } }
            : m,
        ),
      ),
      // what a conversation is about names its folder's row while the folder is only known by its name
      desktop.on('terminal:topic', (msg) =>
        setBusyTerms((m) => ({
          ...m,
          [msg.id]: {
            ...m[msg.id],
            workspaceId: msg.workspaceId,
            agent: msg.agent || m[msg.id]?.agent || null,
            topic: msg.topic,
            at: Date.now(),
          },
        })),
      ),
      desktop.on('workspace:show', (msg) => {
        setCurrent(msg.workspaceId);
        setShowTerminal(msg.terminalId);
      }),
      // a part of the page in the preview was chosen: its folder comes to the front and asks what to say about it
      desktop.on('preview:point', (msg) => {
        if (msg.none) return toastRef.current('Open a site of this computer first: press its address in a terminal.');
        if (msg.workspaceId) setCurrent(msg.workspaceId);
        return setPointed(msg);
      }),
    ];
    return () => off.forEach((stop) => stop());
  }, []);
  /** The coding tools of a folder: the ones that have a terminal or a chat in it, else the one it was opened with. */
  const toolsOf = (w) => {
    const at = Object.values(busyTerms)
      .filter((t) => t.workspaceId === w.id && t.agent)
      .map((t) => t.agent);
    return [...new Set(at.length ? at : w.agent ? [w.agent] : [])].slice(0, 3);
  };
  const activityOf = (workspaceId) => {
    const mine = Object.values(busyTerms).filter((t) => t.workspaceId === workspaceId);
    return mine.some((t) => t.activity === 'waiting') ? 'waiting' : mine.some((t) => t.activity === 'working') ? 'working' : 'idle';
  };
  /** How the row's mark says a folder stands: at work, asks, finished, its session ended, nothing going on. */
  const rowStateOf = (workspaceId) => stateOf(Object.values(busyTerms).filter((t) => t.workspaceId === workspaceId));
  /**
   * The name a folder goes by when the person gave none: its task's title; else what its newest conversation is
   * about (the tool's own title, or a short title made from the first message); else the folder's name.
   */
  const autoNameOf = (w) => {
    if (w.kind === 'task' && w.title && !/^Task \d+$/i.test(w.title)) return w.title;
    const topic = Object.values(busyTerms)
      .filter((t) => t.workspaceId === w.id && t.topic)
      .sort((a, b) => (b.at || 0) - (a.at || 0))[0]?.topic;
    return topic || w.title;
  };

  const addFolder = useCallback(async () => {
    try {
      const made = await call('ws:add-folder', folderProduct);
      if (!made) return;
      await loadWorkspaces();
      setCurrent(made.id);
    } catch (err) {
      toast(err.message);
    }
  }, [loadWorkspaces, toast, folderProduct]);
  // "go to anything": opened from the menu or its keys; what is chosen there is done here or in the workspace
  const [palette, setPalette] = useState(false);
  const [command, setCommand] = useState(null); // what the workspace in front is asked to do: { action | file, n }
  const [over, setOver] = useState(null); // what is open over every folder: 'search' | 'usage' | 'board' | 'remote' | 'cleanup'
  // the tasks of the person's products that wait for the person, and the one being answered
  const [waiting, loadNeeds] = useNeeds(state.connected);
  const needs = useMemo(() => waiting.filter((n) => (n.product || '') === folderProduct), [waiting, folderProduct]);
  const [needId, setNeedId] = useState(null);
  // a task taken on a product its owner never opened to their own coding tool: asked for here (OwnToolAsk.jsx)
  const [ownAsk, setOwnAsk] = useState(null);
  const [stopAsk, setStopAsk] = useState(null); // a task Orkosi is building, asked to be built here
  // tasks Orkosi was asked to stop: taken as soon as its builder let go. Kept over a restart of the app, so a task
  // the person asked for is not left parked with nobody taking it
  const [newTaskHere, setNewTaskHere] = useState(false); // the new task is written to be built on this computer
  const need = needs.find((n) => n.id === needId) || null;
  useEffect(() => desktop.on('needs:show', ({ taskId }) => setNeedId(taskId)), []);
  const [wanted, setWanted] = useState(null); // an earlier conversation the search found, for its folder to show
  useEffect(
    () =>
      desktop.on('menu:action', (action) => {
        if (action === 'palette') setPalette((open) => !open);
        else if (!active) return;
        else if (action === 'add-folder') addFolder();
        else if (['search', 'usage', 'board', 'remote', 'cleanup'].includes(action)) setOver(action);
        // the chat in front, pinned or unpinned, or its name changed in place (ChatMarks.jsx)
        else if (action === 'pin' && current) togglePin(rowKey(current), marks.pins.includes(rowKey(current)), toastRef.current);
        else if (action === 'rename' && current) setRenaming(rowKey(current));
      }),
    [active, addFolder, current, marks.pins],
  );
  // a pinned task that is over leaves the pinned group by itself
  useEffect(() => {
    for (const key of stalePins(marks.pins, tasks || [])) call('chats:pin', { key, on: false }).catch(() => {});
  }, [marks.pins, tasks]);
  const runAction = useCallback(
    (action) => {
      if (action === 'add-folder') addFolder();
      else if (action === 'point') call('preview:point').catch(() => {});
      else if (['search', 'usage', 'board', 'remote', 'cleanup'].includes(action)) (toWork(), setOver(action));
      else if (action.startsWith('tab:')) call('app:set-tab', action.slice(4)).catch(() => {});
      else if (action.startsWith('page:')) showPage(action.slice(5));
      else (toWork(), setCommand({ action, n: Date.now() }));
    },
    [addFolder],
  );
  const openFile = useCallback((file) => (toWork(), setCommand({ file, n: Date.now() })), []);
  const closePalette = useCallback(() => setPalette(false), []);
  // the icons over the left bar: "go to anything", and the arrows back and forward between the folders
  useEffect(() => {
    const show = () => setPalette(true);
    // (and the status bar's count of the coding tools: all the work on this computer)
    const board = () => (toWork(), setOver('board'));
    const usage = () => (toWork(), setOver('usage')); // "Usage details and history" of the plan meter (UsageMeter.jsx)
    window.addEventListener('orkosi:go-to', show);
    window.addEventListener('orkosi:board', board);
    window.addEventListener('orkosi:usage', usage);
    return () => (
      window.removeEventListener('orkosi:go-to', show),
      window.removeEventListener('orkosi:board', board),
      window.removeEventListener('orkosi:usage', usage)
    );
  }, []);
  useEffect(() => {
    if (idea) setCurrent(idea.id);
  }, [idea]);
  const initialGo = useRef(goFolder);
  useEffect(() => onFolder?.(current), [current, onFolder]);
  useEffect(() => {
    if (goFolder && goFolder !== initialGo.current) setCurrent(goFolder.id);
  }, [goFolder]);

  const build = useCallback(
    async (task) => {
      if (!product || task.product_slug !== product) return toast('Switch to the product that owns this task first.');
      if (!state.connected) return toast('Connect this computer to Orkosi first, then take the task.');
      setOpening(task.id);
      setStep('Taking the task');
      try {
        // pressed in the first moment after the app opened: what this computer has is asked for now, not guessed
        const has = tools || (await call('tools:detect').catch(() => null));
        if (has && !tools) setTools(has);
        const installed = (has?.agents || []).filter((a) => a.installed);
        const tool = installed.find((a) => a.id === state.defaultAgent)?.id || installed[0]?.id || '';
        // what the take needs is looked at first (ready.js): what is missing is shown, with its fix, and nothing is
        // taken while git, the tool or a tool new enough is missing. The rest is said once; "Go on" comes back here
        if (!task.readyChecked) {
          const now = await call('ready:check', {
            agent: tool || state.defaultAgent || (has?.agents || [])[0]?.id || null,
            taskId: task.id,
            productSlug: task.product_slug,
            builtBy: task.built_by || null,
          }).catch(() => null);
          if (!mounted.current) return;
          if (now) setReady(now);
          if (now && now.checks.some((c) => !c.ok)) {
            setReadyAsk({ task, ready: now, tool: tool || null });
            return;
          }
        }
        if (has && !has.git) throw new Error('git is not installed on this computer. Install it, then try again.');
        if (!mounted.current) return;
        const opened = await call('ws:open', { taskId: task.id, agent: tool, productSlug: task.product_slug });
        const { workspace } = opened;
        await loadWorkspaces();
        setCurrent(workspace.id);
        // the person's own coding tool starts on the brief right away: taking a task here is asking for that
        if (tool) setStartNow(workspace.id);
        setLetGo((list) => list.filter((t) => Number(t.id) !== Number(task.id)));
        localStorage.setItem('orkosi.builtHere', '1');
        setBuilt(true);
        loadTasks();
      } catch (err) {
        // (a take asked for again after a refusal is the same press: this computer is not looked at a second time)
        const again = { ...task, readyChecked: true };
        // the product's owner never said yes to their own coding tool: asked for in place, then taken again
        if (err.code === 'OWN_BUILD_SWITCH_OFF') setOwnAsk(again);
        // Orkosi began on it (a new task is started the moment it exists): asked once whether to stop that work
        else if (err.code === 'OWN_BUILD_RUNNING' && !task.letGoBy) setStopAsk(again);
        // asked to stop already: its builder lets go when its step ends, or after the quarter hour it holds a
        // paused task. The task waits in the list and is asked for again (the timer below)
        else if (err.code === 'OWN_BUILD_RUNNING' && Date.now() < task.letGoBy) {
          setLetGo((list) => (list.some((t) => Number(t.id) === Number(task.id)) ? list : [...list, again]));
          if (!task.asked)
            toast(
              `Orkosi’s builder already has task #${task.id}. It usually lets go within a quarter of an hour, and the task opens here by itself then. You can go on working meanwhile.`,
            );
          return;
        } else toast(err.message || 'The task could not be taken just now. Try again in a moment.');
        setLetGo((list) => list.filter((t) => Number(t.id) !== Number(task.id)));
        return;
      } finally {
        setOpening(null);
        setStep('');
      }
    },
    [product, tools, toast, loadWorkspaces, loadTasks, state.connected, state.defaultAgent, setLetGo],
  );

  /**
   * Orkosi's own builder has the task: it is paused (the same pause as on the task's page), then taken. The builder
   * stops within about a minute, so the take is asked again for a while.
   */
  const stopAndBuild = useCallback(
    async (task) => {
      setStopAsk(null);
      setOpening(task.id);
      setStep('Stopping Orkosi’s work on it');
      try {
        await api.post(`/customer/tasks/${Number(task.id)}/pause`);
      } catch (err) {
        setOpening(null);
        setStep('');
        toast(err.message || 'The task could not be paused. Pause it on its page, then take it.');
        return;
      }
      await build({ ...task, letGoBy: Date.now() + LET_GO_MS });
    },
    [build, toast],
  );
  useEffect(() => {
    if (handoff?.product_slug !== product) return;
    setHandoff(null);
    build({ ...handoff, built_by: null });
  }, [handoff, product, setHandoff, build]);
  // the tasks Orkosi was asked to stop, asked for again every few seconds until their builder let go
  useEffect(() => {
    const next = letGo.find((t) => product && t.product_slug === product);
    if (!next) return undefined;
    let tick = 0;
    const timer = setInterval(() => {
      tick += 1;
      if (openingRef.current !== null) return;

      // (past the usual time: every half minute instead of every few seconds)
      const late = Date.now() > next.letGoBy - LET_GO_MS + LET_GO_USUAL_MS;
      if (late && tick % 4) return;
      if (Date.now() < next.letGoBy) return build({ ...next, asked: true });
      setLetGo((list) => list.filter((t) => t !== next));
      toast(`Orkosi did not let go of task #${next.id} in two hours. Its page says what it is doing.`);
      return undefined;
    }, 8000);
    return () => clearInterval(timer);
  }, [letGo, build, toast, product, setLetGo]);

  // a screen of Orkosi asked to build a task here (the Tasks page: "Build it on this computer")
  // A page may show every product. Resolve the owner by task ID before taking it.
  useEffect(
    () =>
      onBuildTaskHere(({ taskId }) =>
        call('orkosi:task', taskId)
          .then((task) => mounted.current && build(task))
          .catch((err) => toast(err.message)),
      ),
    [build, toast],
  );
  // a screen of Orkosi asked for a chat with the coding tool: the "New chat" of the left bar, a folder of this computer
  useEffect(() => onStartChat(() => addFolder()), [addFolder]);

  const here = (taskId) => workspaces.find((w) => w.taskId === Number(taskId)) || null;
  /** What a folder of work is, in a few words under its name. */
  const metaOf = (w) =>
    w.remote
      ? 'On another computer'
      : w.kind === 'folder'
        ? w.worktree
          ? w.startedBy
            ? `Started by a tool in ${workspaces.find((o) => o.id === w.startedBy)?.title || 'another folder'}`
            : 'Branch in its own folder'
          : 'Folder'
        : `${w.product || 'Unassigned'} · #${w.taskId}${w.state === 'handed_back' ? ` · ${(OWN_WORDS[w.orkosiStatus] || 'handed back').toLowerCase()}` : w.state === 'given_back' ? ' · with Orkosi' : ''}`;
  const ws = workspaces.find((w) => w.id === current) || null;

  /** The work on this computer and the tasks of the product in front, by the day each was last touched. */
  const listed = useMemo(
    () =>
      linesOf({
        workspaces,
        tasks: state.connected ? tasks || [] : [],
        waiting: needs.map((n) => n.id),
        all: allTasks || groupBy === 'agent', // by agent each group shortens its own lines
      }),
    [workspaces, tasks, needs, state.connected, allTasks, groupBy],
  );
  // the pinned lines stand first, in the person's order (ChatMarks.jsx); the rest under who does the work or the day
  const { pinned, rest } = useMemo(() => splitPinned(listed.lines, marks.pins), [listed, marks.pins]);
  const groups = groupsOf({
    product: selected,
    lines: rest,
    agents: team.agents,
    who: team.who,
    people: team.people,
    me,
    workingOf: (line) => activityOf(line.workspace.id) === 'working',
  });
  const days = useMemo(() => byDay(rest), [rest]);
  const named = useMemo(
    () => workspaces.map((w) => (marks.names[rowKey(w.id)] ? { ...w, title: marks.names[rowKey(w.id)] } : w)),
    [workspaces, marks.names],
  );
  const visiblePins = pinned.map(lineKey);
  /** A row of the list with its menu (pin, move, rename), its pin mark and, while it is changed, its name field. */
  const chatRow = (key, name, canRename, inner) => (
    <li
      key={key}
      className={`chat-row ${marks.pins.includes(key) ? 'is-pinned' : ''}`}
      onContextMenu={(event) => (event.preventDefault(), setRowMenu(key))}
      onDoubleClick={() => canRename && setRenaming(key)}
    >
      {inner}
      <RowMenu
        rowKey={key}
        name={name}
        pins={marks.pins}
        visible={visiblePins}
        canRename={canRename}
        open={rowMenu === key}
        onOpen={(on) => setRowMenu(on ? key : null)}
        onRename={() => setRenaming(key)}
        toast={toast}
      />
      {renaming === key && (
        <NameField
          was={marks.names[key] || ''}
          label={`Name of ${name}`}
          onDone={(text) => (setRenaming(null), keepName(key, text, toast))}
        />
      )}
    </li>
  );
  const steps = useMemo(
    () => stepsOf({ state, tools, agents, products, workspaces, built, ready }),
    [state, tools, agents, products, workspaces, built, ready],
  );
  const stepsDone = steps.filter((s) => s.done).length;
  const toolName = agents.find((a) => a.id === agent)?.name || 'your coding tool';
  const newTask = (here = false) => (call('app:set-tab', 'build').catch(() => {}), setNewTaskHere(here === true), setOver('new-task'));
  const welcome = () => (setCurrent(null), call('app:set-tab', 'build').catch(() => {}));
  const open = useCallback(
    (id) => {
      setCurrent(id);
      if (!active) call('app:set-tab', 'build').catch(() => {});
    },
    [active],
  );
  const rowOf = (w) => {
    const key = rowKey(w.id);
    const shown = shownName({ key, names: marks.names, fallback: autoNameOf(w) });
    const rowState = rowStateOf(w.id);
    return chatRow(
      key,
      shown,
      true,
      <>
        <button
          type="button"
          className={`ws-row ${active && w.id === current ? 'is-active' : ''}`}
          data-state={rowState}
          title={[shown, shown !== w.title ? w.title : '', metaOf(w), w.note].filter(Boolean).join(' · ')}
          onClick={() => open(w.id)}
        >
          {/* the tool's mark at the left, the state in its place or on its corner (RowState.jsx) */}
          <RowState state={rowState} tool={toolsOf(w)[0] || null} />
          {/* the name takes every pixel to the age; the folder's own name under it, quiet, when the conversation named the row */}
          <span className="ws-text">
            <span className="task-title">{shown}</span>
            <LocalRun workspace={w} terms={busyTerms} />
            <span className="task-meta">{metaOf(w)}</span>
            {/* (the folder's own name stays in sight under the name its conversation gave the row) */}
            {shown !== w.title && w.kind !== 'task' && <span className="ws-sub">{w.title}</span>}
            {w.note && <span className="task-meta ws-note">{w.note}</span>}
          </span>
          <RowMarks workspace={w} unread={unread} />
          {marks.pins.includes(key) && <PinMark />}
          {/* (a plain folder of this computer needs no mark of its kind: its name says it) */}
          {(w.remote || w.kind !== 'folder' || w.worktree) && (
            <Icon
              className="ws-kind"
              size={12}
              name={
                w.remote
                  ? 'plug'
                  : w.kind === 'folder'
                    ? 'git-branch'
                    : w.state === 'handed_back' && w.orkosiStatus === 'fix_needed'
                      ? 'circle-alert'
                      : w.state === 'building'
                        ? 'hammer'
                        : 'circle-check'
              }
            />
          )}
          <span className="ws-age">{ageOf(w.usedAt || w.openedAt)}</span>
        </button>
      </>,
    );
  };
  /** A task of the product in front that is not on this computer: what it is doing, and "Build here" when it can be taken. */
  const farRowOf = (line) => {
    const t = line.task;
    const far = farStateOf(t);
    const withYou = t.built_by?.state === 'with_you';
    const coming = letGo.some((w) => Number(w.id) === Number(t.id));
    const words = coming
      ? 'Opens here when Orkosi lets go of it'
      : withYou
        ? 'With you, on another computer'
        : STATUS_WORDS[t.status] || t.status;
    return (
      <li
        key={line.key}
        className={`task-line chat-row ${marks.pins.includes(line.key) ? 'is-pinned' : ''}`}
        data-task={t.id}
        data-takeable={far === 'ready'}
        data-coming={coming || undefined}
        onContextMenu={(event) => (event.preventDefault(), setRowMenu(line.key))}
      >
        <button
          type="button"
          className="ws-row"
          title={[t.title || `Task ${t.id}`, `#${t.id}`, words, taskRun(t)].join(' · ')}
          onClick={() => (state.signedIn ? showPage('tasks', { task: t.id }) : far === 'ready' && build(t))}
        >
          <span className="ws-state">
            {coming ? (
              <Icon name="loader-circle" className="spin" size={12} label="Opens here when Orkosi lets go of it" />
            ) : far === 'working' && !withYou ? (
              <span className="pulse pulse-far" title="Orkosi is at work on it" />
            ) : far === 'asks' ? (
              <span className="dot dot-wait" title="Waits for you" />
            ) : far === 'ready' ? (
              <span className="dot dot-ready" title="Can be built here" />
            ) : (
              <span className="dot dot-idle" />
            )}
          </span>
          <TaskMark task={t} />
          <span className="ws-text">
            <span className="task-title">{t.title || `Task ${t.id}`}</span>
            <span className="ws-execution">{taskRun(t)}</span>
            <span className="task-meta">
              #{t.id} · {words}
            </span>
          </span>
          {marks.pins.includes(line.key) && <PinMark />}
          <Icon
            className="ws-kind"
            size={12}
            name={far === 'done' ? 'circle-check' : far === 'failed' ? 'circle-alert' : far === 'ready' ? 'hammer' : 'cloud'}
          />
          <span className="ws-age">{ageOf(line.at)}</span>
        </button>
        {/* (a task of Orkosi's agents is pinned like a folder: the person follows it the same way; its name is Orkosi's) */}
        {far !== 'ready' && (
          <RowMenu
            rowKey={line.key}
            name={t.title || `Task ${t.id}`}
            pins={marks.pins}
            visible={visiblePins}
            canRename={false}
            open={rowMenu === line.key}
            onOpen={(on) => setRowMenu(on ? line.key : null)}
            onRename={() => {}}
            toast={toast}
          />
        )}
        {far === 'ready' && (
          <button
            type="button"
            className={`btn btn-sm task-take ${opening === t.id ? 'is-busy' : ''}`}
            title={`Take it: it gets a folder here and ${toolName} starts on it`}
            onClick={() => build(t)}
            disabled={opening !== null}
          >
            {opening === t.id ? <Icon name="loader-circle" className="spin" /> : 'Build here'}
          </button>
        )}
      </li>
    );
  };
  /** Who does the work, at the head of its lines: a face, a name, what its work is doing now; pressed, it folds. */
  const faceOf = (g) =>
    g.kind === 'you' ? (
      <ProductFace product={selected} origin={origin} />
    ) : g.kind === 'agent' ? (
      <Face agent={g.agent} size={28} />
    ) : g.kind === 'orkosi' ? (
      <Mark size={28} />
    ) : (
      <span className={`agent-letter ${g.kind === 'nobody' ? 'is-nobody' : ''}`}>
        {g.kind === 'nobody' ? '?' : g.name.slice(0, 1).toUpperCase()}
      </span>
    );
  const foldGroup = (key) =>
    setFoldedGroups((had) => {
      const next = { ...had, [key]: !had[key] };
      localStorage.setItem('orkosi.foldedGroups', JSON.stringify(next));
      return next;
    });
  const groupOf = (g) => {
    const folded = Boolean(foldedGroups[g.key]);
    const shown = fullGroups[g.key] ? g.lines : g.lines.slice(0, GROUP_LINES);
    const line = groupLineOf(g, agents.find((a) => a.id === agent)?.name || '');
    return (
      <div key={g.key} className="agent-group" data-group={g.kind} data-name={g.name}>
        <div className="agent-head">
          <button
            type="button"
            className="agent-main"
            aria-expanded={!folded}
            title={g.kind === 'agent' && g.role ? `${g.name} · ${g.role}` : g.name}
            onClick={() => foldGroup(g.key)}
          >
            <span className="agent-face">{faceOf(g)}</span>
            <span className="agent-words">
              <span className="agent-name">{g.name}</span>
              <span className="agent-line">{line}</span>
            </span>
            {g.working > 0 && <span className="pulse" title={`${g.working} working`} />}
            <Icon name={folded ? 'chevron-right' : 'chevron-down'} size={12} className="agent-fold" />
          </button>
          {g.kind === 'agent' && state.signedIn && (
            <button
              type="button"
              className="icon-btn agent-open"
              aria-label={`Talk to ${g.name}`}
              title={`Talk to ${g.name}, or change what it does`}
              onClick={() => showPage('persona-agents')}
            >
              <Icon name="message-square" size={13} />
            </button>
          )}
        </div>
        {!folded && (
          <ul className="list agent-lines">
            {shown.map((l) => (l.workspace ? rowOf(l.workspace) : farRowOf(l)))}
            {g.lines.length === 0 && (
              <li className="agent-none muted">
                {g.kind === 'you'
                  ? state.connected
                    ? 'Take a task, or start a chat in a folder.'
                    : 'Start a chat in a folder.'
                  : 'No task right now.'}
              </li>
            )}
            {g.lines.length > GROUP_LINES && (
              <li>
                <button
                  type="button"
                  className="nav-row nav-more"
                  onClick={() => setFullGroups((had) => ({ ...had, [g.key]: !had[g.key] }))}
                >
                  <Icon name={fullGroups[g.key] ? 'chevron-down' : 'chevron-right'} size={12} />
                  <span className="nav-words">{fullGroups[g.key] ? 'Show fewer' : `${g.lines.length - GROUP_LINES} more`}</span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    );
  };
  const list = (
    <>
      <ul className="nav-list nav-actions">
        {state.connected && product && (
          <li>
            <button type="button" className="nav-row" title="Write a new task of this product" onClick={newTask}>
              <Icon name="plus" />
              <span className="nav-words">New task</span>
            </button>
          </li>
        )}
        <li>
          <button
            type="button"
            className="nav-row"
            id="new-chat-toggle"
            aria-label="Open a folder"
            aria-labelledby="new-chat-words new-chat-toggle"
            title="Start a chat with your coding tool in a folder of this computer"
            onClick={addFolder}
          >
            <Icon name="pencil" />
            <span className="nav-words" id="new-chat-words">
              New chat
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="nav-row"
            id="find-toggle"
            aria-label="Find in earlier conversations"
            aria-labelledby="find-words find-toggle"
            title="Find in earlier conversations"
            onClick={() => (open(current), setOver('search'))}
          >
            <Icon name="search" />
            <span className="nav-words" id="find-words">
              Search
            </span>
          </button>
        </li>
      </ul>
      <div className="nav-head">
        <button
          type="button"
          className="nav-caption"
          id="build-toggle"
          aria-label="Build"
          aria-labelledby="build-words build-toggle"
          aria-current={active ? 'page' : undefined}
          title="The work on this computer and the tasks of the product in front"
          // from another place: back to the work as it was left; already there: no folder in front, the overview
          onClick={() => (active ? welcome() : call('app:set-tab', 'build').catch(() => {}))}
        >
          <span id="build-words">{state.connected ? 'Tasks' : 'On this computer'}</span>
        </button>
        <div className="bar-group">
          <button
            type="button"
            className="icon-btn"
            aria-label={groupBy === 'agent' ? 'List by day' : 'List by who does the work'}
            title={groupBy === 'agent' ? 'List by day' : 'List by who does the work'}
            onClick={() =>
              setGroupBy((was) => {
                const next = was === 'agent' ? 'day' : 'agent';
                localStorage.setItem('orkosi.groupBy', next);
                return next;
              })
            }
          >
            <Icon name={groupBy === 'agent' ? 'calendar-clock' : 'bot'} size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="All the work at a glance"
            title="All the work at a glance"
            onClick={() => (open(current), setOver('board'))}
          >
            <Icon name="list-todo" size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="A folder on another computer"
            title="Open a folder on another computer (ssh)"
            onClick={() => (open(current), setOver('remote'))}
          >
            <Icon name="plug" size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Refresh"
            title="Refresh"
            onClick={() => (state.connected && (loadProducts(), loadTasks()), loadWorkspaces(), loadTeam(), detect())}
          >
            <Icon name="refresh-cw" size={14} />
          </button>
        </div>
      </div>
      {picker}
      {!product && localSwitch}
      {state.connected && <NeedsList needs={needs} onOpen={(id) => (open(current), setNeedId(id))} />}
      <PinnedGroup lines={pinned} draw={(line) => (line.workspace ? rowOf(line.workspace) : farRowOf(line))} />
      {groupBy === 'agent'
        ? groups.map(groupOf)
        : days.map((day) => (
            <div key={day.name} className="nav-day">
              <h3 className="side-title">{day.name}</h3>
              <ul className="list">{day.list.map((line) => (line.workspace ? rowOf(line.workspace) : farRowOf(line)))}</ul>
            </div>
          ))}
      {product && localSwitch}
      {!state.connected ? (
        <div className="pad nav-connect">
          <p className="muted">Connect this computer to take the tasks of your Orkosi products and build them here.</p>
          <button type="button" className="btn btn-sm" onClick={welcome}>
            <Icon name="plug" /> Connect
          </button>
        </div>
      ) : products === null || (product && tasks === null) ? (
        groupBy === 'day' && days.length === 0 && <p className="muted pad">Loading…</p>
      ) : products.length === 0 ? (
        <p className="muted pad">{loadError || 'This workspace has no product yet. Start one and its tasks are listed here.'}</p>
      ) : (
        <>
          {groupBy === 'day' && listed.lines.length === 0 && <p className="muted pad">No task yet.</p>}
          {groupBy === 'day' && (listed.hidden > 0 || allTasks) && (
            <button type="button" className="nav-row nav-more" onClick={() => setAllTasks((all) => !all)}>
              <Icon name={allTasks ? 'chevron-down' : 'chevron-right'} size={12} />
              <span className="nav-words">{allTasks ? 'Show fewer' : `${listed.hidden} more`}</span>
            </button>
          )}
        </>
      )}
    </>
  );
  /** The steps still open, at the foot of the bar until they are done or put away. */
  const startCard = state.signedIn && !startHidden && stepsDone < steps.length && steps.every((s) => s.known) && (
    <div className="start-card">
      <button type="button" className="start-card-main" aria-current={active && !ws ? 'page' : undefined} onClick={welcome}>
        <span className="start-card-title">
          Getting started{' '}
          <span className="muted">
            {stepsDone}/{steps.length}
          </span>
        </span>
        <progress aria-hidden="true" value={stepsDone} max={steps.length} />{' '}
        <span className="muted start-card-next">Next: {steps.find((s) => !s.done).words}</span>
      </button>
      <button
        type="button"
        className="icon-btn start-card-close"
        aria-label="Put getting started away"
        title="Put away"
        onClick={() => (localStorage.setItem('orkosi.startHidden', '1'), setStartHidden(true))}
      >
        <Icon name="x" size={12} />
      </button>
    </div>
  );

  const usedStrip = (
    <ProviderUsage
      working={Object.values(busyTerms).some((t) => t.activity === 'working')}
      signedIn={state.signedIn}
      toast={toast}
      onHistory={() => {
        call('app:set-tab', 'build').catch(() => {});
        setOver('usage');
      }}
    />
  );
  return (
    <>
      <section className="pane" hidden={!active}>
        <div className="build">
          {slot && createPortal(list, slot)}
          {footSlot &&
            createPortal(
              <>
                {startCard}
                {usedStrip}
              </>,
              footSlot,
            )}
          <div className="main">
            {opening !== null && !ws ? (
              <div className="empty">
                <Icon name="loader-circle" size={28} className="spin" />
                <h2>{step || 'Getting the task ready'}</h2>
                <p>The code of the product is downloaded into a folder of its own on this computer.</p>
              </div>
            ) : ws ? (
              <Workspace
                key={ws.id}
                active={active}
                workspace={ws}
                idea={idea?.id === ws.id ? idea : null}
                setIdea={setIdea}
                agents={agents}
                allAgents={tools?.agents || []}
                editors={tools?.editors || []}
                home={state.home || ''}
                defaultAgent={agent}
                toolOpens={state.toolOpens || 'chat'}
                toast={toast}
                showTerminal={showTerminal}
                pointed={pointed}
                onPointed={() => setPointed(null)}
                wanted={wanted}
                onWanted={() => setWanted(null)}
                command={command}
                onChanged={() => (loadWorkspaces(), state.connected && loadTasks())}
                onClosed={() => (setCurrent(null), loadWorkspaces(), state.connected && loadTasks())}
                onAdded={(made) => loadWorkspaces().then(() => setCurrent(made.id))}
                startNow={startNow === ws.id}
                onStarted={() => setStartNow(null)}
              />
            ) : state.signedIn && !product && products?.length ? (
              <div className="empty">
                <h2>{folderProduct || 'Unassigned'}</h2>
                <p>Open a folder from the list or choose a product to create a task.</p>
              </div>
            ) : state.signedIn ? (
              <Welcome
                me={me}
                onState={onState}
                toast={toast}
                steps={steps}
                tools={tools}
                readiness={ready}
                agents={agents}
                agent={agent}
                product={products?.find((p) => p.slug === product) || null}
                loadError={loadError}
                tasks={state.connected && product ? tasks : products === null && state.connected ? null : []}
                hereOf={here}
                opening={opening}
                onBuild={build}
                onOpen={open}
                onFolder={addFolder}
                onNewTask={newTask}
                onLook={() => Promise.all([detect(), state.connected ? loadProducts() : null])}
              />
            ) : !state.connected ? (
              <Connect state={state} onState={onState} toast={toast} onFolder={addFolder} />
            ) : (
              <div className="empty">
                <Icon name="hammer" size={28} />
                <h2>Pick a task to build here</h2>
                <p>
                  A task you take waits for you: Orkosi does not build it, and the build is not charged. When you hand it back, Orkosi runs
                  its checks, reviews the work and ships it.
                </p>
                {tools && !tools.git && (
                  <p className="warn">git is not installed on this computer: the code cannot be downloaded without it.</p>
                )}
                {tools && agents.length === 0 && (
                  <p className="warn">
                    No coding tool was found on this computer. Install one (Settings shows how), or work in the plain terminal of a task.
                  </p>
                )}
                {tools && agents.length > 0 && <p className="muted">Found here: {agents.map((a) => a.name).join(', ')}.</p>}
                <button type="button" className="link" onClick={addFolder}>
                  Or open any folder of this computer
                </button>
              </div>
            )}
          </div>
        </div>
        {over === 'search' && active && (
          <Search
            workspaces={workspaces}
            allAgents={tools?.agents || []}
            onClose={() => setOver(null)}
            onOpen={(hit) => {
              setOver(null);
              // (a folder found by its given name: the folder itself, no conversation to show)
              if (hit.id) setWanted({ workspaceId: hit.workspaceId, agent: hit.agent, id: hit.id });
              setCurrent(hit.workspaceId);
            }}
          />
        )}
        {over === 'remote' && active && (
          <RemoteDialog
            product={folderProduct}
            toast={toast}
            onCancel={() => setOver(null)}
            onDone={(made) => {
              setOver(null);
              loadWorkspaces().then(() => setCurrent(made.id));
            }}
          />
        )}
        {/* (asked over whichever page is in front: the line of a task is in the left bar on every page) */}
        {ownAsk && (
          <OwnToolAsk
            productSlug={ownAsk.product_slug || product}
            productName={(products || []).find((p) => p.slug === (ownAsk.product_slug || product))?.name}
            toolName={agents.find((a) => a.id === state.defaultAgent)?.name || agents[0]?.name}
            origin={state.environment?.origin || ''}
            onCancel={() => setOwnAsk(null)}
            onReady={() => {
              const task = ownAsk;
              setOwnAsk(null);
              build(task);
            }}
          />
        )}
        {stopAsk && (
          <StopAsk
            task={stopAsk}
            toolName={agents.find((a) => a.id === state.defaultAgent)?.name || agents[0]?.name}
            onCancel={() => setStopAsk(null)}
            onYes={() => stopAndBuild(stopAsk)}
          />
        )}
        {readyAsk && (
          <ReadyAsk
            task={readyAsk.task}
            ready={readyAsk.ready}
            toolName={(tools?.agents || []).find((a) => a.id === readyAsk.tool)?.name}
            toast={toast}
            onCancel={() => setReadyAsk(null)}
            onLook={async () => {
              // looked at again: the tools too, so a tool installed meanwhile is found; all well → taken
              const has = await call('tools:detect').catch(() => null);
              if (has) setTools(has);
              const task = readyAsk.task;
              const installed = (has?.agents || []).filter((a) => a.installed);
              const tool = installed.find((a) => a.id === state.defaultAgent)?.id || installed[0]?.id || null;
              const now = await call('ready:check', {
                agent: tool || readyAsk.tool,
                taskId: task.id,
                productSlug: task.product_slug,
                builtBy: task.built_by || null,
              }).catch(() => null);
              if (!now) return;
              setReady(now);
              if (now.checks.some((c) => !c.ok)) setReadyAsk({ task, ready: now, tool });
              else {
                setReadyAsk(null);
                build({ ...task, readyChecked: true });
              }
            }}
            onGoOn={() => {
              const task = readyAsk.task;
              setReadyAsk(null);
              build({ ...task, readyChecked: true });
            }}
          />
        )}
        {need && active && (
          <NeedDialog
            key={need.id}
            need={need}
            toast={toast}
            onClose={() => {
              setNeedId(null);
              loadNeeds();
              if (product) loadTasks();
            }}
          />
        )}
        {over === 'cleanup' && active && (
          <Cleanup
            workspaces={workspaces}
            toast={toast}
            onClose={() => setOver(null)}
            onRemoved={(removed) => {
              if (removed.includes(current)) setCurrent(null);
              loadWorkspaces();
            }}
          />
        )}
        {over === 'new-task' && active && (
          <NewTask
            products={products || []}
            product={product}
            toast={toast}
            onClose={() => setOver(null)}
            here={newTaskHere}
            canBuildHere={state.connected && agents.length > 0}
            toolName={agents.find((a) => a.id === state.defaultAgent)?.name || agents[0]?.name}
            onMade={(task, how) => {
              if (!mounted.current) return;
              setOver(null);
              if (task.product_slug !== product) return transfer(task, how?.here && (!task.output_type || task.output_type === 'code'));
              loadTasks();
              // The new reservation belongs to this computer. Re-read it through the normal, repeatable take.
              // (A task the door did not create as code cannot be taken: it is left to Orkosi, and the person is told)
              if (!how?.here) return;
              if (task.output_type && task.output_type !== 'code')
                toast(`Orkosi reads task #${task.id} as work that is not code, so it cannot be built here. Orkosi does it.`);
              else build({ ...task, built_by: null });
            }}
          />
        )}
        {over === 'usage' && active && <Usage allAgents={tools?.agents || []} onClose={() => setOver(null)} />}
        {over === 'board' && active && (
          <Board
            workspaces={workspaces}
            allAgents={tools?.agents || []}
            metaOf={metaOf}
            needs={needs}
            onNeed={(taskId) => {
              setOver(null);
              setNeedId(taskId);
            }}
            onClose={() => setOver(null)}
            onOpen={(workspaceId, terminalId) => {
              setOver(null);
              setCurrent(workspaceId);
              if (terminalId) setShowTerminal(terminalId);
            }}
          />
        )}
      </section>
      {palette && (
        <Palette
          workspaces={named}
          current={ws || null}
          toolName={agents.find((a) => a.id === (ws?.agent || agent))?.name || agents[0]?.name || null}
          canResume={Boolean((tools?.agents || []).find((a) => a.id === (ws?.agent || agent))?.canResume)}
          pages={state.signedIn ? FINDABLE : []}
          away={!active}
          onClose={closePalette}
          onWorkspace={(id) => (setCurrent(id), toWork())}
          onAction={runAction}
          onFile={openFile}
        />
      )}
    </>
  );
}
