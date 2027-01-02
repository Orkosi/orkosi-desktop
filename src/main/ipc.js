'use strict';

/**
 * ipc.js — what the window may ask of this computer. Every request is answered only when it comes from the app's
 * own interface (the main frame of the window). No page of a website is shown anywhere in the app.
 *
 * A handler answers `{ ok: true, value }` or `{ ok: false, error: { message, code } }`: a refusal of Orkosi or of
 * git reaches the window with its words instead of Electron's "Error invoking remote method".
 */

const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { clipboard, ipcMain, nativeTheme } = require('electron');
const { APP_SCHEME, offered, isUsableOrigin, mcpUrl } = require('./config');
const { readAppLink } = require('./app-links');
const { registerSessionIpc } = require('./session-ipc');
const { AGENTS, FIRST_MESSAGE, detectAgents, detectEditors, launchOf, agentById } = require('./agents');
const { resolvePath, childEnv, which } = require('./shell-env');
const { continuation, launchContext, storeOf } = require('./chat-continuation');
const { listSessions, aboutSession } = require('./sessions');
const { searchSessions } = require('./session-search');
const { createFileChanges } = require('./file-changes');
const { createCommands, scriptsOf } = require('./commands');
const { createUsage } = require('./usage');
const { createRemote } = require('./remote');
const { createLinear, linearMessageOf, ENDPOINT: LINEAR_ENDPOINT } = require('./linear');
const { createJira } = require('./jira');
const { createGitea } = require('./gitea');
const { createGiteaPulls } = require('./gitea-pulls');
const { createBitbucket, API: BITBUCKET_API } = require('./bitbucket');
const { createAzure } = require('./azure');
const { createForges, forgeChecksMessage } = require('./forges');
const { createSchedules } = require('./schedules');
const { createScheduleRun } = require('./schedule-run');
const { createTriggers } = require('./triggers');
const { createTriggerSources } = require('./trigger-sources');
const { filesOf: triggerFilesOf } = require('./trigger-files');
const { createReviewNotes } = require('./review-notes');
const { createAllChanges } = require('./all-changes');
const { createCleanup } = require('./cleanup');
const { createPorts } = require('./ports');
const { createGitLab, labIssueMessage, labMergeMessage, labReviewMessage, labChecksMessage } = require('./gitlab');
const { readKit } = require('./kit');
const { statusOf } = require('./task-watch');
const { createKitChange } = require('./kit-change');
const { modeOf, modelsOf } = require('./direct-chat');
const { parseChunk } = require('./transcript');
const { createOrchestrator } = require('./orchestrate');
const { createAttachments } = require('./attachments');
const { createPullRequests, openThreads, reviewMessage, checksMessage } = require('./pull-request');
const { registerSourceControlIpc } = require('./source-control-ipc');
const { registerCustomizeIpc } = require('./customize-ipc');
const { registerDiagnosticsIpc } = require('./diagnostics-ipc');
const { registerChatLoopIpc } = require('./chat-loop-ipc');
const { registerChatsIpc } = require('./chats-ipc');
const { registerToolModelsIpc } = require('./tool-models-ipc');
const { cursorModelId, codexModelLine } = require('./tool-models');
const { createIssues, messageOf, pullMessageOf } = require('./issues');
const { defaultRoot, declaredChecks } = require('./workspaces');
const { nextTerminalTitle } = require('./terminal-names');
const { readiness } = require('./ready');
const { checkTree } = require('./check-tree');
const { createCheckRuns, createFixRounds, notesWithChecks } = require('./own-checks');
const { openOutside, openPreview, openPreviewWindow, pointInPreview, pointingInPreview, setPane, setFileInFront } = require('./window');
const { registerBrowserIpc } = require('./browser-ipc');
const { registerVisualEditorIpc } = require('./visual-editor-ipc');
const { messageOf: pointMessageOf } = require('./point');
const { writeSetupRunner, issueCommandOf, setupInvocation } = require('./setup');
const { findSession, formatOf } = require('./sessions');
const { createRemoteChats } = require('./remote-chat');
const { spawn, execFile } = require('node:child_process');

/** @param {any} ctx the wiring of index.js */
/** The size of the text in the terminals: a whole number from 10 to 22, 13 unless the person chose another. */
const sizeOf = (value) => (Number.isInteger(Number(value)) && Number(value) >= 10 && Number(value) <= 22 ? Number(value) : 13);

function registerIpc(ctx) {
  const { app, store, env, key, keyName, api, git, workspaces, files, terminals, transcripts, accounts, window: main, dialog, shell } = ctx;

  // the window's own page, and its top frame only (a frame object is not stable enough to compare by identity)
  const fromShell = (event) => {
    if (event.sender !== main.win.webContents) return false;
    const frame = event.senderFrame;
    return !frame || frame.parent === null;
  };
  // what a refusal of Orkosi says beside its words (which field, a rewrite it offers, where to go): given to the
  // window when it is plain data of a size a screen can use, never an error's own insides
  const detailsOf = (details) => {
    if (details === null || details === undefined || typeof details === 'function') return null;
    try {
      const text = JSON.stringify(details);
      return text && text.length <= 20000 ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };
  const handle = (channel, fn) =>
    ipcMain.handle(channel, async (event, ...args) => {
      if (!fromShell(event)) return { ok: false, error: { message: 'Not allowed.', code: 'FORBIDDEN' } };
      try {
        return { ok: true, value: await fn(...args) };
      } catch (err) {
        return {
          ok: false,
          error: {
            message: err?.message || String(err),
            code: err?.code || null,
            status: err?.status ?? null,
            details: detailsOf(err?.details),
          },
        };
      }
    });
  const on = (channel, fn) =>
    ipcMain.on(channel, (event, ...args) => {
      if (fromShell(event)) fn(...args);
    });

  // ── the app ───────────────────────────────────────────────────────────────────────────────────────────────────
  const state = () => ({
    version: app.getVersion(),
    platform: process.platform,
    environment: env(),
    environments: offered(env().id),
    customOrigin: store.get('customOrigin') || '',
    connected: Boolean(key()),
    // the place in front: Orkosi's pages, the work on this computer, or the app's own settings
    tab: ['build', 'settings'].includes(store.get('tab')) ? store.get('tab') : 'orkosi',
    signedIn: ctx.session.signedIn(),
    withoutAccount: store.get('withoutAccount') === true, // the person chose to work in folders without an account
    workspaceRoot: workspaces.root(),
    defaultRoot: defaultRoot(),
    defaultAgent: store.get('defaultAgent') || '',
    // a coding tool that can be driven without a terminal opens as a chat of the app, unless the person chose its terminal
    toolOpens: store.get('toolOpens') === 'terminal' ? 'terminal' : 'chat',
    appearance: ['light', 'dark'].includes(store.get('appearance')) ? store.get('appearance') : 'system',
    orchestrate: store.get('orchestrate') !== false, // a coding tool may start others from its terminal
    keepAwake: store.get('keepAwake') === true, // the computer is kept awake while a coding tool works, in any folder
    keepAwakeTasks: store.get('keepAwakeTasks') !== false, // and while a task is being built here (on unless turned off)
    ownFixRounds: store.get('ownFixRounds') !== false, // a task's checks run when its tool is done, what fails goes to it (own-checks.js)
    updates: store.get('updates') !== false, // the app says when a newer version of itself is out (updates.js)
    // Anthropic's own usage address is asked with the sign-in Claude Code keeps here: off unless turned on (limits.js)
    cursorPlanRequired: store.get('cursorPlanRequired') === true,
    claudePlanRequired: store.get('claudePlanRequired') === true,
    claudeUsageFromAnthropic: store.get('claudeUsageFromAnthropic') === true,
    cursorUsageFromCursor: store.get('cursorUsageFromCursor') === true, // the same for Cursor's own site and Cursor Agent's sign-in
    menuBar: store.get('menuBar') !== false, // Orkosi in the menu bar or the notification area (tray.js)
    keychain: store.encrypts(), // whether keys and tokens are encrypted by the system here (said in Settings)
    notices: store.get('notices') !== false, // the system says when a tool waits or finishes and when a task moves
    noticeSound: store.get('noticeSound') !== false, // with a sound, or silently
    pairedAnswers: store.get('pairedAnswers') === true, // a paired phone or browser may answer a waiting conversation (off unless turned on)
    terminalSize: sizeOf(store.get('terminalSize')), // the size of the text in the terminals
    crashReports: store.get('crashReports') === true, // a crash report posted to Orkosi: off until the person says so (diagnostics.js)
    home: os.homedir(),
  });
  const pairing = require('./paired-computer').createPairHost({
    workspaces,
    session: ctx.session,
    git,
    // the conversations of the shared folder, for a paired phone or browser (paired-chats.js): the same list and
    // the same way of giving a message as the chat screen (ctx.pairedChats, made beside chat:send below)
    chats: {
      list: (workspaceId) => ctx.pairedChats.list(workspaceId),
      open: (id) => ctx.pairedChats.open(id),
      say: (id, text, note) => ctx.pairedChats.say(id, text, note),
      allowed: () => store.get('pairedAnswers') === true,
    },
  });
  handle('pair:control', pairing.control);
  app.on('before-quit', pairing.close);
  main.win?.webContents?.on?.('did-start-loading', pairing.close);
  main.win?.webContents?.on?.('render-process-gone', pairing.close);
  main.win?.on?.('closed', pairing.close);
  handle('app:state', state);
  handle('app:set-tab', (tab) => {
    if (['orkosi', 'build', 'settings'].includes(tab)) ctx.setTab(tab);
    return state();
  });
  handle('open:external', (url) => openOutside(String(url), true));
  // a link to a place in the app (app-links.js): the one that opened the app, or arrived while it was open, taken
  // once by the window; and "Copy link" on a task or a page, written to the clipboard when it is such a link
  handle('links:take', () => ctx.links?.take() ?? null);
  handle('links:copy', (text) => {
    const link = String(text || '');
    if (!readAppLink(link, { scheme: APP_SCHEME })) throw new Error('That is not a link of the app.');
    clipboard.writeText(link);
    return true;
  });
  // a link in a terminal: the site a tool runs on this computer opens in the app, anything else in the browser
  // a link in a terminal or a chat: a site of this computer opens in the preview, which remembers whose it is
  handle('open:link', (url, terminalId) => {
    const term = terminalId ? terminals.list().find((t) => t.id === String(terminalId)) : null;
    return openPreview(String(url), term ? { workspaceId: term.workspaceId } : null, () => ctx.point());
  });
  // the ports the programs of a folder listen on (ports.js): listed, opened in the preview, the program stopped
  const ports = createPorts({ env: () => childEnv() });
  const portsOf = (id) => {
    const ws = workspaces.byId(String(id));
    if (!ws || ws.remote || !fs.existsSync(ws.dir)) return null;
    const others = workspaces
      .list()
      .filter((w) => !w.remote && w.id !== ws.id)
      .map((w) => w.dir);
    return { ws, others };
  };
  // ── this computer, and the others the person works on: how busy they are (machine.js), a newer version ─────────
  const otherHosts = () => [
    ...new Set(
      workspaces
        .list()
        .map((w) => w.remote?.host)
        .filter(Boolean),
    ),
  ];
  handle('machine:get', async () => {
    const now = await ctx.machine.sample();
    return {
      name: os.hostname().replace(/\.local$/, ''),
      system: process.platform,
      version: app.getVersion(),
      ...now,
      history: ctx.machine.history(),
      awake: { wanted: store.get('keepAwake') === true || store.get('keepAwakeTasks') !== false, held: ctx.awake?.held() === true },
      others: otherHosts(),
    };
  });
  handle('machine:other', async (host) => {
    // only a computer one of the person's folders is on is ever asked
    if (!otherHosts().includes(String(host))) throw new Error('No folder of yours is on that computer.');
    return remote.machine(String(host));
  });
  handle('updates:now', () => ctx.updates?.now() || null);
  handle('updates:check', () => ctx.updates?.check(true) || null); // "Look now" in Settings: switch or no switch
  handle('updates:open', (what) => {
    if (what === 'settings') {
      ctx.setTab?.('settings'); // the Updates card, where the download is followed
      return true;
    }
    const now = ctx.updates?.now();
    const url = now && (what === 'notes' ? now.page : now.download || now.page);
    if (url) shell.openExternal(url);
    return Boolean(url);
  });
  handle('ports:list', async (id) => {
    const at = portsOf(id);
    return at ? ports.of(at.ws.dir, at.others) : { supported: false, ports: [] };
  });
  handle('ports:open', ({ id, port }) => {
    const at = portsOf(id);
    if (!at || !ports.has(at.ws.dir, port)) throw new Error('That port is not in the list any more: look again.');
    return openPreviewWindow(`http://localhost:${Number(port)}`, { workspaceId: at.ws.id }, () => ctx.point());
  });
  handle('ports:stop', async ({ id, port }) => {
    const at = portsOf(id);
    if (!at) throw new Error('This folder is not on this computer.');
    return ports.stop(at.ws.dir, port, at.others);
  });
  // a port of a folder's other computer, brought here through the person's own ssh (remote.js): in a terminal of
  // its own, so a computer that asks for a password is answered there, and closing the terminal ends it
  const freePort = () =>
    new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.once('error', reject);
      probe.listen(0, '127.0.0.1', () => {
        const { port } = probe.address();
        probe.close(() => resolve(port));
      });
    });
  const broughtHere = (ws) => terminals.list().filter((t) => t.workspaceId === ws.id && t.forward && t.running);
  // the ports the programs of a folder on another computer listen on, there: found, so none has to be known by heart
  handle('remote:ports', async (id) => {
    const ws = workspaces.byId(String(id));
    if (!ws?.remote) throw new Error('This folder is on this computer: its ports are in the Ports list.');
    return { ports: await remote.ports(ws.remote.host, ws.remote.dir) };
  });
  handle('remote:forward', async ({ id, port, cols, rows }) => {
    await ctx.ptyReady;
    const ws = workspaces.byId(String(id));
    if (!ws?.remote) throw new Error('This folder is on this computer: its ports are in the Ports list.');
    const wanted = Number(port);
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > 65535) throw new Error('A port is a number from 1 to 65535.');
    const already = broughtHere(ws).find((t) => t.forward.port === wanted);
    if (already) return already;
    if (broughtHere(ws).length >= 8) throw new Error('Eight ports of that computer are here already: close one first.');
    const local = await freePort();
    return terminals.start({
      workspaceId: ws.id,
      cwd: ws.dir,
      env: await childEnv(),
      cols,
      rows,
      remote: true,
      ...(await remote.forward(ws.remote.host, wanted, local)),
      title: `Port ${wanted}`,
      kind: 'shell',
      forward: { port: wanted, local },
    });
  });
  handle('remote:forward-open', ({ id, terminal }) => {
    const ws = workspaces.byId(String(id));
    const term = ws?.remote ? broughtHere(ws).find((t) => t.id === String(terminal)) : null;
    if (!term) throw new Error('That port is not brought here any more.');
    const forwarding = () => broughtHere(ws).some((t) => t.id === term.id && t.forward.local === term.forward.local);
    return openPreviewWindow(`http://localhost:${term.forward.local}/`, { workspaceId: ws.id }, () => ctx.point(), forwarding);
  });
  // the keyboard shortcuts of the Build menu (keys.js): listed, changed, and silent while one is being pressed
  handle('keys:list', () => ctx.keys.list());
  handle('keys:set', ({ id, keys }) => {
    const now = ctx.keys.change(String(id), keys === null || keys === undefined ? null : String(keys));
    ctx.rebuildMenu();
    return now;
  });
  handle('keys:choosing', (on) => {
    ctx.keysPaused = Boolean(on);
    ctx.rebuildMenu();
  });
  // the person's own setup of their coding tool, the shortcuts reset, what Settings says of a newer version (customize-ipc.js)
  registerCustomizeIpc({ handle, ctx });
  // the log kept on this computer, its export, the notice of a crash (diagnostics-ipc.js)
  registerDiagnosticsIpc({ handle, ctx });
  // ── settings ──────────────────────────────────────────────────────────────────────────────────────────────────
  handle('settings:set', (patch) => {
    const next = {};
    if (typeof patch?.crashReports === 'boolean') next.crashReports = patch.crashReports;
    if (typeof patch?.defaultAgent === 'string') next.defaultAgent = patch.defaultAgent;
    if (typeof patch?.workspaceRoot === 'string') next.workspaceRoot = patch.workspaceRoot;
    if (typeof patch?.orchestrate === 'boolean') next.orchestrate = patch.orchestrate;
    if (typeof patch?.keepAwake === 'boolean') next.keepAwake = patch.keepAwake;
    if (typeof patch?.keepAwakeTasks === 'boolean') next.keepAwakeTasks = patch.keepAwakeTasks;
    if (typeof patch?.ownFixRounds === 'boolean') next.ownFixRounds = patch.ownFixRounds;
    if (typeof patch?.updates === 'boolean') next.updates = patch.updates;
    if (typeof patch?.cursorPlanRequired === 'boolean') next.cursorPlanRequired = patch.cursorPlanRequired;
    if (typeof patch?.claudePlanRequired === 'boolean') next.claudePlanRequired = patch.claudePlanRequired;
    if (typeof patch?.claudeUsageFromAnthropic === 'boolean') next.claudeUsageFromAnthropic = patch.claudeUsageFromAnthropic;
    if (typeof patch?.cursorUsageFromCursor === 'boolean') next.cursorUsageFromCursor = patch.cursorUsageFromCursor;
    if (typeof patch?.menuBar === 'boolean') next.menuBar = patch.menuBar;
    if (typeof patch?.notices === 'boolean') next.notices = patch.notices;
    if (typeof patch?.noticeSound === 'boolean') next.noticeSound = patch.noticeSound;
    if (typeof patch?.pairedAnswers === 'boolean') next.pairedAnswers = patch.pairedAnswers;
    if (['chat', 'terminal'].includes(patch?.toolOpens)) next.toolOpens = patch.toolOpens;
    if (patch?.terminalSize !== undefined) next.terminalSize = sizeOf(patch.terminalSize);
    if (['system', 'light', 'dark'].includes(patch?.appearance)) {
      next.appearance = patch.appearance;
      nativeTheme.themeSource = patch.appearance; // the window, its menus and what it draws follow at once
    }
    let stageChanged = false;
    if (typeof patch?.environment === 'string') {
      if (patch.environment === 'custom') {
        if (!isUsableOrigin(patch.customOrigin)) throw new Error('A custom address must start with https://, or be http://localhost.');
        next.customOrigin = new URL(patch.customOrigin).origin;
      }
      stageChanged = patch.environment !== store.get('environment') || next.customOrigin !== undefined;
      next.environment = patch.environment;
    }
    if (stageChanged) pairing.close();
    store.set(next);
    ctx.awake?.look(); // the switch may have been turned: held or given back at once
    if (next.updates !== undefined) ctx.updates?.check().then((now) => main?.send('update:ready', now));
    ctx.tray?.look(); // and the item in the menu bar shown or taken away
    if (stageChanged) {
      terminals.closeAll();
      // the conversations of the stage left stay kept (they are shown again when it is in use); the ones of this
      // computer's own folders and of the stage arrived at are listed again
      restoreRun += 1;
      direct.closeAll();
      restoreDirect().catch(() => {});
      // each stage has its own session and its own key: the one of the stage left is not used on the other
      ctx.session.forget();
      ctx.provider.cancel();
      main.send('session:changed', sessionIpc.who());
    }
    return state();
  });
  handle('settings:choose-root', async () => {
    const picked = await dialog.showOpenDialog(main.win, {
      title: 'Where task folders are kept',
      defaultPath: workspaces.root(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) return state();
    store.set({ workspaceRoot: picked.filePaths[0] });
    return state();
  });

  // ── the person's Orkosi session, and this computer's key made with it (session-ipc.js) ─────────────────────────
  handle('session:provider-ready', () => ctx.readyForSignIn());
  const sessionIpc = registerSessionIpc({
    stopSharing: pairing.close,
    handle,
    session: ctx.session,
    provider: ctx.provider,
    store,
    env,
    keyName,
    onKey: () => ctx.needs.look(),
    onSession: () => ctx.live?.look(),
    // a file of Orkosi kept on this computer: the person chooses where, in the system's own dialog
    saveAs: async (name, data) => {
      const plain = path.basename(String(name)).replace(/[\\/:*?"<>|]/g, '_') || 'download';
      // (a test run has nobody at a dialog: with its own data folder it may name the folder files are saved in)
      const testDir = process.env.ORKOSI_DESKTOP_USER_DATA && process.env.ORKOSI_DESKTOP_SAVE_DIR;
      if (testDir) {
        await fs.promises.writeFile(path.join(testDir, plain), data);
        return path.join(testDir, plain);
      }
      const picked = await dialog.showSaveDialog(main.win, { defaultPath: path.join(app.getPath('downloads'), plain) });
      if (picked.canceled || !picked.filePath) return null;
      await fs.promises.writeFile(picked.filePath, data);
      return picked.filePath;
    },
  });
  ctx.sessionIpc = sessionIpc;
  ctx.stopSharing = pairing.close;
  handle('connect:start', async () => {
    await sessionIpc.connect();
    return state();
  });
  handle('connect:paste', async (value) => {
    const pasted = String(value || '').trim();
    if (!/^ak_[0-9a-f]{20,}$/i.test(pasted)) throw new Error('That is not an Orkosi key: it starts with ak_.');
    const name = keyName();
    if (!name) throw new Error('Refresh your workspace before connecting this computer.');
    store.setSecret(name, pasted);
    store.set({ [`made:${name}`]: false });
    try {
      await api.listProducts();
    } catch (err) {
      if (store.secret(name) === pasted) store.setSecret(name, null);
      throw err;
    }
    ctx.needs.look();
    return state();
  });
  handle('connect:disconnect', async () => {
    await sessionIpc.disconnect(); // off this computer, and ended at Orkosi when the person is signed in
    return state();
  });

  // ── the tools on this computer ────────────────────────────────────────────────────────────────────────────────
  /**
   * GitHub's own command-line tool, which reads issues and pull requests for the app: there or not, and signed in
   * or not (its own answer to `gh auth status`; the app reads only whether it says yes).
   */
  const githubOf = async (searchPath) => {
    const gh = which('gh', searchPath);
    if (!gh) return { installed: false, signedIn: false };
    const env = { ...(await childEnv()), GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' };
    const signedIn = await new Promise((resolve) => {
      execFile(gh, ['auth', 'status'], { env, timeout: 15000, shell: process.platform === 'win32' }, (err) => resolve(!err));
    });
    return { installed: true, signedIn };
  };
  handle('tools:detect', async () => {
    const searchPath = await resolvePath();
    const [agents, gitVersion, github] = await Promise.all([
      detectAgents({ searchPath, env: await childEnv() }),
      git.version(),
      githubOf(searchPath),
    ]);
    // GitLab's own tool, when the person has it: which GitLabs it is signed in to
    const glab = which('glab', searchPath);
    const gitlabHosts = glab ? await gitlab.hosts(true).catch(() => []) : []; // asked anew: a sign-in since is seen
    return {
      agents,
      git: gitVersion,
      github,
      gitlab: { installed: Boolean(glab), hosts: gitlabHosts },
      editors: detectEditors(searchPath).map(({ id, name }) => ({ id, name })),
    };
  });
  /**
   * What a task built here needs, checked now (ready.js): the steps screen and the take read the same list. `agent`:
   * the coding tool that would start; `taskId` and `productSlug`: the task, so that the product's declared checks
   * are read when its code is on this computer already; `builtBy`: what Orkosi says of who has the task.
   */
  handle('ready:check', async ({ agent, taskId, productSlug, builtBy } = {}) => {
    const searchPath = await resolvePath();
    const toolEnv = await childEnv();
    const tool = agent ? (await detectAgents({ searchPath, env: toolEnv })).find((a) => a.id === agent) || null : null;
    const ws = taskId != null ? workspaces.byId(`${env().id}:${Number(taskId)}`) : null;
    const ofProduct = productSlug ? workspaces.list().find((w) => w.kind === 'task' && !w.remote && w.product === productSlug) : null;
    const dir = [ws?.dir, ofProduct?.repoDir].find((d) => d && fs.existsSync(d)) || null;
    // the same person took it on another computer: Orkosi says it is with them, and no folder of it is here
    const elsewhere =
      builtBy?.state === 'with_you' && !ws ? { tool: typeof builtBy.tool === 'string' ? builtBy.tool.slice(0, 60) : null } : null;
    return readiness(
      { tool, dir, elsewhere },
      { git: () => git.version(), which: (bin) => which(bin, searchPath), declaredChecks, env: toolEnv },
    );
  });

  // ── Orkosi ────────────────────────────────────────────────────────────────────────────────────────────────────
  handle('orkosi:products', () => api.listProducts());
  handle('orkosi:tasks', async (product) => {
    if (!product) return [];
    return (await api.listTasks({ product })).filter((task) => task.product_slug === product);
  });
  handle('orkosi:task', (id) => api.getTask(id));
  // a new task of a product, written in the app: created by the same door as any task, with the person's own key
  handle('orkosi:new-task', async (input) => {
    const title = String(input?.title ?? '').trim();
    const product = String(input?.product ?? '').trim();
    if (!key()) throw new Error('Connect this computer to Orkosi first.');
    if (!product) throw new Error('Choose the product the task belongs to.');
    if (!title) throw new Error('Say what should be done.');
    if (title.length > 500) throw new Error('The title is too long: 500 characters at most. The rest goes in the details.');
    return api.createTask({
      product,
      title,
      description: String(input?.description ?? '')
        .trim()
        .slice(0, 20000),
      // written to be built on this computer (NewTask.jsx): the result is code
      here: input?.here === true,
      tool: typeof input?.tool === 'string' ? input.tool.trim().slice(0, 60) || undefined : undefined,
    });
  });
  // the tasks that wait for the person, and the person's answer to one (needs.js); the window names a task by its
  // number and a choice by its id, and both are looked up in what Orkosi last listed
  handle('needs:list', () => ctx.needs.look());
  // whether the live connection to Orkosi is up (live.js); its changes arrive as `live:state` and `live:event`
  handle('live:state', () => (ctx.live ? ctx.live.state() : { connected: false, channels: {} }));
  handle('needs:decide', (input) =>
    ctx.needs.decide(input?.taskId, {
      decision: input?.decision,
      answer: input?.answer,
      option: input?.option,
      note: input?.note,
    }),
  );

  // ── workspaces ────────────────────────────────────────────────────────────────────────────────────────────────
  const step = (taskId) => (words) => main.send('workspace:step', { taskId, words });
  handle('ws:list', () => workspaces.list());
  handle('ws:open', async ({ taskId, agent, productSlug }) => {
    const tool = agentById(agent);
    const opened = await workspaces.open({
      taskId,
      agent: tool ? tool.id : 'shell',
      toolName: tool?.name,
      productSlug,
      onStep: step(taskId),
    });
    if (terminals.list(opened.workspace.id).some((t) => t.running)) workspaces.answers.discard(opened.workspace.id);
    fixRounds.reset(opened.workspace.id); // (a take, or a take again: the fix rounds of own-checks.js count from nothing)
    return opened;
  });
  // what Orkosi says about the task of a workspace now (after a hand back: its checks, review, shipping)
  // the report Orkosi wrote of a task of this computer: read as it is, shown in the app (TaskState.jsx)
  handle('ws:report', async (id) => {
    const ws = workspaces.byId(id);
    if (!ws || ws.kind === 'folder') throw new Error('Only a task of Orkosi has a report.');
    if (!key()) throw new Error('Connect this computer to Orkosi to read the report.');
    const report = await api.report(ws.taskId);
    const text = (value, most) => (typeof value === 'string' ? value.slice(0, most) : null);
    return {
      title: text(report?.title, 300) || ws.title,
      status: text(report?.status, 40),
      prUrl: /^https:\/\//.test(String(report?.pr_url || '')) ? String(report.pr_url) : null,
      completedAt: text(report?.completed_at, 40),
      markdown: text(report?.markdown, 200000) || '',
    };
  });
  handle('ws:task', async (id) => {
    const ws = workspaces.byId(id);
    if (!ws || ws.kind === 'folder' || !key()) return null;
    const task = await api.getTask(ws.taskId);
    // (a task Orkosi sent back to its owner reads as sent back, whatever the row is called: task-watch.js)
    const status = statusOf(task);
    if (!status) return null;
    if (ws.state === 'handed_back' && status !== ws.orkosiStatus) {
      workspaces.remember(ws.id, { orkosiStatus: status });
      main.send('workspace:task', { workspaceId: ws.id, status });
    }
    return {
      status,
      step: typeof task.current_step === 'string' ? task.current_step.slice(0, 200) : null,
      prUrl: /^https:\/\//.test(String(task.pr_url || '')) ? String(task.pr_url) : null,
    };
  });
  handle('ws:status', (id) => workspaces.status(id));
  handle('ws:note', ({ id, note }) => workspaces.setNote(String(id), note));
  // no notices from a folder, and the folders with something not seen yet (notices.js)
  handle('ws:mute', ({ id, muted }) => workspaces.setMuted(String(id), muted === true));
  handle('unread:list', () => ctx.unread.list());
  on('ws:front', (id) => ctx.unread.inFront(typeof id === 'string' ? id : null));
  // the skills and the servers the coding tools have in a folder, read from the tools' own files (kit.js)
  handle('ws:kit', async (id) => {
    const ws = workspaces.byId(String(id));
    if (ws?.remote) throw new Error('On another computer the tools keep their skills and servers there: ask the tool in its terminal.');
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('The folder of this task is not on this computer.');
    return readKit({ cwd: ws.dir, env: await childEnv() });
  });
  // a server of Claude Code added or taken away for the folder, by the tool's own command (kit-change.js)
  const kitChange = createKitChange({ run: execFile });
  const changeKit = async (what, input) => {
    const ws = workspaces.byId(String(input?.id));
    if (ws?.remote) throw new Error('On another computer the tools keep their skills and servers there: ask the tool in its terminal.');
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('The folder of this task is not on this computer.');
    const found = (await detectAgents({ searchPath: await resolvePath() })).find((a) => a.id === 'claude');
    if (!found?.installed) throw new Error('Claude Code is not installed on this computer.');
    const said = await kitChange[what](
      found.path,
      { name: input?.name, target: input?.target, from: input?.from },
      { cwd: ws.dir, env: await childEnv() },
    );
    return { said, kit: readKit({ cwd: ws.dir, env: await childEnv() }) };
  };
  handle('kit:add-server', (input) => changeKit('add', input));
  handle('kit:remove-server', (input) => changeKit('remove', input));
  // (a folder on another computer: its files are listed, read and saved there, through the person's own ssh)
  const there = (id) => {
    const ws = workspaces.byId(String(id));
    return ws?.remote ? ws.remote : null;
  };
  handle('file:list', async (id) => {
    const at = there(id);
    return at ? (await remote.files(at.host, at.dir)).files : files.list(id);
  });
  handle('file:read', (input) => {
    const at = there(input?.id);
    return at ? remote.read(at.host, at.dir, input?.path) : files.read(input?.id, input?.path);
  });
  handle('file:write', (input) => {
    const at = there(input?.id);
    return at
      ? remote.write(at.host, at.dir, input?.path, input?.text, input?.expected)
      : files.write(input?.id, input?.path, input?.text, input?.expected);
  });
  handle('file:discard', (input) => {
    const at = there(input?.id);
    return at ? remote.discard(at.host, at.dir, input?.path) : files.discard(input?.id, input?.path);
  });
  handle('file:search', (input) => {
    const at = there(input?.id);
    return at ? remote.search(at.host, at.dir, input?.query) : files.search(input?.id, input?.query);
  });
  // a picture as bytes, and the files and folders of the list made, renamed and deleted: of a folder on this computer
  const changes = createFileChanges({ files, git, trash: (full) => shell.trashItem(full) });
  handle('file:picture', (input) => {
    if (there(input?.id)) throw new Error('A picture of a folder on another computer is not shown here.');
    return files.picture(input?.id, input?.path, input?.known);
  });
  handle('file:folders', (id) => changes.folders(id));
  handle('file:create', (input) => changes.create(input?.id, { folder: input?.folder, name: input?.name, kind: input?.kind }));
  handle('file:rename', (input) => changes.rename(input?.id, input?.path, input?.name));
  handle('file:remove', (input) => changes.remove(input?.id, input?.path, { forGood: input?.forGood === true }));
  handle('ws:hand-back', ({ id, notes, message, allowSecrets }) => {
    const ws = workspaces.byId(id);
    // what was checked on this computer goes with the person's notes (own-checks.js), their words first and whole
    const run = checkRuns.current(String(id));
    return workspaces.handBack({
      id,
      checks: () => checkRuns.current(String(id)),
      notes: notesWithChecks(notes, run && !run.running ? run : null),
      message,
      allowSecrets: allowSecrets === true,
      onStep: step(ws?.taskId),
    });
  });
  handle('ws:give-back', (id) => workspaces.giveBack(id));
  // the project's own script for a folder that is removed (orca.yaml `scripts.archive`): shown to the person first
  // (ws:archive), run before the removal only when they said so; when it fails the folder stays
  handle('ws:archive', (id) => workspaces.archiveOf(id)?.script || null);
  const runArchive = async (archive) => {
    const file = writeSetupRunner({
      script: archive.script,
      dir: path.join(app.getPath('userData'), 'setup'),
      name: 'archive-run.sh',
      done: 'Clean-up finished.',
    });
    const runner = setupInvocation(file, await childEnv(archive.env));
    await new Promise((resolve, reject) => {
      execFile(
        runner.file,
        runner.args,
        { cwd: archive.dir, env: runner.env, timeout: 120000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
        (err, out, said) => {
          if (!err) return resolve();
          const last = `${out || ''}\n${said || ''}`
            .split('\n')
            .filter((line) => line.trim())
            .slice(-3)
            .join(' ');
          return reject(
            Object.assign(new Error(`The project’s clean-up script did not finish${last ? `: ${last.slice(0, 300)}` : '.'}`), {
              code: 'ARCHIVE_FAILED',
            }),
          );
        },
      );
    });
  };
  handle('ws:remove', async ({ id, force, archive }) => {
    const script = archive ? workspaces.archiveOf(id) : null;
    // unsaved work is asked about before anything runs: the script is for a folder that really goes
    if (script && !force) await workspaces.remove(id, { dry: true });
    if (script) await runArchive(script);
    terminals.closeWorkspace(id);
    for (const chat of direct.list(id)) direct.close(chat.id);
    keepDirect();
    await workspaces.remove(id, { force: Boolean(force) });
    browserPane.closeAll(id);
    schedules.forget(id); // what was to run there on a schedule goes with it
    triggers.forget(id); // and what was to run there on an event
    return workspaces.list();
  });
  handle('ws:add-folder', async (product, options) => {
    const picked = await dialog.showOpenDialog(main.win, {
      title: options?.newIdea ? 'Choose an empty folder' : 'Open a folder',
      properties: options?.newIdea ? ['openDirectory', 'createDirectory'] : ['openDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    return workspaces.addFolder(picked.filePaths[0], product, options);
  });
  // ── a folder on another computer, through the person's own ssh (remote.js) ───────────────────────────────────
  const remote = createRemote({
    find: async () => which('ssh', await resolvePath()),
    env: () => childEnv(),
    // a test run reads a config of its own, never the person's
    ...(process.env.ORKOSI_DESKTOP_SSH_CONFIG ? { config: () => String(process.env.ORKOSI_DESKTOP_SSH_CONFIG) } : {}),
  });
  // the conversation of a tool there, mirrored here read-only while a window shows it (remote-chat.js)
  const remoteChats = createRemoteChats({
    remote,
    transcripts,
    terminals,
    workspaces,
    formatOf,
    dir: path.join(app.getPath('userData'), 'remote-chats'),
    log: (words) => console.warn(words),
  });
  /** The coding tools the person's shell on that computer finds, by the names this app knows them under. */
  const remoteTools = async (host) => {
    const found = await remote.tools(
      host,
      AGENTS.map((a) => a.bin),
    );
    return AGENTS.filter((a) => found.includes(a.bin)).map((a) => a.id);
  };
  handle('remote:hosts', () => remote.hosts());
  handle('ws:add-remote', async (input) => {
    const at = await remote.check(input?.host, input?.dir);
    return workspaces.addRemote({ ...at, product: input.product, tools: await remoteTools(at.host) });
  });
  // asked again when the folder is opened: a tool installed there since, the branch it is on now
  handle('remote:look', async (id) => {
    const ws = workspaces.byId(String(id));
    if (!ws?.remote) return null;
    const at = await remote.check(ws.remote.host, ws.remote.dir);
    const now = { ...ws.remote, branch: at.branch, tools: await remoteTools(at.host) };
    workspaces.remember(ws.id, { remote: now });
    return now;
  });
  // what changed there, and one file's change: read only, and only a file the last list named
  /**
   * What a service's last list showed, by id. `reset` (the account was changed or taken away) empties it and marks
   * the change: a list asked of the account before and answered after never fills it again.
   */
  const listedOf = () => {
    const map = new Map();
    map.turn = 0;
    map.reset = () => {
      map.turn += 1;
      map.clear();
    };
    return map;
  };
  const remoteListed = new Map();
  handle('remote:changes', async (id) => {
    const ws = workspaces.byId(String(id));
    if (!ws?.remote) return null;
    const read = await remote.changes(ws.remote.host, ws.remote.dir);
    remoteListed.set(ws.id, new Map(read.files.filter((f) => f.shown).map((f) => [f.path, f.fresh])));
    return read;
  });
  handle('remote:diff', async (id, file) => {
    const ws = workspaces.byId(String(id));
    if (!ws?.remote) return null;
    const listed = remoteListed.get(ws.id);
    if (!listed?.has(String(file))) throw new Error('That file is not in the list any more: look again.');
    return remote.diff(ws.remote.host, ws.remote.dir, String(file), listed.get(String(file)));
  });
  handle('ws:add-worktree', (input) => {
    // an issue chosen in the dialog: its number and title, as GitHub (or GitLab) gave them
    const picked = input?.issue;
    const issue =
      Number.isInteger(picked?.number) && picked.number > 0 && typeof picked.title === 'string'
        ? {
            number: picked.number,
            title: picked.title.slice(0, 300),
            url: /^https:\/\//.test(String(picked.url)) ? String(picked.url) : null,
          }
        : null;
    // an issue the folder's last list read from GitLab: the coding tool is told to read it with GitLab's own tool
    if (issue && labIssues.has(`${input?.fromId}:${issue.number}`)) issue.message = labIssueMessage(issue);
    // a pull request chosen there: the one the repository's own list showed, by its number
    const pull = Number.isInteger(input?.pull) ? listed.get(`${input?.fromId}:${input.pull}`) || null : null;
    if (Number.isInteger(input?.pull) && !pull) throw new Error('That pull request is no longer in the list.');
    // an issue of Linear chosen there: the one the last list showed, by its id
    const ofLinear = typeof input?.linear === 'string' ? linearListed.get(input.linear) || null : null;
    if (typeof input?.linear === 'string' && !ofLinear) throw new Error('That issue is no longer in the list.');
    // or one of Jira, read and written into the folder the same way (jira.js)
    const ofJira = typeof input?.jira === 'string' ? jiraListed.get(input.jira) || null : null;
    if (typeof input?.jira === 'string' && !ofJira) throw new Error('That issue is no longer in the list.');
    // or one of a Gitea (gitea.js)
    const ofGitea = typeof input?.gitea === 'string' ? giteaListed.get(input.gitea) || null : null;
    if (typeof input?.gitea === 'string' && !ofGitea) throw new Error('That issue is no longer in the list.');
    // or a work item of Azure DevOps (azure.js)
    const ofAzure = typeof input?.azure === 'string' ? azureListed.get(input.azure) || null : null;
    if (typeof input?.azure === 'string' && !ofAzure) throw new Error('That work item is no longer in the list.');
    return workspaces.addWorktree({
      fromId: input?.fromId,
      branch: input?.branch,
      base: input?.base,
      issue,
      pull,
      linear: ofLinear || ofJira || ofGitea || ofAzure,
    });
  });
  // ── Jira: the issues it has for the person, read with a token of their own kept by the keychain (jira.js) ─────
  const jira = createJira({
    site: () => store.get('jiraSite') || null,
    email: () => store.get('jiraEmail') || null,
    token: () => store.secret('jira'),
  });
  const jiraListed = listedOf(); // key → the issue, as the last list showed it
  const jiraState = () => ({
    connected: Boolean(store.secret('jira') && store.get('jiraSite')),
    name: store.get('jiraName') || null,
    site: store.get('jiraSite') || null,
  });
  handle('jira:state', jiraState);
  handle('jira:connect', async (typed) => {
    // (an address of this computer is a Jira only in a test run, which has a data folder of its own)
    const at = jira.read(typed || {}, { local: Boolean(process.env.ORKOSI_DESKTOP_USER_DATA) });
    const who = await jira.who(at); // asked of Jira before it is kept: a sign-in that does not work is not saved
    store.setSecret('jira', at.token);
    store.set({ jiraSite: at.site, jiraEmail: at.email || '', jiraName: who.name });
    jiraListed.reset(); // an issue listed from the Jira of before starts nothing here
    return jiraState();
  });
  handle('jira:disconnect', () => {
    store.setSecret('jira', null);
    store.set({ jiraSite: '', jiraEmail: '', jiraName: '' });
    jiraListed.reset();
    return jiraState();
  });
  // ── Gitea (Forgejo, Codeberg): the issues it has for the person, read with a token of their own (gitea.js) ────
  const gitea = createGitea({ site: () => store.get('giteaSite') || null, token: () => store.secret('gitea') });
  const giteaListed = listedOf(); // id → the issue, as the last list showed it
  const giteaState = () => ({
    connected: Boolean(store.secret('gitea') && store.get('giteaSite')),
    name: store.get('giteaName') || null,
    site: store.get('giteaSite') || null,
  });
  handle('gitea:state', giteaState);
  handle('gitea:connect', async (typed) => {
    // (an address of this computer is a Gitea only in a test run, which has a data folder of its own)
    const at = gitea.read(typed || {}, { local: Boolean(process.env.ORKOSI_DESKTOP_USER_DATA) });
    const who = await gitea.who(at); // asked of that Gitea before it is kept: a token that does not work is not saved
    store.setSecret('gitea', at.token);
    store.set({ giteaSite: at.site, giteaName: who.name });
    giteaListed.reset(); // an issue listed from the Gitea of before starts nothing here
    return giteaState();
  });
  handle('gitea:disconnect', () => {
    store.setSecret('gitea', null);
    store.set({ giteaSite: '', giteaName: '' });
    giteaListed.reset();
    return giteaState();
  });
  handle('gitea:issues', async () => {
    if (!giteaState().connected) return { connected: false, issues: [] };
    let found;
    const turn = giteaListed.turn;
    try {
      found = await gitea.issues();
    } catch (err) {
      return { connected: true, issues: [], why: err.message };
    }
    // (asked of the account before, answered after it was changed: not this account's list)
    if (turn !== giteaListed.turn) return { connected: giteaState().connected, issues: [] };
    giteaListed.clear();
    for (const issue of found) giteaListed.set(issue.id, issue);
    return {
      connected: true,
      issues: found.map((issue) => ({
        id: issue.id,
        title: issue.title,
        state: null,
        branch: issue.branch,
        message: linearMessageOf(issue),
      })),
    };
  });
  // the pull requests of that Gitea and their checks, with the same connection (gitea-pulls.js; asked by `forges`)
  const giteaPulls = createGiteaPulls({ site: () => store.get('giteaSite') || null, token: () => store.secret('gitea') });
  // ── Bitbucket: the pull requests it has for the person, read with an API token of their own (bitbucket.js) ────
  // its API is at api.bitbucket.org; the tests point it at a stand-in on this computer, only in a test run (which
  // has a data folder of its own: the person's sign-in is not in it), and nothing else is ever accepted in its place
  const bitbucketApi = () => {
    const other = process.env.ORKOSI_DESKTOP_USER_DATA ? String(process.env.ORKOSI_DESKTOP_BITBUCKET_URL || '') : '';
    return /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(other) ? other : BITBUCKET_API;
  };
  const bitbucket = createBitbucket({
    email: () => store.get('bitbucketEmail') || null,
    token: () => store.secret('bitbucket'),
    workspace: () => store.get('bitbucketWorkspace') || null,
    api: bitbucketApi,
  });
  const bitbucketState = () => ({
    connected: Boolean(store.secret('bitbucket') && store.get('bitbucketEmail') && store.get('bitbucketWorkspace')),
    name: store.get('bitbucketName') || null,
    workspace: store.get('bitbucketWorkspace') || null,
  });
  handle('bitbucket:state', bitbucketState);
  handle('bitbucket:connect', async (typed) => {
    const at = bitbucket.read(typed || {});
    const who = await bitbucket.who(at); // asked of Bitbucket before it is kept: a sign-in that does not work is not saved
    store.setSecret('bitbucket', at.token);
    store.set({ bitbucketEmail: at.email, bitbucketWorkspace: at.workspace, bitbucketName: who.name });
    return bitbucketState();
  });
  handle('bitbucket:disconnect', () => {
    store.setSecret('bitbucket', null);
    store.set({ bitbucketEmail: '', bitbucketWorkspace: '', bitbucketName: '' });
    return bitbucketState();
  });
  // ── Azure DevOps: the work items and pull requests it has for the person, read with a token of their own (azure.js)
  const azure = createAzure({ site: () => store.get('azureSite') || null, token: () => store.secret('azure') });
  const azureListed = listedOf(); // id → the work item, as the last list showed it
  const azureState = () => ({
    connected: Boolean(store.secret('azure') && store.get('azureSite')),
    name: store.get('azureName') || null,
    site: store.get('azureSite') || null,
  });
  handle('azure:state', azureState);
  handle('azure:connect', async (typed) => {
    // (an address of this computer is an Azure DevOps only in a test run, which has a data folder of its own)
    const at = azure.read(typed || {}, { local: Boolean(process.env.ORKOSI_DESKTOP_USER_DATA) });
    const who = await azure.who(at); // asked of Azure before it is kept: a token that does not work is not saved
    store.setSecret('azure', at.token);
    store.set({ azureSite: at.site, azureName: who.name });
    azureListed.reset(); // a work item listed from the organization of before starts nothing here
    return azureState();
  });
  handle('azure:disconnect', () => {
    store.setSecret('azure', null);
    store.set({ azureSite: '', azureName: '' });
    azureListed.reset();
    return azureState();
  });
  handle('azure:items', async () => {
    if (!azureState().connected) return { connected: false, issues: [] };
    let found;
    const turn = azureListed.turn;
    try {
      found = await azure.items();
    } catch (err) {
      return { connected: true, issues: [], why: err.message };
    }
    // (asked of the account before, answered after it was changed: not this account's list)
    if (turn !== azureListed.turn) return { connected: azureState().connected, items: [] };
    azureListed.clear();
    for (const item of found) azureListed.set(item.id, item);
    return {
      connected: true,
      issues: found.map((i) => ({ id: i.id, title: i.title, state: i.state, branch: i.branch, message: linearMessageOf(i) })),
    };
  });
  // the pull requests of a folder whose repository is on one of the three (forges.js): asked only when connected
  const forges = createForges({
    bitbucket,
    azure,
    gitea: giteaPulls,
    connected: {
      bitbucket: () => bitbucketState().connected,
      azure: () => (azureState().connected ? azureState().site : null),
      gitea: () => (giteaState().connected ? giteaState().site : null),
    },
  });
  handle('jira:issues', async () => {
    if (!jiraState().connected) return { connected: false, issues: [] };
    let found;
    const turn = jiraListed.turn;
    try {
      found = await jira.issues();
    } catch (err) {
      return { connected: true, issues: [], why: err.message };
    }
    // (asked of the account before, answered after it was changed: not this account's list)
    if (turn !== jiraListed.turn) return { connected: jiraState().connected, issues: [] };
    jiraListed.clear();
    for (const i of found) jiraListed.set(i.id, i);
    return {
      connected: true,
      issues: found.map((i) => ({ id: i.id, title: i.title, state: i.state, branch: i.branch, message: linearMessageOf(i) })),
    };
  });

  // ── Linear: the issues it has for the person, read with a key of their own kept by the keychain (linear.js) ───
  const linearEndpoint = () => {
    // the tests point it at a stand-in on this computer; nothing else is ever accepted in its place
    // and only in a test run, which has a data folder of its own: the person's key is not in it
    const other = process.env.ORKOSI_DESKTOP_USER_DATA ? String(process.env.ORKOSI_DESKTOP_LINEAR_URL || '') : '';
    return /^http:\/\/127\.0\.0\.1:\d{2,5}\//.test(other) ? other : LINEAR_ENDPOINT;
  };
  const linear = createLinear({ key: () => store.secret('linear'), endpoint: linearEndpoint });
  const linearListed = listedOf(); // id → the issue, as the last list showed it
  const linearState = () => ({ connected: Boolean(store.secret('linear')), name: store.get('linearName') || null });
  handle('linear:state', linearState);
  handle('linear:connect', async (pasted) => {
    const secret = String(pasted || '').trim();
    if (!linear.looksLikeKey(secret)) throw new Error('That is not a key of Linear. Copy the whole key and paste it here.');
    const who = await linear.who(secret); // asked of Linear before it is kept: a key that does not work is not saved
    store.setSecret('linear', secret);
    store.set({ linearName: who.name });
    linearListed.reset(); // the issues of the account before are not this one's
    return linearState();
  });
  handle('linear:disconnect', () => {
    store.setSecret('linear', null);
    store.set({ linearName: '' });
    linearListed.reset();
    return linearState();
  });
  handle('linear:issues', async () => {
    if (!store.secret('linear')) return { connected: false, issues: [] };
    let found;
    const turn = linearListed.turn;
    try {
      found = await linear.issues();
    } catch (err) {
      return { connected: true, why: err.message, issues: [] };
    }
    // (asked of the account before, answered after it was changed: not this account's list)
    if (turn !== linearListed.turn) return { connected: linearState().connected, issues: [] };
    linearListed.clear();
    for (const i of found) linearListed.set(i.id, i);
    return {
      connected: true,
      issues: found.map((i) => ({ id: i.id, title: i.title, state: i.state, branch: i.branch, message: linearMessageOf(i) })),
    };
  });
  // the open pull requests of a GitHub repository: one can be opened in a folder of its own, to read or to work on
  const listed = new Map(); // `${workspace}:${number}` → the pull request, as the last list of the folder showed it
  /** The open pull requests of a folder's repository, from whichever service it is on (also read by a trigger). */
  const openPullsOf = async (ws) => {
    const hub = await onGitHub(ws.dir);
    const forge = hub ? null : await forgeOf(ws.dir);
    const lab = hub || forge ? null : await onGitLab(ws.dir);
    if (!hub && !forge && !lab) return { available: false, pulls: [] };
    // on GitLab they are merge requests: listed in the same shape, each with what the coding tool is told; on
    // Bitbucket, Azure DevOps or a Gitea (forges.js) the same shape, each told already
    const found = forge ? await forges.pulls(forge) : lab ? await gitlab.merges(ws.dir, lab) : await issues.pulls(ws.dir);
    return { ...found, pulls: found.pulls.map((p) => ({ ...p, message: p.message || (lab ? labMergeMessage(p) : pullMessageOf(p)) })) };
  };
  handle('ws:pulls', async (id) => {
    const ws = workspaces.byId(id);
    if (!ws || !fs.existsSync(ws.dir)) return { available: false, pulls: [] };
    const found = await openPullsOf(ws);
    for (const key of [...listed.keys()]) if (key.startsWith(`${id}:`)) listed.delete(key);
    for (const p of found.pulls) listed.set(`${id}:${p.number}`, p);
    return found;
  });
  handle('ws:commit', (input) =>
    workspaces.commit({ id: input?.id, message: input?.message, files: Array.isArray(input?.files) ? input.files.map(String) : null }),
  );
  handle('ws:update', (id) => workspaces.update(id));
  handle('ws:push', (id) => workspaces.push(id));
  const pullRequests = createPullRequests({ find: async () => which('gh', await resolvePath()), env: () => childEnv() });
  // only a repository of GitHub is asked about: gh is never run on a folder that has nothing to do with it
  // asked of a folder of this computer only: the stand-in of a folder on another computer is no repository of its own
  const onGitHub = async (dir) =>
    !workspaces.list().some((w) => w.remote && w.dir === dir) &&
    /github\.com[:/]/i.test((await git.run(['remote', 'get-url', 'origin'], { cwd: dir, allowFail: true })).trim());
  // the same for a repository of GitLab, with the person's own glab (gitlab.js): the project its remote names, or null
  const gitlab = createGitLab({ find: async () => which('glab', await resolvePath()), env: () => childEnv() });
  const onGitLab = async (dir) => {
    if (workspaces.list().some((w) => w.remote && w.dir === dir)) return null;
    return gitlab.project((await git.run(['remote', 'get-url', 'origin'], { cwd: dir, allowFail: true })).trim());
  };
  // and for a repository on Bitbucket, on Azure DevOps or on the connected Gitea (forges.js): which, or null
  const forgeOf = async (dir) => {
    if (workspaces.list().some((w) => w.remote && w.dir === dir)) return null;
    return forges.of((await git.run(['remote', 'get-url', 'origin'], { cwd: dir, allowFail: true })).trim());
  };
  const issues = createIssues({ find: async () => which('gh', await resolvePath()), env: () => childEnv() });
  const labIssues = new Set(); // `${workspace}:${number}` of the issues the last list of a folder read from GitLab
  handle('ws:issues', async (id) => {
    const ws = workspaces.byId(id);
    if (!ws || !fs.existsSync(ws.dir)) return { available: false, issues: [] };
    const hub = await onGitHub(ws.dir);
    // (a repository on Bitbucket, Azure DevOps or a Gitea has no issues read here: those trackers are in Settings)
    const lab = hub || (await forgeOf(ws.dir)) ? null : await onGitLab(ws.dir);
    if (!hub && !lab) return { available: false, issues: [] };
    const found = lab ? await gitlab.issues(ws.dir, lab) : await issues.list(ws.dir);
    // what the coding tool will be told for each: the project's own words when it has them (orca.yaml), else the app's
    const from = ws.repoDir || ws.dir;
    const told = (i) => issueCommandOf(from, i) || (lab ? labIssueMessage(i) : messageOf(i));
    for (const key of [...labIssues]) if (key.startsWith(`${id}:`)) labIssues.delete(key);
    if (lab) for (const i of found.issues) labIssues.add(`${id}:${i.number}`);
    return { ...found, issues: found.issues.map((i) => ({ ...i, message: told(i) })) };
  });
  /** The pull request of a workspace's branch, with what its reviewers wrote while it is open. */
  const pullOf = async (id) => {
    const ws = workspaces.byId(id);
    if (!ws || ws.remote || !fs.existsSync(ws.dir)) return { available: false, found: false };
    const branch = (await git.run(['branch', '--show-current'], { cwd: ws.dir, allowFail: true })).trim();
    if (!(await onGitHub(ws.dir))) {
      // on Bitbucket, Azure DevOps or a Gitea: the pull request of the branch and its checks, from the connected service
      const forge = await forgeOf(ws.dir);
      if (forge) return forges.pullOf(forge, branch);
      // on GitLab it is a merge request: its state, its pipeline, and the threads of its review that are still open
      const lab = await onGitLab(ws.dir);
      if (!lab) return { available: true, found: false, why: 'none', github: false };
      const mr = await gitlab.of(ws.dir, lab, branch);
      if (!mr.found || !['OPEN', 'DRAFT'].includes(mr.state)) return mr;
      const said = await gitlab.review(ws.dir, lab, mr.number);
      return { ...mr, threads: openThreads(said), reviews: said.reviews, said };
    }
    const pr = { ...(await pullRequests.of(ws.dir, branch)), github: true };
    if (!pr.found || !['OPEN', 'DRAFT'].includes(pr.state)) return pr;
    const said = await pullRequests.review(ws.dir, pr.url);
    return { ...pr, threads: openThreads(said), reviews: said.reviews.filter((r) => r.state === 'CHANGES_REQUESTED'), said };
  };
  /** What the window is told about it: the open threads, not everything that was ever said. */
  const shown = (pr) => Object.fromEntries(Object.entries(pr).filter(([name]) => name !== 'said'));
  handle('ws:pull-request', async (id) => shown(await pullOf(id)));
  // words drafted by the person's coding tool, and the rest of a pull request: a failed check's log, a reply, the merge
  const sourceControl = registerSourceControlIpc({
    handle,
    workspaces,
    git,
    env: () => childEnv(),
    find: async (bin) => which(bin, await resolvePath()),
    gh: pullRequests.gh,
    pullOf,
    shown,
  });
  app.on('will-quit', sourceControl.stop);
  handle('ws:pr-create', async ({ id, title, body, draft }) => {
    const ws = workspaces.byId(id);
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('This folder is no longer on this computer.');
    const branch = (await git.run(['branch', '--show-current'], { cwd: ws.dir, allowFail: true })).trim();
    const hub = await onGitHub(ws.dir);
    // (read only on Bitbucket, Azure DevOps and a Gitea: a pull request there is opened on the service's own page)
    const forge = hub ? null : await forgeOf(ws.dir);
    if (forge)
      throw new Error(`A pull request on ${forge.name} is opened on its own site, not from here; once it exists it is shown here.`);
    const lab = hub ? null : await onGitLab(ws.dir);
    if (lab) {
      await gitlab.create(ws.dir, lab, { branch, title, body, draft: Boolean(draft) });
      return shown(await pullOf(id));
    }
    if (!hub) throw new Error('This folder comes from neither GitHub nor GitLab.');
    await pullRequests.create(ws.dir, { branch, title, body, draft: Boolean(draft) });
    return shown(await pullOf(id));
  });
  // what a review asks for, or which checks failed, handed to the coding tool at work in the folder: the message is
  // made here from what GitHub says now, and typed into that tool's terminal
  handle('ws:pr-ask', async ({ id, terminal, about }) => {
    const t = terminals.startOf(terminal);
    if (!t || t.workspaceId !== id) throw new Error('Start a coding tool in this folder first.');
    if (about?.log) {
      const told = sourceControl.logMessageOf(id, about.log);
      if (!told) throw new Error('Read the log of that check first.');
      terminals.say(terminal, told);
      return true;
    }
    const pr = await pullOf(id);
    // (on Bitbucket, Azure DevOps or a Gitea the checks are read, not the review: forges.js)
    const forChecks = pr.host ? forgeChecksMessage : pr.gitlab ? labChecksMessage : checksMessage;
    const forReview = pr.gitlab ? labReviewMessage : reviewMessage;
    const text = pr.found ? (about === 'checks' ? forChecks(pr) : forReview(pr, pr.said)) : null;
    const request = pr.gitlab ? 'merge request' : 'pull request';
    if (!text) throw new Error(about === 'checks' ? `No check of the ${request} has failed.` : 'The review asks for nothing now.');
    terminals.say(terminal, text);
    return true;
  });
  // reading what changed before it is saved: all of it in one view (all-changes.js), and the notes written on its
  // lines, kept with the folder and handed to the coding tool together (review-notes.js)
  const notes = createReviewNotes({ workspaces, files });
  const allChanges = createAllChanges({ workspaces, git, files });
  handle('review:changes', (id) => allChanges(String(id)));
  handle('review:notes', (id) => notes.list(String(id)));
  handle('review:add', ({ id, ...note }) => notes.add(String(id), note));
  handle('review:edit', ({ id, note, body }) => notes.edit(String(id), String(note), body));
  handle('review:remove', ({ id, notes: gone }) => notes.remove(String(id), Array.isArray(gone) ? gone.map(String) : []));
  handle('review:send', ({ id, terminal }) => {
    const tool = [...terminals.list(id), ...direct.list(id)].find((t) => t.id === terminal && t.kind === 'agent');
    if (!tool) throw new Error('Start a coding tool in this folder first.');
    // words typed into a question of the tool would be taken for its answer
    if (tool.activity === 'waiting' && tool.why === 'asks')
      throw new Error('The coding tool is asking you something. Answer it first, then send the notes.');
    return notes.send(String(id), (text) => (direct.has(terminal) ? (direct.say(terminal, text), true) : terminals.say(terminal, text)));
  });
  // ── the product's own checks, run here before the hand-back, and the fix rounds given to the tool (own-checks.js) ──
  const toolOf = (terminal) => {
    const t = [...terminals.list(), ...direct.list()].find((s) => s.id === terminal && s.kind === 'agent');
    return t ? { ...t, name: agentById(t.agent)?.name || t.title || 'the coding tool' } : null;
  };
  const sayTo = (terminal, text) => (direct.has(terminal) ? (direct.say(terminal, text), true) : terminals.say(terminal, text));
  const checkRuns = createCheckRuns({
    workspaces,
    treeOf: (dir) => checkTree(git, dir),
    env: () => childEnv(),
    emit: (channel, payload) => main.send(channel, payload),
  });
  const fixRounds = createFixRounds({
    runs: checkRuns,
    workspaces,
    toolOf,
    say: sayTo,
    enabled: () => store.get('ownFixRounds') !== false,
  });
  ctx.fixRounds = fixRounds; // (index.js tells it every change of a terminal's state)
  app.on('will-quit', checkRuns.stopAll);
  handle('checks:state', (id) => ({
    declared: checkRuns.declaredOf(String(id)),
    run: checkRuns.current(String(id)),
    rounds: fixRounds.stateOf(String(id)),
  }));
  handle('checks:start', (id) => checkRuns.start(String(id), { by: 'person' }));
  handle('checks:stop', (id) => {
    fixRounds.stop(String(id));
    return checkRuns.stop(String(id));
  });
  // what failed, in one message to the coding tool at work in the folder
  handle('checks:give', ({ id, terminal }) => {
    const tool = toolOf(String(terminal));
    if (!tool || tool.workspaceId !== id || !tool.running) throw new Error('Start a coding tool in this folder first.');
    if (tool.activity === 'waiting' && tool.why === 'asks')
      throw new Error('The coding tool is asking you something. Answer it first, then give it the failures.');
    const text = checkRuns.message(String(id));
    if (!text) throw new Error('No check has failed.');
    if (!sayTo(tool.id, text)) throw new Error(`${tool.name} is no longer running.`);
    return true;
  });
  handle('ws:exclude', ({ id, files }) => workspaces.excludeFiles(String(id), files));
  handle('ws:open-editor', async ({ id, editor }) => {
    const ws = workspaces.byId(id);
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('This folder is not on this computer.');
    const found = detectEditors(await resolvePath()).find((e) => e.id === editor);
    if (!found) throw new Error('That editor was not found on this computer.');
    const child = spawn(found.path, [ws.dir], {
      detached: true,
      stdio: 'ignore',
      env: await childEnv(),
      shell: process.platform === 'win32',
    });
    child.on('error', () => {});
    child.unref();
  });
  handle('ws:reveal', (id) => {
    const ws = workspaces.byId(id);
    if (ws && fs.existsSync(ws.dir)) shell.openPath(ws.dir);
  });

  // ── terminals ─────────────────────────────────────────────────────────────────────────────────────────────────
  /** The file that connects Claude Code to Orkosi for this stage: this computer's key, readable by its owner only. */
  function mcpConfigFile() {
    const file = path.join(app.getPath('userData'), `mcp-${env().id}.json`);
    const config = { mcpServers: { orkosi: { type: 'http', url: mcpUrl(env()), headers: { Authorization: `Bearer ${key()}` } } } };
    fs.writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
    fs.chmodSync(file, 0o600);
    return file;
  }

  /**
   * What a terminal needs to reach this app: where its listener is, the word for it, and the command a coding tool
   * runs to start others (orchestrate.js), on the PATH and by its full name.
   */
  const taskTools = require('./task-tools').createTaskTools({ api, workspaces, agents: () => [...terminals.list(), ...ctx.direct.list()] });
  const commandEnv = async (ws) => {
    const hooks = ctx.hooks();
    if (!hooks) return {};
    return {
      ...taskTools.env(ws),
      ORKOSI_HOOK_PORT: String(hooks.port),
      ORKOSI_HOOK_TOKEN: hooks.token,
      ...(hooks.command
        ? { ORKOSI_DESKTOP_CLI: hooks.command.file, PATH: [hooks.command.dir, await resolvePath()].join(path.delimiter) }
        : {}),
    };
  };
  /**
   * Starts a terminal of a workspace: a shell, or a coding tool. `said` is a message of the app's own to start the
   * tool on (a schedule's), never something the window sends.
   */
  /**
   * A terminal of a folder on another computer: `ssh` started here as the person would start it, asked for their
   * shell in that folder or for a coding tool there. Nothing of this computer goes along: no key of Orkosi, no
   * report of the tool's state (it is read from its screen).
   */
  // a folder's second terminal is "Terminal 2"
  const shellTitle = (ws) =>
    nextTerminalTitle(
      terminals
        .list(ws.id)
        .filter((t) => t.kind === 'shell')
        .map((t) => t.title),
    );
  const startRemote = async (ws, { kind, agent, resume, cols, rows }, said) => {
    const { host, dir } = ws.remote;
    const common = { workspaceId: ws.id, cwd: ws.dir, env: await childEnv(), cols, rows, remote: true };
    if (kind !== 'agent') return terminals.start({ ...common, ...(await remote.shell(host, dir)), title: shellTitle(ws), kind: 'shell' });
    const tool = agentById(agent);
    if (!tool) throw new Error('Choose a coding tool first.');
    if (!(ws.remote.tools || []).includes(tool.id)) throw new Error(`${tool.name} was not found on ${host}.`);
    const launch = launchOf(tool.id, { file: tool.bin, first: Boolean(said), ...(said ? { message: said } : {}), resume: Boolean(resume) });
    const made = terminals.start({
      ...common,
      ...(await remote.tool(host, dir, tool.bin, launch.args)),
      revision: ws.revision,
      uiWork: launch.uiWork,
      title: tool.name,
      kind: 'agent',
      agent: tool.id,
    });
    if (launch.typed) terminals.sayAtRest(made.id, launch.typed, { restMs: 2500, mostMs: 40000 });
    return made;
  };
  // the models each tool offers, asked of the tool, and the tool, model and level chosen per folder (tool-models-ipc.js)
  const toolModels = registerToolModelsIpc({
    handle,
    store,
    installed: async () => detectAgents({ searchPath: await resolvePath() }),
    env: async () => childEnv(await commandEnv()),
  });
  /**
   * The model and level a new conversation of a tool starts with: what the message box asked for, else the folder's
   * last choice for that tool. Cursor Agent takes one id of its own list, which names the level and the fast mode.
   */
  const startWith = (workspaceId, toolId, { model, effort, fast } = {}) => {
    const kept = toolModels.choiceOf(workspaceId);
    const pick =
      typeof model === 'string' || typeof effort === 'string' || typeof fast === 'boolean'
        ? { model: model || null, effort: effort || null, fast: fast === true }
        : kept && kept.agent === toolId
          ? kept
          : { model: null, effort: null, fast: false };
    if (toolId === 'cursor' && pick.model) {
      const listed = (toolModels.listOf('cursor')?.models || []).find((m) => m.value === pick.model);
      return { ...pick, model: listed ? cursorModelId(listed, pick.effort, pick.fast) : pick.model };
    }
    return pick;
  };
  // `fork`: the conversation `session` goes on as a new one of the tool's own (chats-ipc.js); `fromWorkspaceId`:
  // the folder whose list showed it, when the new one is started in another. `model`, `effort`, `fast`: what the
  // message box chose for this conversation (else the folder's last choice for the tool)
  const startTerminal = async (
    { workspaceId, kind, agent, first, resume, session, fork, fromWorkspaceId, cols, rows, model, effort, fast },
    said = null,
    restart = null,
  ) => {
    await ctx.ptyReady; // the terminals' own process, when there is one, is where this terminal starts
    const ws = workspaces.byId(workspaceId);
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('The folder of this task is not on this computer.');
    if (restart) restart.verify();
    else workspaces.answers.discard(workspaceId);
    if (ws.remote) return startRemote(ws, { kind, agent, resume, cols, rows }, said);
    if (kind !== 'agent') {
      return terminals.start({
        workspaceId,
        cwd: ws.dir,
        title: shellTitle(ws),
        kind: 'shell',
        env: await childEnv(await commandEnv()),
        cols,
        rows,
      });
    }
    const tool = agentById(agent);
    if (!tool) throw new Error('Choose a coding tool first.');
    const found = (await detectAgents({ searchPath: await resolvePath() })).find((a) => a.id === tool.id);
    if (!found?.installed) throw new Error(`${tool.name} is not installed on this computer.`);
    // an earlier conversation to continue: only one this folder's list showed
    const chosen = restart?.session || (session ? pastFile(fromWorkspaceId || workspaceId, tool.id, session) && String(session) : null);
    if (session && !chosen) throw new Error('That conversation is no longer on this computer.');
    const connected = Boolean(key());
    // the tool reports its own state to this app (agent-hooks.js); without the listener the screen is read instead
    const hooks = ctx.hooks();
    // the account of the tool that is chosen now (accounts.js); a conversation had in another one is not known to it
    const account = accounts.current(tool.id);
    const sameAccount = (ws.sessionAccounts?.[tool.id] || '') === (account?.id || '');
    // Keep an in-place restart on its original options, even if the folder now defaults to a different model.
    const wanted =
      restart?.context ||
      (resume || chosen ? { model: null, effort: null, fast: false } : startWith(workspaceId, tool.id, { model, effort, fast }));
    if (restart && process.platform === 'win32' && /\.(cmd|bat)$/i.test(found.path))
      throw new Error('Use the native coding tool executable to restart this conversation safely.');
    const launch = launchOf(tool.id, {
      restarting: Boolean(restart),
      uiWork: restart?.uiWork ?? ws.uiWork,
      file: found.path,
      model: wanted.model,
      effort: wanted.effort,
      fast: wanted.fast === true,
      // a task starts on its brief; a branch that was started from an issue starts on that issue
      first: first !== false && (ws.kind !== 'folder' || Boolean(ws.firstMessage)),
      ...(ws.kind === 'folder' && ws.firstMessage ? { message: first !== false ? ws.firstMessage : null } : {}),
      ...(said ? { first: true, message: said } : {}),
      resume: Boolean(resume || chosen),
      fork: Boolean(fork && chosen),
      sessionId: chosen || (sameAccount ? ws.sessions?.[tool.id] : null) || null,
      chosen,
      settings: hooks && tool.id === 'claude' ? hooks.claudeSettings : null,
      hookScript: hooks && process.platform !== 'win32' ? hooks.script : null,
      mcpConfig: connected && tool.id === 'claude' ? mcpConfigFile() : null,
      mcpUrl: connected ? mcpUrl(env()) : null,
      key: connected ? key() : null,
    });
    let toolEnv = await childEnv({
      ...launch.env,
      ...(await commandEnv(ws)),
      ...(hooks ? { ORKOSI_HOOK_SCRIPT: hooks.script } : {}),
    });
    if (
      tool.id === 'cursor' &&
      store.get('cursorPlanRequired') === true &&
      (await require('./plan-auth').check('cursor', found.path, toolEnv, ws.dir)) !== 'account'
    )
      throw new Error('Cursor subscription could not be verified. Open Plan use → Cursor Agent to check sign-in. No message was sent.');
    if (tool.id === 'claude' && (account || store.get('claudePlanRequired') === true)) {
      toolEnv = require('./plan-auth').profileEnv(toolEnv, account);
      await require('./plan-auth').requireClaudePlan(found.path, toolEnv, ws.dir);
      if (accounts.current(tool.id)?.id !== account?.id) throw new Error('The Claude account changed. Start again.');
    }
    if (restart) {
      if (ws.branch && (await git.run(['branch', '--show-current'], { cwd: ws.dir })).trim() !== ws.branch)
        throw new Error('Switch back to the original branch to continue this chat.');
      restart.verify();
      if ((accounts.current(tool.id)?.id || null) !== (account?.id || null)) throw new Error('The coding tool account changed.');
    }
    const made = terminals.start({
      workspaceId,
      context: tool.canChat ? launchContext(ws, wanted) : null,
      selectedSession: session && !fork && !fromWorkspaceId ? { id: chosen, file: pastFile(workspaceId, tool.id, chosen) } : null,
      restart,
      revision: ws.revision,
      uiWork: launch.uiWork,
      cwd: ws.dir,
      title: account ? `${tool.name} · ${account.name}` : tool.name,
      kind: 'agent',
      agent: tool.id,
      account: account?.id || null,
      file: launch.file,
      args: launch.args,
      env: toolEnv,
      cols,
      rows,
    });
    if (launch.typed) terminals.sayAtRest(made.id, launch.typed);
    return made;
  };
  handle('term:start', async (input) => {
    const made = await startTerminal(input || {}, typeof input?.message === 'string' && input.message.trim() ? input.message : null);
    workspaces.used(String(input?.workspaceId || ''));
    return made;
  });

  // ── a conversation with Claude Code without a terminal (direct-chat.js) ───────────────────────────────────────
  const { direct } = ctx; // made beside the terminals (index.js), where the icon's count and the notices are
  /** The conversations kept for the next time the app opens: which folder, which conversation of the tool. */
  // kept conversations that are not open right now and must not be lost by the next save: the ones still being
  // brought back after a start, and the ones of a task of another stage (shown again when that stage is)
  let toRestore = new Set();
  const here = (workspaceId) => workspaces.list().some((w) => w.id === workspaceId);
  const keptDirect = () =>
    (Array.isArray(store.get('directChats')) ? store.get('directChats') : []).filter((c) => c && typeof c.id === 'string');
  const keepDirect = () => {
    const open = direct.list().map((c) => ({
      id: c.id,
      workspaceId: c.workspaceId,
      revision: c.revision,
      ...(c.uiWork ? { uiWork: c.uiWork } : {}),
      agent: c.agent,
      account: c.account || null,
      title: c.title,
      topic: c.topic,
      mode: c.mode,
      model: c.wanted || null,
      effort: c.effort || null,
      session: c.session,
      fork: c.fork,
    }));
    const ids = new Set(open.map((c) => c.id));
    const waiting = keptDirect().filter(
      (c) => !ids.has(c.id) && (toRestore.has(c.id) || (workspaces.byId(c.workspaceId) && !here(c.workspaceId))),
    );
    store.set({ directChats: [...open, ...waiting] });
  };
  ctx.keepDirect = keepDirect; // a conversation the tool lost gets a new id when its program ends (index.js saves it)
  /** What a conversation file of the tool holds, as chat items (its latest part when it is very long). */
  const itemsOfFile = async (file) => {
    try {
      const handle = await fs.promises.open(file, 'r');
      try {
        const { size } = await handle.stat();
        const most = 6 * 1024 * 1024;
        const from = Math.max(0, size - most);
        const { buffer, bytesRead } = await handle.read(Buffer.alloc(size - from), 0, size - from, from);
        const text = buffer.toString('utf8', 0, bytesRead);
        return parseChunk(from ? text.slice(text.indexOf('\n') + 1) : text).items.filter((i) => i.kind !== 'usage' && i.kind !== 'title');
      } finally {
        await handle.close();
      }
    } catch {
      return [];
    }
  };
  // the conversations of the last time the app was open (or of the stage now in use): listed again, each started by
  // its next message. It takes a moment (the tools are looked for, the files read): a save meanwhile keeps the ones
  // not reached yet (`toRestore`), and a run that a newer one overtook (the stage changed) stops.
  let restoreRun = 0;
  /** The models a tool said it offers the last time it ran here (never a list of this app's own). */
  const knownModels = (toolId) => modelsOf(store.get('toolModels')?.[toolId]);
  ctx.keepModels = ({ agent, models }) => {
    if (!agent || !Array.isArray(models) || !models.length) return;
    store.set({ toolModels: { ...(store.get('toolModels') || {}), [String(agent)]: modelsOf(models) } });
  };
  const restoreDirect = async () => {
    const run = (restoreRun += 1);
    const kept = keptDirect()
      .filter((c) => here(c.workspaceId))
      .slice(0, 60);
    toRestore = new Set(kept.map((c) => c.id));
    const env = await childEnv();
    for (const c of kept) {
      if (run !== restoreRun) return;
      toRestore.delete(c.id);
      const ws = workspaces.byId(c.workspaceId);
      const tool = agentById(c.agent);
      if (!ws || ws.remote || !tool?.direct || typeof c.session !== 'string' || !fs.existsSync(ws.dir) || direct.has(c.id)) continue;
      toRestore.add(c.id); // still to come while the lines below wait
      const found = (await detectAgents({ searchPath: await resolvePath() })).find((a) => a.id === tool.id);
      const profile = c.account ? accounts.byId(c.account) : null;
      if (tool.id === 'claude' && c.account && profile?.tool !== 'claude') {
        toRestore.delete(c.id);
        continue;
      }
      const restoreEnv = (base) => {
        if (tool.id !== 'claude') return base;
        if (profile) return require('./plan-auth').profileEnv(base, profile);
        delete base.ORKOSI_ACCOUNT_CLAUDE;
        if (process.env.CLAUDE_CONFIG_DIR) base.CLAUDE_CONFIG_DIR = process.env.CLAUDE_CONFIG_DIR;
        else delete base.CLAUDE_CONFIG_DIR;
        return base;
      };
      const file = found?.installed
        ? listSessions({ cwd: ws.dir, env: restoreEnv({ ...env }), agents: [tool.id], limit: 200 }).find((f) => f.id === c.session)?.file ||
          null
        : null;
      const items = file ? await itemsOfFile(file) : [];
      const childEnvNow = await childEnv(await commandEnv(ws));
      if (run !== restoreRun) return;
      toRestore.delete(c.id);
      if (!found?.installed || direct.has(c.id)) continue;
      direct.restore({
        revision: c.revision,
        uiWork: c.uiWork || ws.uiWork,
        id: String(c.id),
        workspaceId: ws.id,
        cwd: ws.dir,
        file: found.path,
        account: c.account || null,
        env: restoreEnv(childEnvNow),
        answers: workspaces.answers,
        agent: tool.id,
        title: typeof c.title === 'string' ? c.title : tool.name,
        topic: typeof c.topic === 'string' ? c.topic : null,
        mode: modeOf(c.mode),
        model: typeof c.model === 'string' && c.model ? c.model : null,
        effort: typeof c.effort === 'string' ? c.effort : null,
        models: knownModels(tool.id),
        mcpConfig: key() ? mcpConfigFile() : null,
        sessionId: c.session,
        fork: c.fork === true,
        items,
      });
      main.send('terminal:started', { workspaceId: ws.id });
    }
  };
  const restored = restoreDirect().catch(() => {});
  ctx.directRestored = () => restored;
  /** The model the person last chose for a tool, when the tool still offered it the last time it said its models. */
  const keptModel = (toolId) => {
    const value = store.get('chatModels')?.[toolId];
    return typeof value === 'string' && knownModels(toolId).some((m) => m.value === value) ? value : null;
  };
  /** The level of effort the person last chose for a tool, while the model it would start with still takes it. */
  const keptEffort = (toolId, model) => {
    const value = store.get('chatEfforts')?.[toolId];
    const models = knownModels(toolId);
    const now = models.find((m) => m.value === (model || 'default')) || (model ? null : models[0]);
    return typeof value === 'string' && now?.efforts?.includes(value) ? value : null;
  };
  // `fork`, `fromWorkspaceId`, `topic`: a conversation continued as a new one, named after the first (chats-ipc.js)
  const startDirect = async ({ workspaceId, agent, session, first, mode, model, effort, fork, fromWorkspaceId, topic }, said = null) => {
    const ws = workspaces.byId(workspaceId);
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('The folder of this task is not on this computer.');
    if (ws.remote) throw new Error('A folder on another computer has its tools in a terminal there.');
    const tool = agentById(agent);
    if (!tool?.direct) throw new Error('This coding tool works in its terminal here.');
    const found = (await detectAgents({ searchPath: await resolvePath() })).find((a) => a.id === tool.id);
    if (!found?.installed) throw new Error(`${tool.name} is not installed on this computer.`);
    // an earlier conversation to continue: only one this folder's list showed
    const chosen = session ? pastFile(fromWorkspaceId || workspaceId, tool.id, session) : null;
    if (session && !chosen) throw new Error('That conversation is no longer on this computer.');
    const connected = Boolean(key());
    const account = accounts.current(tool.id);
    // the message box's choice for this conversation, else the folder's last choice for this tool, else the last
    // choice for the tool anywhere (while the tool still offered it)
    const asked = startWith(workspaceId, tool.id, { model, effort });
    const startModel = asked.model || keptModel(tool.id);
    const startEffort = asked.model ? asked.effort : keptEffort(tool.id, startModel);
    let chatEnv = await childEnv(await commandEnv(ws));
    if (tool.id === 'claude' && (account || store.get('claudePlanRequired') === true)) {
      chatEnv = require('./plan-auth').profileEnv(chatEnv, account);
      await require('./plan-auth').requireClaudePlan(found.path, chatEnv, ws.dir);
      if (accounts.current(tool.id)?.id !== account?.id) throw new Error('The coding account changed. Check again.');
    }
    const made = direct.start({
      account: account?.id || null,
      workspaceId,
      revision: ws.revision,
      uiWork: ws.uiWork,
      cwd: ws.dir,
      file: found.path,
      answers: workspaces.answers,
      env: chatEnv,
      agent: tool.id,
      title: account ? `${tool.name} · ${account.name}` : tool.name,
      // how much the tool may do without asking is chosen per conversation, by the person, in that conversation:
      // a new one (a task that starts on its brief too) always begins by asking. Full access is never what a
      // conversation starts with: the person turns it on in the conversation itself, after being told what it means
      mode: modeOf(mode) === 'full' ? 'ask' : modeOf(mode),
      // the model is the person's choice too: the one they last chose for this tool, while the tool still offers it
      model: startModel,
      effort: startEffort,
      models: knownModels(tool.id),
      mcpConfig: connected ? mcpConfigFile() : null,
      sessionId: chosen ? String(session) : null,
      resume: Boolean(chosen),
      fork: Boolean(fork && chosen),
      topic: typeof topic === 'string' && topic ? topic : null,
      items: chosen ? await itemsOfFile(chosen) : [],
    });
    // a task starts on its brief; a branch that was started from an issue starts on that issue
    const opening = said || (first !== false && !chosen ? (ws.kind !== 'folder' ? FIRST_MESSAGE : ws.firstMessage || null) : null);
    if (opening) direct.say(made.id, opening);
    workspaces.used(workspaceId);
    keepDirect();
    return direct.get(made.id);
  };
  // `message`: the first message, written in the box before the tool was started
  handle('chat:start', (input) =>
    startDirect(input || {}, typeof input?.message === 'string' && input.message.trim() ? input.message : null),
  );
  // pinned and named chats, and a conversation continued as a new one (chats-ipc.js)
  registerChatsIpc({
    handle,
    store,
    workspaces,
    main,
    startDirect,
    startTerminal,
    pastFile: async (id, agent, session) => {
      const ws = workspaces.byId(id);
      if (!ws || ws.remote) return null;
      const file =
        listSessions({ cwd: ws.dir, env: await childEnv(), known: [] }).find((item) => item.agent === agent && item.id === session)?.file ||
        pastFile(id, agent, session);
      if (file) past.set(id + ':' + agent + ':' + session, file);
      return file;
    },
    ctx,
  });
  handle('chat:mode', async ({ id, mode }) => {
    const now = await direct.setMode(String(id), mode);
    keepDirect();
    return now;
  });
  // the model of a conversation, chosen among those the person's own tool offers; kept as their choice for the
  // next conversation with that tool. A conversation over a terminal: only Codex takes a change in a running one,
  // by its own `/model` line typed into its terminal when it is at rest (tool-models.js codexModelLine)
  handle('chat:model', async ({ id, model, effort, fast }) => {
    if (!direct.has(String(id))) {
      const t = terminals.list().find((s) => s.id === String(id) && s.kind === 'agent');
      if (!t?.running) throw new Error('This session has ended.');
      if (t.agent !== 'codex') throw new Error('This tool takes a model only when it starts.');
      if (t.activity === 'working') throw new Error('Wait until Codex has finished, or stop it, then choose.');
      const line = codexModelLine({ model, effort, fast: fast === true });
      if (!line) throw new Error('Codex did not take that.');
      terminals.say(String(id), line);
      return { typed: line };
    }
    const now = await direct.setModel(String(id), model);
    store.set({ chatModels: { ...(store.get('chatModels') || {}), [now.agent]: now.wanted } });
    keepDirect();
    return now;
  });
  // how hard the tool thinks, among the levels the tool itself names: kept the same way
  handle('chat:effort', async ({ id, effort }) => {
    const now = await direct.setEffort(String(id), effort);
    store.set({ chatEfforts: { ...(store.get('chatEfforts') || {}), [now.agent]: now.effort } });
    keepDirect();
    return now;
  });
  // more than one account of a coding tool (accounts.js): listed, added, chosen, taken out of the list
  handle('accounts:list', () => accounts.list());
  let usageEpoch = 0;
  const changedAccounts = (list) => {
    usageEpoch++;
    main.send('usage:changed', {});
    return list;
  };
  handle('accounts:add', (input) => changedAccounts(accounts.add(String(input?.tool), String(input?.name || ''))));
  handle('accounts:choose', (input) => changedAccounts(accounts.choose(String(input?.tool), input?.id ? String(input.id) : null)));
  handle('accounts:remove', (id) => changedAccounts(accounts.remove(String(id))));

  // ── schedules: a message a tool is started on, in a folder, at set times (schedules.js) ───────────────────────
  // what a run does (schedule-run.js): the tool started in the folder, or in a new branch folder; a trigger's run too
  const scheduleRun = createScheduleRun({
    addWorktree: (a) => workspaces.addWorktree(a),
    startTool: (at, message) => startTerminal({ ...at, kind: 'agent' }, message),
    installed: async (id) => (await detectAgents({ searchPath: await resolvePath() })).some((a) => a.id === id && a.installed),
    nameOf: (id) => agentById(id)?.name || 'The coding tool',
    onFolder: () => main.send('workspace:task', {}), // the list of folders is read again
  });
  const folderExists = (id) => Boolean(workspaces.byId(id) && fs.existsSync(workspaces.byId(id).dir));
  const folderCanBranch = (id) => Boolean(workspaces.byId(id)?.repoDir && !workspaces.byId(id).remote);
  const terminalIsOpen = (id) => terminals.list().some((t) => t.id === id);
  const schedules = createSchedules({
    store,
    exists: folderExists,
    canBranch: folderCanBranch,
    isOpen: terminalIsOpen,
    run: scheduleRun,
    onRun: (s, last) => {
      const ws = workspaces.byId(s.workspaceId);
      main.send('terminal:started', { workspaceId: s.workspaceId, id: last.terminal || null, schedule: s.id });
      const tool = agentById(s.agent)?.name || 'The coding tool';
      const title = last.state === 'started' ? `${tool} started on a schedule` : `A schedule could not start ${tool}`;
      ctx.notices.tell({
        title,
        body: `${ws?.title || 'Orkosi'}: ${last.why || s.message.split('\n')[0].slice(0, 120)}`,
        workspaceId: s.workspaceId,
        onClick: () => {
          main.focus();
          ctx.setTab('build');
          main.send('workspace:show', { workspaceId: last.folder || s.workspaceId, terminalId: last.terminal || null });
        },
      });
    },
  });
  ctx.schedules = schedules; // (what a run's tool comes to is heard where the terminals speak: index.js)
  // ── triggers: a message a tool is started on when something happens (triggers.js), read at a modest pace from
  // what the app already reads (trigger-sources.js); nothing listens on the network ───────────────────────────────
  const triggers = createTriggers({
    store,
    exists: folderExists,
    canBranch: folderCanBranch,
    isOpen: terminalIsOpen,
    sources: createTriggerSources({
      workspaces,
      openPullsOf,
      pullOf,
      connected: () => Boolean(key()),
      listTasks: (query) => api.listTasks(query),
      place: (id, rel) => files.place(id, rel, { root: true }),
      filesOf: triggerFilesOf,
    }),
    run: (t, message) => scheduleRun({ ...t, message }),
    onLooked: (t) => main.send('trigger:changed', { workspaceId: t.workspaceId }),
    onFire: (t, last) => {
      const ws = workspaces.byId(t.workspaceId);
      main.send('terminal:started', { workspaceId: t.workspaceId, id: last.terminal || null, trigger: t.id });
      main.send('trigger:changed', { workspaceId: t.workspaceId });
      const tool = agentById(t.agent)?.name || 'The coding tool';
      const title = last.state === 'started' ? `${tool} started on an event` : `An event could not start ${tool}`;
      ctx.notices.tell({
        title,
        body: `${ws?.title || 'Orkosi'}: ${last.why || last.about || t.message.split('\n')[0].slice(0, 120)}`,
        workspaceId: t.workspaceId,
        onClick: () => {
          main.focus();
          ctx.setTab('build');
          main.send('workspace:show', { workspaceId: last.folder || t.workspaceId, terminalId: last.terminal || null });
        },
      });
    },
  });
  ctx.triggers = triggers;
  // ── one tool starts others, each in a branch and folder of its own (orchestrate.js) ───────────────────────────
  const orchestrator = createOrchestrator({
    workspaces,
    terminals,
    transcripts,
    allowed: () => store.get('orchestrate') !== false,
    usual: () => store.get('defaultAgent') || null,
    installed: async () => (await detectAgents({ searchPath: await resolvePath() })).filter((a) => a.installed),
    startTool: async (workspaceId, agent, message) => {
      await ctx.ptyReady;
      const made = await startTerminal({ workspaceId, kind: 'agent', agent }, message);
      main.send('terminal:started', { workspaceId, id: made.id });
      return made;
    },
    onChange: () => main.send('workspace:task', {}), // the list of folders is read again
  });
  ctx.orchestrate = (terminalId, args) =>
    args[0] === 'integration' ? taskTools.ask(terminalId, args.slice(1)) : orchestrator.ask(terminalId, args);
  handle('sched:list', (workspaceId) => schedules.list(String(workspaceId)));
  handle('sched:add', (input) => schedules.add(String(input?.workspaceId), input));
  handle('sched:preview', (when) => schedules.preview(when));
  handle('sched:turn', (input) => schedules.turn(String(input?.id), Boolean(input?.on)));
  handle('sched:remove', (id) => schedules.remove(String(id)));
  handle('sched:run', async (id) => {
    await ctx.ptyReady;
    return schedules.runNow(String(id));
  });
  handle('trig:list', (workspaceId) => triggers.list(String(workspaceId)));
  handle('trig:add', async (input) => {
    await ctx.ptyReady; // its first look follows at once, and may start the tool
    return triggers.add(String(input?.workspaceId), input);
  });
  handle('trig:preview', (input) => triggers.preview(String(input?.workspaceId), input?.event));
  handle('trig:turn', (input) => triggers.turn(String(input?.id), Boolean(input?.on)));
  handle('trig:remove', (id) => triggers.remove(String(id)));
  handle('trig:look', async (id) => {
    await ctx.ptyReady;
    return triggers.lookNow(String(id));
  });
  // ── the folders this app made whose work is finished, removed together (cleanup.js) ─────────────────────────
  const cleanup = createCleanup({
    workspaces,
    git,
    exists: (dir) => fs.existsSync(dir),
    running: (id) => terminals.list(id).some((t) => t.running) || direct.list(id).some((t) => t.running),
    pullState: async (id) => {
      const pr = await pullOf(id);
      return pr.found ? pr.state : null;
    },
    hasScript: (id) => Boolean(workspaces.archiveOf(id)),
    forget: (id) => {
      terminals.closeWorkspace(id);
      browserPane.closeAll(id);
      schedules.forget(id);
      triggers.forget(id);
    },
  });
  handle('cleanup:look', () => cleanup.look());
  handle('cleanup:remove', async (input) => ({ ...(await cleanup.remove(input?.ids)), workspaces: workspaces.list() }));
  const clock = setInterval(() => schedules.tick().catch(() => {}), 30000);
  clock.unref?.();
  ctx.ptyReady.then(() => schedules.tick()).catch(() => {}); // what came due while the app was closed
  // the triggers' own clock: each source at its own pace (triggers.js EVERY_MS), looked at while the app is open
  const eventClock = setInterval(() => triggers.tick().catch(() => {}), 15000);
  eventClock.unref?.();
  ctx.ptyReady.then(() => triggers.tick()).catch(() => {}); // what is there now is learnt first; nothing fires for it
  // the project's own setup script: shown to the person first (ws:setup), run in a terminal when they say so
  handle('ws:setup', (id) => workspaces.setupOf(id)?.script || null);
  handle('term:setup', async ({ workspaceId, cols, rows }) => {
    await ctx.ptyReady;
    const ws = workspaces.byId(workspaceId);
    const setup = ws && fs.existsSync(ws.dir) ? workspaces.setupOf(workspaceId) : null;
    if (!setup) throw new Error('This project has no setup script.');
    const file = writeSetupRunner({ script: setup.script, dir: path.join(app.getPath('userData'), 'setup') });
    return terminals.start({
      workspaceId,
      cwd: ws.dir,
      title: 'Setup',
      kind: 'shell',
      ...setupInvocation(file, await childEnv(setup.env)),
      cols,
      rows,
    });
  });
  // ── the commands a person runs again and again in a project, and the project's own scripts (commands.js) ─────
  const commands = createCommands({ store });
  const projectOfWorkspace = (ws) => ws.repoDir || ws.dir;
  const folderOf = (workspaceId) => {
    const ws = workspaces.byId(String(workspaceId));
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('This folder is no longer on this computer.');
    return ws;
  };
  handle('cmd:list', (workspaceId) => {
    const ws = folderOf(workspaceId);
    // the scripts of a folder on another computer are not read: its package.json is there, not here
    return { saved: commands.list(projectOfWorkspace(ws)), scripts: ws.remote ? [] : scriptsOf(ws.dir) };
  });
  handle('cmd:add', (input) => commands.add(projectOfWorkspace(folderOf(input?.workspaceId)), input));
  handle('cmd:remove', (input) => commands.remove(projectOfWorkspace(folderOf(input?.workspaceId)), String(input?.id)));
  // the window names a kept command or a script of the project; the line itself is looked up here
  handle('term:run', async ({ workspaceId, id, script, cols, rows }) => {
    await ctx.ptyReady;
    const ws = folderOf(workspaceId);
    const command = id
      ? commands.byId(projectOfWorkspace(ws), String(id))
      : ws.remote
        ? null
        : scriptsOf(ws.dir).find((c) => c.name === String(script));
    if (!command) throw new Error('That command is no longer there.');
    if (ws.remote) {
      // a command kept for a folder on another computer runs there, read by the person's own shell in that folder
      // (never typed: a terminal that stopped to ask for a password would take the command for the answer)
      return terminals.start({
        workspaceId: ws.id,
        cwd: ws.dir,
        env: await childEnv(),
        cols,
        rows,
        remote: true,
        ...(await remote.command(ws.remote.host, ws.remote.dir, command.line)),
        title: command.name.slice(0, 24),
        kind: 'shell',
      });
    }
    const made = terminals.start({
      workspaceId: ws.id,
      cwd: ws.dir,
      title: command.name.slice(0, 24),
      kind: 'shell',
      env: await childEnv(await commandEnv()),
      cols,
      rows,
    });
    // typed into the shell once it shows its prompt, as the person would
    terminals.sayAtRest(made.id, command.line, { restMs: 400, mostMs: 6000 });
    return made;
  });
  // ── how much the coding tools were used on this computer, from their own files (usage.js) ────────────────────
  const usage = createUsage({ env: () => childEnv() });
  handle('usage:read', async (input) => {
    const epoch = usageEpoch;
    const result = await usage.read({ days: Number(input?.days) || 30 });
    if (epoch !== usageEpoch) throw new Error('The coding account changed.');
    return { ...result, claude: direct.report(accounts.current('claude')?.dir) };
  });
  // how much of each tool's plan is used, as the tools report it (limits.js): the status bar and its panel
  // The installed tool owns browser authorization. Only fixed commands can run here.
  let signingIn = false;
  async function planAccount(id, login, input, logout = false) {
    if (signingIn) throw new Error('A sign-in is already open.');
    if (login) signingIn = true;
    try {
      const account = accounts.current(id)?.id;
      if (account && login && id !== 'claude')
        throw new Error('Choose the default account first or sign in from the selected account’s terminal.');
      let profile = id === 'claude' ? accounts.current('claude') : null;
      if (id === 'claude' && login && (input?.expected || null) !== (account || null))
        throw new Error('The Claude account changed. Check again.');
      if (logout && !profile) throw new Error('Sign out of the system default in Claude Code.');
      let toolEnv = await childEnv();
      const found = (await detectAgents({ searchPath: await resolvePath(), env: toolEnv })).find((a) => a.id === id);
      if (!found?.installed || !found.path) throw new Error('Install ' + agentById(id).name + ' first.');
      // Stage the folder without routing work there until the CLI confirms a subscription.
      if (login && !logout && id === 'claude' && input?.name) {
        const created = accounts
          .add('claude', String(input.name), false)
          .find((t) => t.tool === 'claude')
          .accounts.at(-1);
        profile = accounts.byId(created.id);
      }
      toolEnv = require('./plan-auth').profileEnv(toolEnv, profile);
      const ensureCurrent = () => {
        if ((profile && accounts.byId(profile.id)?.dir !== profile.dir) || accounts.current(id)?.id !== account)
          throw new Error('The coding account changed. Check again.');
      };
      ensureCurrent();
      const status = async () => {
        const result = await require('./plan-auth').check(id, found.path, toolEnv, os.homedir());
        ensureCurrent();
        return result;
      };
      if (!login) return await status();
      const args = logout ? ['auth', 'logout'] : id === 'claude' ? ['auth', 'login', '--claudeai'] : ['login'];
      await new Promise((resolve, reject) => {
        const shim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(found.path);
        const child = spawn(shim ? '"' + found.path + '"' : found.path, args, {
          env: toolEnv,
          cwd: os.homedir(),
          stdio: 'ignore',
          windowsHide: true,
          shell: shim,
          timeout: 180000,
        });
        const stop = () => child.kill();
        app.once('before-quit', stop);
        const finish = (code) => {
          app.removeListener('before-quit', stop);
          if (code === 0) resolve();
          else
            reject(
              new Error(logout ? 'Sign-out did not finish. Check sign-in again.' : 'Sign-in did not finish. Retry in the coding tool.'),
            );
        };
        child.once('error', () => finish(null));
        child.once('close', finish);
      });
      if (id === 'claude') ctx.limits.resetClaudeLogin(profile?.dir);
      const result = await status();
      if (profile && !logout && result === 'account' && profile.id !== account) changedAccounts(accounts.choose('claude', profile.id));
      return result;
    } finally {
      if (login) signingIn = false;
    }
  }
  handle('limits:claude-login', (input) => planAccount('claude', true, input));
  handle('limits:claude-logout', (input) => planAccount('claude', true, input, true));
  handle('limits:cursor-login', () => planAccount('cursor', true));
  handle('limits:codex-login', () => planAccount('codex', true));
  handle('limits:account-status', (id) => {
    if (!['claude', 'codex', 'cursor'].includes(id)) throw new Error('Unsupported coding tool.');
    return planAccount(id, false);
  });
  handle('limits:read', (input) => ctx.limits.read({ fresh: input?.fresh === true }));
  // terminals that went on while the app was closed are in the list from the first time it is asked for
  handle('term:list', async (workspaceId) => {
    await ctx.ptyReady;
    return [...terminals.list(workspaceId), ...direct.list(workspaceId)];
  });
  handle('term:replay', (id) => terminals.replay(id));
  handle('term:close', (id) => {
    attachments.forget(id);
    if (direct.has(id)) {
      direct.close(id);
      keepDirect();
      return true;
    }
    transcripts.forget(id);
    remoteChats.forget(id);
    return terminals.close(id);
  });
  // the chat of a terminal: the tool's own conversation file read as messages; what is written there is typed
  // into the terminal, and the tool is stopped or answered with the keys of its own screen
  /**
   * The conversation file of a terminal: the one its tool named (Claude Code), else the one found where the tool
   * keeps its files (Codex, Gemini CLI, Cursor Agent, opencode: sessions.js), else (another computer) the mirror
   * of the file there (remote-chat.js).
   */
  const restarting = new Map();
  const chatFile = (id) => {
    const t = terminals.startOf(id);
    if (!t) return null;
    if (remoteChats.has(id)) return remoteChats.open(id) && remoteChats.fileOf(id);
    const format = formatOf(t.agent);
    let file = terminals.transcriptOf(id);
    if (!file && format !== 'claude') {
      const ws = workspaces.byId(t.workspaceId);
      // (looked for where that terminal's tool keeps its files: its account's folder, when it started with one)
      const home = (t.account && accounts.byId(t.account)?.dir) || undefined;
      if (t.account && !home) return null;
      if (ws && (format === 'cursor' || format === 'opencode')) {
        file = storeOf(t, ws.dir, home)?.file || null;
      } else file = ws ? findSession(format, { cwd: ws.dir, since: t.startedAt, home }) : null;
      if (file) terminals.setTranscript(id, file);
    }
    if (file) transcripts.follow(id, file, format); // also a terminal that outlived the app: its file is named again
    return file;
  };
  handle('chat:open', (id) => {
    if (direct.has(id)) return direct.open(id);
    if (remoteChats.has(id)) remoteChats.open(id);
    else chatFile(id);
    return transcripts.open(id);
  });
  // asked again while a chat has nothing to show yet: a tool that does not name its file writes it a moment later
  handle('chat:find', (id) => direct.has(id) || Boolean(remoteChats.has(id) ? remoteChats.fileOf(id) : chatFile(id)));
  on('chat:close', (id) => {
    if (direct.has(id)) return;
    const pending = restarting.get(id);
    if (pending) pending.closed = true;
    transcripts.close(id);
    remoteChats.close(id);
  });
  // the earlier conversations of a folder, read from the tools' own files (sessions.js): the list, one of them
  // read again, and (term:start with `session`) one continued by the tool itself
  const past = new Map(); // `${workspace}:${tool}:${conversation}` → its file, as the last list of the folder showed it
  const pastFile = (workspaceId, agent, id) => past.get(`${workspaceId}:${agent}:${id}`) || null;
  // `want`: a conversation the search found, shown in the list even when the folder has many newer ones
  handle('ws:sessions', async (id, want = null) => {
    const ws = workspaces.byId(id);
    if (!ws || !fs.existsSync(ws.dir)) return [];
    const open = terminals.list(id).filter((t) => t.kind === 'agent' && t.running);
    const list = listSessions({ cwd: ws.dir, env: await childEnv(), known: open.map((t) => terminals.transcriptOf(t.id)) });
    const wanted = want && !list.some((s) => s.agent === want.agent && s.id === want.id) ? pastFile(id, want.agent, want.id) : null;
    const about = wanted ? aboutSession(wanted, want.agent) : null;
    if (about) list.push({ agent: String(want.agent), id: String(want.id), file: wanted, at: fs.statSync(wanted).mtimeMs, ...about });
    for (const key of [...past.keys()]) if (key.startsWith(`${id}:`)) past.delete(key);
    return list.map((s) => {
      past.set(`${id}:${s.agent}:${s.id}`, s.file);
      // a conversation a terminal has open now is shown there, never continued a second time beside itself
      const live =
        open.find((t) => t.agent === s.agent && (terminals.transcriptOf(t.id) === s.file || t.sessionId === s.id)) ||
        direct.list(id).find((c) => c.agent === s.agent && c.session === s.id);
      return { agent: s.agent, id: s.id, at: s.at, first: s.first, title: s.title, terminal: live?.id || null };
    });
  });
  // what was said in the earlier conversations of every folder of the app, by its words (session-search.js)
  handle('sessions:search', async (query, ids) => {
    const folders = workspaces
      .list()
      .filter((w) => ids.includes(w.id) && fs.existsSync(w.dir))
      .map((w) => ({ id: w.id, dir: w.dir }));
    const found = await searchSessions({ folders, query: String(query || '').slice(0, 200), env: await childEnv() });
    for (const h of found.hits) past.set(`${h.workspaceId}:${h.agent}:${h.id}`, h.file);
    // the file itself stays here: the window names a conversation by its folder, its tool and its id
    const hits = found.hits.map((h) => ({ ...h, file: undefined }));
    return { hits, partial: found.partial, looked: found.looked };
  });
  handle('past:open', ({ workspaceId, agent, id }) => {
    const file = pastFile(workspaceId, agent, id);
    if (!file) throw new Error('That conversation is no longer on this computer.');
    const key = `past:${workspaceId}:${agent}:${id}`;
    transcripts.follow(key, file, formatOf(String(agent)));
    return { key, ...transcripts.open(key) };
  });
  on('past:close', (key) => {
    if (!String(key).startsWith('past:')) return;
    transcripts.close(key);
    transcripts.forget(key);
  });
  ctx.beforeMessage = require('./git-review-ipc').registerGitReview({ handle, git, workspaces, files, store, direct, terminals });

  handle('chat:continuation', (request) => continuation(ctx, request).session);
  handle('chat:restart', async (request) => {
    const { id, workspaceId, text, session } = request;
    if (restarting.has(id)) throw new Error('The tool is already restarting.');
    if (!require('./chat-input').messageText(text).trim()) return false;
    const attempt = { closed: false };
    const verify = () => {
      if (attempt.closed) throw new Error('This chat was closed before the tool started.');
      const current = continuation(ctx, request);
      if (current.session !== session) throw new Error('The conversation changed. Reopen this chat before sending.');
      return current;
    };
    const plan = verify();
    restarting.set(id, attempt);
    try {
      await ctx.beforeMessage(id);
      const made = await startTerminal({ workspaceId, kind: 'agent', agent: plan.agent, first: false }, text, { ...plan, verify });
      if (!session) transcripts.separate(id);
      // This acknowledges the launch generation only. The chat tracks its
      // pending message until the transcript confirms it or that process exits.
      workspaces.used(workspaceId);
      return { startedAt: made.startedAt };
    } finally {
      restarting.delete(id);
    }
  });
  handle('chat:send', async ({ id, text, revision }) => {
    const { messageText, verifyRevision } = require('./chat-input');
    const verify = () => verifyRevision(direct.get(id) || terminals.list().find((t) => t.id === id), workspaces, revision);
    messageText(text);
    verify();
    await ctx.beforeMessage(id);
    verify();
    if (!direct.has(id)) {
      if (restarting.has(id) || !terminals.startOf(id)?.agent) return false;
      return terminals.say(id, text);
    }
    direct.say(id, text);
    const at = direct.get(id);
    if (at) workspaces.used(at.workspaceId);
    keepDirect();
    return true;
  });
  // what a paired phone or browser may do with the conversations of the shared folder (paired-computer.js,
  // paired-chats.js): the tools of the folder as the window lists them, one read as the chat screen opens it, and
  // an answer given the way chat:send gives it, with the note the conversation shows of where it came from
  ctx.pairedChats = {
    list: (workspaceId) => [...terminals.list(workspaceId), ...direct.list(workspaceId)],
    open: (id) => {
      if (direct.has(id)) return direct.open(id);
      if (!chatFile(id)) return null;
      const now = transcripts.open(id);
      transcripts.close(id); // (one look, not a window that keeps watching)
      return now;
    },
    say: async (id, text, note) => {
      await ctx.beforeMessage(id);
      if (direct.has(id)) {
        direct.say(id, text, note);
        keepDirect();
        return true;
      }
      if (!terminals.say(id, text)) return false;
      main.send('chat:items', {
        id,
        items: [{ kind: 'note', id: `from-${Date.now().toString(36)}`, at: new Date().toISOString(), text: note }],
      });
      return true;
    },
  };
  // a picture pasted into the chat: kept as a file of this app, its path written into the message (attachments.js)
  const attachments = createAttachments({ dir: path.join(app.getPath('userData'), 'attachments') });
  attachments.sweep();
  handle('chat:attach', ({ id, type, data }) => {
    if (!direct.has(id) && !terminals.startOf(id)) throw new Error('This session has ended.');
    return attachments.save(id, type, data);
  });
  handle('chat:stop', (id) => (direct.has(id) ? direct.interrupt(id) : terminals.interrupt(id)));
  // the queue of messages written while the tool works, what "/" offers, a conversation saved (chat-loop-ipc.js)
  registerChatLoopIpc({ ctx, handle, direct, terminals, workspaces, store, app, dialog, main });

  // ── pointing at a part of the page in the preview, for the tool that made it (point.js) ───────────────────────
  let pointed = null; // what was chosen last: { facts, picture }
  let pointing = null; // the choice that is being made, while it is
  const point = async () => {
    const got = await pointInPreview();
    if (!got.open) return main.send('preview:point', { none: true });
    if (!got.facts) return undefined; // Escape, or the page went away
    pointed = { facts: got.facts, picture: got.picture || null };
    main.focus();
    ctx.setTab('build');
    const { url, tag, selector, text } = got.facts;
    return main.send('preview:point', {
      workspaceId: got.from?.workspaceId || null,
      facts: { url, tag, selector, text },
      picture: got.picture ? `data:image/png;base64,${got.picture.toString('base64')}` : null,
    });
  };
  ctx.point = async () => {
    if (pointing) {
      if (await pointingInPreview()) return; // the page is asking already
      await pointing.catch(() => {}); // one that has just ended: this one starts after it
      if (pointing) return;
    }
    pointing = point();
    try {
      await pointing;
    } finally {
      pointing = null;
    }
  };
  handle('preview:point', () => {
    ctx.point().catch(() => {});
  });
  // ── the browser pane, and what a terminal offers to open (browser-ipc.js) ─────────────────────────────────────
  const browserPane = registerBrowserIpc({
    handle,
    on,
    main,
    app,
    env,
    workspaces,
    terminals,
    direct,
    files,
    attachments,
    openOutside,
    openPreviewWindow,
    setPane,
    setFileInFront,
    point: () => ctx.point(),
  });
  // the page editor of a product: its page in the pane, a text changed in place (visual-editor.js)
  registerVisualEditorIpc({ handle, pane: browserPane, main });
  handle('preview:tell', ({ terminal, note }) => {
    if (!pointed) throw new Error('Nothing of the page is chosen any more. Point at it again.');
    if (!terminals.startOf(terminal)) throw new Error('This session has ended.');
    const file = pointed.picture ? attachments.save(terminal, 'image/png', pointed.picture) : null;
    const told = terminals.say(terminal, pointMessageOf(pointed.facts, String(note || '').slice(0, 4000), file));
    if (!told) throw new Error('The coding tool could not be told. Is it still running?');
    pointed = null;
    return true;
  });
  handle('chat:answer', ({ id, allow, answers, words, requestId }) =>
    direct.has(id)
      ? direct.answer(id, Boolean(allow), {
          requestId: typeof requestId === 'string' ? requestId : undefined,
          answers: answers && typeof answers === 'object' ? answers : undefined,
          words: typeof words === 'string' ? words : undefined,
        })
      : terminals.answer(id, Boolean(allow)),
  );
  on('term:write', (id, data) => terminals.write(id, data));
  on('term:resize', (id, cols, rows) => terminals.resize(id, cols, rows));
  on('term:seen', (id) => (direct.has(id) ? direct.seen(id) : terminals.seen(id)));

  // ── dictation: the system's own recogniser on this computer (speech.js); no microphone is drawn where there is none
  const { createSpeech, helperPath } = require('./speech');
  const speech = createSpeech({
    helper: helperPath({ resourcesPath: app.isPackaged ? process.resourcesPath : null }),
    standIn: Boolean(process.env.ORKOSI_DESKTOP_SPEECH_HELPER),
    send: (channel, payload) => main.send(channel, payload),
  });
  ctx.speech = speech;
  handle('speech:available', ({ lang } = {}) => speech.available(typeof lang === 'string' ? lang : null));
  handle('speech:start', ({ id, lang } = {}) => speech.start({ id: String(id), lang: typeof lang === 'string' ? lang : null }));
  handle('speech:stop', ({ id } = {}) => speech.stop({ id: id ? String(id) : undefined }));
}

module.exports = { registerIpc };
