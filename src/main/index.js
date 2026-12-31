'use strict';

/**
 * index.js — the entry point: one instance, one window, and the wiring between the modules.
 *
 *   config.js            the Orkosi stages (production, dev, a custom address)
 *   store.js             settings and the workspace key (encrypted by the system keychain)
 *   window.js            the window: the app's own interface, and nothing of a website
 *   session.js           the person's Orkosi session: signed in on the app's own screen, kept in the keychain
 *   session-ipc.js       what the window may ask of that session: sign in, who it is, a route of Orkosi's API
 *   browser-sign-in.js   "Continue with Google / GitHub" through the person's browser and orkosi://auth/callback
 *   app-links.js         orkosi://task/…, product/…, conversation/…, page/…: a link that opens the app on a place
 *   device-auth.js       how this computer gets its workspace key (approved with the session, at sign-in)
 *   api.js               the public API: products, tasks, take / hand back / give back
 *   workspaces.js        a task built here: clone, task folder, brief, hand back
 *   task-watch.js        a task that was handed back, followed in Orkosi (shipped, or sent back by the review)
 *   needs.js             the tasks of the person's products that wait for the person, and the answer they give
 *   live.js              the live connection to Orkosi: a task that moves, a message, a notice, told the moment it happens
 *   agents.js            the coding tools on this computer and how each is started
 *   terminals.js         real terminals for those tools
 *   agent-hooks.js       what a coding tool says about itself (working, asks, finished), on this computer only
 *   term-signals.js      the same, read from a tool's own output (its window title, its program status report)
 *   transcript.js        a tool's conversation as messages, read from the file the tool itself writes
 *   sessions.js          the earlier conversations of a folder, from the tools' own records: listed, read, continued
 *   attachments.js       a picture pasted into a chat, kept as a file the tool is given the path of
 *   setup.js             what a project says a new folder needs (orca.yaml, .worktreeinclude)
 *   files.js             the files of a workspace for the app's editor: list, read with the base, save, take back, search
 *   pull-request.js      the pull request of a branch and what its checks say (the person's own gh)
 *   issues.js            the open issues of a GitHub repository, a place to start a branch from (the person's own gh)
 *   orchestrate.js       the command with which a coding tool at work starts others in folders of their own
 *   schedules.js         a message a coding tool is started on at set times
 *   triggers.js          a message a coding tool is started on when something happens (a pull request, a check, a task, a file)
 *   point.js             one element of a previewed page chosen for the tool, with its picture
 *   lines.js             a big file read a line at a time, within a budget
 *   session-search.js    words looked for in the tools' own records of earlier conversations
 *   usage.js             answers and tokens by day and model, counted from those records (never money)
 *   commands.js          commands a person keeps per project, and the project's own package.json scripts
 *   linear.js            the issues Linear has for the person, read with their own key
 *   jira.js              the issues Jira has for the person, read with their own token
 *   gitea.js             the issues a Gitea (Forgejo, Codeberg) has for the person, read with their own token
 *   remote.js            a folder on another computer: what the person's own ssh is asked to run there
 *   cleanup.js           the folders this app made whose work is finished, removed together
 *   gitlab.js            a repository of GitLab: issues, merge requests, their pipeline and review, through glab
 *   ports.js             the ports the programs of a folder listen on: opened in the preview, the program stopped
 *   awake.js             the computer kept awake while a coding tool works, when Settings says so
 *   tray.js              Orkosi in the menu bar or the notification area: the tools that ask for the person
 *   accounts.js          more than one account of a coding tool: a folder of the tool's settings for each
 *   kit.js               the skills and the servers the coding tools have in a folder, read from their files
 *   notices.js           the system's notices (sound, muted folders) and the folders with something not seen yet
 *   keys.js              the keyboard shortcuts of the Build menu, which the person can change
 *   diagnostics.js       the log kept on this computer (errors, a window that stopped), and its export as one zip
 *   speech.js            dictation: the system's own recogniser on this computer, through a small helper program
 *   ipc.js               what the window may ask of all the above
 */

const fs = require('node:fs');
// This must precede normal startup, including protocol registration and the
// single-instance handoff. No IPC surface or provider environment is created.
const { isolatedLaunch, isolatedPreflight, refusal } = require('./local-isolation');
if (isolatedLaunch(process.env)) {
  // No host adapter is available. Even an unexpected positive result must
  // never fall through to ordinary Desktop initialization.
  const decision = isolatedPreflight();
  require('node:fs').writeSync(2, refusal + (decision.allowed === false ? ' Subscription usage is unverified.' : '') + '\n');
  require('electron').app.exit(78);
  return;
}

const path = require('node:path');
const { app, Menu, Notification, Tray, nativeImage, safeStorage, shell, dialog, nativeTheme, powerSaveBlocker } = require('electron');
const { APP_SCHEME, environment, apiBase } = require('./config');
const { createStore } = require('./store');
const { createApi } = require('./api');
const { deviceKeyName, stageOf } = require('./device-scope');
const { createSession } = require('./session');
const { createGit } = require('./git');
const { createWorkspaces } = require('./workspaces');
const { createFiles } = require('./files');
const { createTaskWatch } = require('./task-watch');
const { createNeeds } = require('./needs');
const { createLive } = require('./live');
const { spawn } = require('node:child_process');
const { createAwake } = require('./awake');
const { createMachine } = require('./machine');
const { createUpdates, installedAs, FEED } = require('./updates');
const { abilityOf, createSelfUpdate, feedConfig, installerFor, CACHE_DIR } = require('./self-update');
const { createDirectChats } = require('./direct-chat');
const { createTray, trayPictureOf } = require('./tray');
const { createKeys } = require('./keys');
const { createNotices, createUnread } = require('./notices');
const { createDiagnostics } = require('./diagnostics');
const { createTerminals } = require('./terminals');
const { connectPtyHost } = require('./pty-client');

const { createHookServer, installHookFiles, hasOwnStatusLine, statusOf } = require('./agent-hooks');
const { createLimits } = require('./limits');
const { installCommand } = require('./orchestrate');
const { createTranscripts, transcriptFile, summaryOf } = require('./transcript');
const { createMainWindow } = require('./window');
const { protocolOwner, ensureBrowserReturn } = require('./protocol-owner');
const { createBrowserSignIn, readCallback } = require('./browser-sign-in');
const { readAppLink, linkIn: appLinkIn } = require('./app-links');
const { childEnv, alwaysIn } = require('./shell-env');
const { createAccounts } = require('./accounts');
const { registerIpc } = require('./ipc');
const { buildMenu } = require('./menu');

/**
 * The terminals' own process is run as plain Node, which cannot read inside the app's archive: an installed app
 * carries it, with the packages it needs, in a folder of its own (electron-builder.yml, extraResources).
 */
const hostEntry = () =>
  app.isPackaged ? path.join(process.resourcesPath, 'pty-host', 'pty-host.js') : path.join(__dirname, '..', 'daemon', 'pty-host.js');

const isMac = process.platform === 'darwin';
const devUrl = process.env.ORKOSI_DESKTOP_DEV_URL || null;

// a separate data folder for a test run, so it never touches the person's own settings and sign-in
if (process.env.ORKOSI_DESKTOP_USER_DATA) app.setPath('userData', path.resolve(process.env.ORKOSI_DESKTOP_USER_DATA));
// a run from the source tree is its own app ("Orkosi Dev"): its own data folder and its own keychain entry, so
// working on the app never asks for, or changes, what the installed app keeps
app.setName(app.isPackaged ? 'Orkosi' : 'Orkosi Dev');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}

function start() {
  /** @type {ReturnType<typeof createMainWindow> | null} */
  let main = null;
  /** @type {string | null} an address (a sign-in's answer, or a link to a place in the app) that arrived before the window existed */
  let earlyLink = null;
  let pendingCallback = null;
  let signInReady = false;

  const linkIn = (argv) => appLinkIn(argv, APP_SCHEME);

  /**
   * A link to a place in the app (app-links.js), kept until the window takes it (`links:take`): the window may not
   * be drawn yet when a link opens the app, and a link that arrives while nobody is signed in waits in the window
   * for the sign-in. The window checks what the link names against what the person can see; nothing is run.
   */
  const links = {
    /** @type {ReturnType<typeof readAppLink>} */
    waiting: null,
    give(target) {
      links.waiting = target;
      main?.send('app:link', target);
    },
    take() {
      const target = links.waiting;
      links.waiting = null;
      return target;
    },
  };

  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleLink(url);
  });
  app.on('second-instance', (_event, argv) => {
    main?.focus();
    const url = linkIn(argv);
    if (url) handleLink(url);
  });

  let ctx = null;

  /**
   * An `orkosi://` address reached the app. The browser came back from "Continue with Google / GitHub": the session
   * is opened and the window told. Or it is a link to a place in the app: the window is given it and decides.
   */
  async function handleLink(url) {
    if (!ctx || !main) {
      earlyLink = url;
      return;
    }
    const callback = readCallback(url, APP_SCHEME);
    if (!callback) {
      const target = readAppLink(url, { scheme: APP_SCHEME, origins: [ctx.env().origin, 'https://orkosi.com'] });
      if (!target) return;
      main.focus();
      links.give(target);
      return;
    }
    main.focus();
    if (!signInReady) {
      if (ctx.provider.waiting()) pendingCallback = callback;
      return;
    }
    await completeSignIn(callback);
  }

  async function completeSignIn(callback) {
    const stage = ctx.env().origin;
    try {
      const result = await ctx.provider.finish(callback);
      if (result.stale || stage !== ctx.env().origin) return;
      if (!result.ok) return main.send('session:provider-failed', { message: result.message });
      if (result.value?.step) return main.send('session:provider-step', result.value);
      const who = await ctx.sessionIpc.arrived(result.value);
      if (stage !== ctx.env().origin) return;
      if (!who.signedIn) throw new Error('The sign-in could not be completed.');
      ctx.setTab('orkosi');
      main.send('session:changed', who);
    } catch (err) {
      main.send('session:provider-failed', { message: err.message });
    }
  }

  app.whenReady().then(() => {
    const store = createStore({
      dir: app.getPath('userData'),
      cipher: {
        // a test run keeps its stand-in key in its throwaway folder and never opens the person's keychain
        available: () => !process.env.ORKOSI_DESKTOP_USER_DATA && safeStorage.isEncryptionAvailable(),
        encrypt: (text) => safeStorage.encryptString(text),
        decrypt: (buf) => safeStorage.decryptString(buf),
      },
    });
    // light or dark: the system's choice unless the person chose one in Settings
    nativeTheme.themeSource = ['light', 'dark'].includes(store.get('appearance')) ? store.get('appearance') : 'system';
    // a test run picks its stage (and, for a local stand-in, its address) from the environment
    if (process.env.ORKOSI_DESKTOP_ORIGIN) store.set({ environment: 'custom', customOrigin: process.env.ORKOSI_DESKTOP_ORIGIN });
    else if (process.env.ORKOSI_DESKTOP_ENV) store.set({ environment: process.env.ORKOSI_DESKTOP_ENV });
    if (process.env.ORKOSI_DESKTOP_WORKSPACES) store.set({ workspaceRoot: path.resolve(process.env.ORKOSI_DESKTOP_WORKSPACES) });

    const env = () => environment(store.get('environment'), store.get('customOrigin'));
    // the log kept on this computer (diagnostics.js): the errors of this process from here on, the window's process
    // gone (then opened again), the export in Settings. Nothing in it leaves the computer unless the person sends it.
    const diagnostics = createDiagnostics({
      dir: app.getPath('userData'),
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      packaged: app.isPackaged,
      versions: process.versions,
      home: app.getPath('home'),
      store,
      about: () => ({ stage: env().id, locale: app.getLocale(), systemVersion: process.getSystemVersion?.() || null }),
    });
    const keyName = () => deviceKeyName(env(), session);
    const key = () => {
      const name = keyName();
      return name ? store.secret(name) : null;
    };
    const api = createApi({ base: () => apiBase(env()), key, userAgent: `orkosi-desktop/${app.getVersion()}` });
    // the person's own Orkosi session (session.js), one per stage, kept where the keys are kept
    const sessionName = () => `session:${stageOf(env())}`;
    const session = createSession({
      // (a test run that only looks at the screens of a real stage: the session may read and nothing else)
      readOnly: Boolean(process.env.ORKOSI_DESKTOP_USER_DATA && process.env.ORKOSI_DESKTOP_READ_ONLY),
      origin: () => env().origin,
      read: () => {
        try {
          return JSON.parse(store.secret(sessionName()) || 'null');
        } catch {
          return null;
        }
      },
      write: (tokens) => store.setSecret(sessionName(), tokens ? JSON.stringify(tokens) : null),
      // a session Orkosi ended (signed out everywhere, a password changed): the window shows the sign-in again
      onWorkspaceChange: (ready) => {
        if (!ready) void ctx?.stopSharing?.();
        void ctx?.needs?.look();
        ctx?.live?.look();
        if (ready && ctx?.sessionIpc) main?.send('session:changed', { ...ctx.sessionIpc.who(), workspaceChanged: true });
      },
      onChange: (signedIn) => {
        ctx?.live?.look();
        if (!signedIn) {
          void ctx?.stopSharing?.();
          void ctx?.needs?.look();
          main?.send('session:changed', { signedIn: false, user: null, withoutAccount: store.get('withoutAccount') === true });
        }
      },
      userAgent: `orkosi-desktop/${app.getVersion()}`,
    });
    // more than one account of a coding tool (accounts.js): the chosen one goes to every child process of the app
    const accounts = createAccounts({
      get: () => ({ accounts: store.get('accounts'), current: store.get('accountOf') }),
      set: (next) => store.set({ accounts: next.accounts, accountOf: next.current }),
      root: path.join(app.getPath('userData'), 'accounts'),
    });
    alwaysIn(() => accounts.env());
    const git = createGit({ env: () => childEnv() });
    const workspaces = createWorkspaces({ api, git, store, envId: () => env().id, scope: keyName });
    const files = createFiles({ workspaces, git });
    const badge = () => app.setBadgeCount(terminals.waiting() + direct.waiting());
    // a system notice is shown unless the person turned them off in Settings, or muted the folder it is about (the mark
    // on the app's icon stays)
    const notices = createNotices({
      store,
      supported: () => Notification.isSupported(),
      make: (options) => new Notification(options),
      folder: (id) => workspaces.byId(id),
    });
    // the folders whose tool finished or asked while the person was elsewhere, until they are opened
    const unread = createUnread({
      store,
      exists: (id) => Boolean(workspaces.byId(id)),
      onChange: (now) => main?.send('workspace:unread', now),
    });
    // the computer kept awake while a task is being built here (on unless Settings says no), and while any coding
    // tool works when Settings asks for that (awake.js)
    const inTask = (s) =>
      s.running && s.activity === 'working' && s.kind === 'agent' && !s.remote && workspaces.byId(s.workspaceId)?.kind === 'task';
    const awake = createAwake({
      blocker: powerSaveBlocker,
      wanted: () => store.get('keepAwake') === true,
      working: () => terminals.working() + direct.working(),
      tasksWanted: () => store.get('keepAwakeTasks') !== false,
      tasksWorking: () => [...terminals.list(), ...direct.list()].filter(inTask).length,
    });
    // Orkosi in the menu bar or the notification area (tray.js): made once the window is there
    let tray = null;
    // the terminals' own process: found or started while the window opens, never waited for longer than a moment
    let host = null;
    const verifyChat = (session) => require('./chat-input').verifyRevision(session, workspaces, session.revision);
    const terminals = createTerminals({
      verifyChat,
      host: () => host,
      emit: (channel, payload) => {
        main?.send(channel, payload);
        if (channel === 'terminal:activity') badge();
        if (channel === 'terminal:activity') unread.heard(payload);
        if (channel === 'terminal:activity' || channel === 'terminal:exit') ctx?.schedules?.heard(payload);
        if (channel === 'terminal:activity' || channel === 'terminal:exit') ctx?.triggers?.heard(payload);
        if (channel === 'terminal:activity') ctx?.fixRounds?.heard(payload); // a task's tool is done: its checks run (own-checks.js)
        if (channel === 'terminal:activity') ctx?.chatQueue?.heard(payload); // the next queued message goes (chat-queue.js)
        if (channel === 'terminal:activity' || channel === 'terminal:exit') awake.look();
        if (channel === 'terminal:activity' || channel === 'terminal:exit') tray?.look();
      },
      // a coding tool went quiet after working: say so when the person is somewhere else
      onWaiting: (session) => tellWaiting(session),
    });
    function tellWaiting(session) {
      if (main?.win.isFocused() && store.get('tab') === 'build') return;
      const ws = workspaces.byId(session.workspaceId);
      const words = session.why === 'done' ? 'has finished' : session.why === 'asks' ? 'asks for you' : 'is waiting for you';
      notices.tell({
        title: `${session.title} ${words}`,
        body: ws?.title || 'Orkosi',
        workspaceId: session.workspaceId,
        onClick: () => {
          main?.focus();
          setTab('build');
          main?.send('workspace:show', { workspaceId: session.workspaceId, terminalId: session.id });
        },
      });
    }
    // a conversation with Claude Code without a terminal (direct-chat.js): counted and said like a terminal's tool
    const direct = createDirectChats({
      verifyChat,
      spawn,
      emit: (channel, payload) => {
        if (channel === 'chat:limits') {
          // Keep the tool's raw report and its account path in the main process.
          if (limits.heard(payload.info, undefined, payload.account)) main?.send(channel, { id: payload.id });
          return;
        }
        main?.send(channel, payload);
        if (channel === 'terminal:activity') {
          badge();
          unread.heard(payload);
          ctx?.fixRounds?.heard(payload);
          ctx?.chatQueue?.heard(payload);
          if (payload.activity === 'waiting') tellWaiting({ ...payload, title: direct.get(payload.id)?.title || 'Claude Code' });
        }
        if (channel === 'terminal:activity' || channel === 'terminal:exit') {
          awake.look();
          tray?.look();
        }
        // what the person's tool says it offers is kept, so the choice is there before the tool runs again
        if (channel === 'terminal:models') ctx?.keepModels?.(payload);
        // a conversation the tool no longer had got a new id as its program ended: the kept list follows
        if (channel === 'terminal:exit' && direct.has(payload.id)) ctx?.keepDirect?.();
        // a conversation started as a fork got its own id from the tool: kept under it, and recorded as a fork
        if (channel === 'chat:session') (ctx?.keepDirect?.(), ctx?.chatMarks?.heard(payload));
      },
    });

    // a coding tool's conversation, read from its own file while a window shows it as a chat
    const transcripts = createTranscripts({
      emit: (channel, payload) => main?.send(channel, payload),
      // a conversation that got a name (the tool's, or one made from the first message) names its terminal's row
      onTitle: (id, title) => terminals.suggestTopic?.(id, title),
    });

    // tasks handed back are followed in Orkosi; one that was shipped or sent back is said, wherever the person is
    const taskWatch = createTaskWatch({
      workspaces,
      api,
      connected: () => Boolean(key()),
      onChange: ({ workspace, news }) => {
        main?.send('workspace:task', { workspaceId: workspace.id, status: workspace.orkosiStatus });
        if (!news) return;
        notices.tell({
          title: `Task ${workspace.taskId} ${news}`,
          body: workspace.title || 'Orkosi',
          workspaceId: workspace.id,
          onClick: () => {
            main?.focus();
            setTab('build');
            main?.send('workspace:show', { workspaceId: workspace.id });
          },
        });
      },
    });

    // the tasks of the person's products that wait for the person: listed in the Build place, a new one is said
    const needs = createNeeds({
      api,
      connected: () => Boolean(key()),
      onChange: ({ needs: now, fresh }) => {
        main?.send('needs:changed', { needs: now });
        for (const need of fresh.slice(0, 3)) {
          const title =
            need.kind === 'approval'
              ? 'A task waits for your yes'
              : need.kind === 'question'
                ? 'A task asks you something'
                : 'A task waits';
          notices.tell({
            title,
            body: `${need.title}${need.question ? `\n${need.question.slice(0, 180)}` : ''}`,
            // (a task that is also a folder of this computer is muted with it)
            workspaceId: workspaces.list().find((w) => w.taskId === Number(need.id))?.id || null,
            onClick: () => {
              main?.focus();
              setTab('build');
              main?.send('needs:show', { taskId: need.id });
            },
          });
        }
      },
    });

    // the live connection to Orkosi (live.js): the sockets the website and the phone hold, for the signed-in person
    // and the workspace they act for. A change is told to the window, which reads the screen again; a task that
    // moved is also looked at by the two watchers above at once, not at their next minute
    const live = createLive({
      origin: () => env().origin,
      token: () => session.token(),
      scope: () => {
        const me = session.signedIn() ? session.user() : null;
        const tenant = me?.active_tenant_id ?? me?.tenant_id;
        return me?.id && tenant ? { id: String(me.id), tenant: String(tenant) } : null;
      },
      refresh: () => session.refresh(),
      onEvent: (event) => {
        main?.send('live:event', event);
        if (event.kind === 'task') {
          needs.look().catch(() => {});
          taskWatch.look().catch(() => {});
        }
      },
      onState: (now) => main?.send('live:state', now),
    });

    const ptyReady =
      process.env.ORKOSI_DESKTOP_PTY_HOST === 'off'
        ? Promise.resolve()
        : connectPtyHost({ dir: app.getPath('userData'), entry: hostEntry(), version: app.getVersion() })
            .then((found) => {
              host = found;
              // terminals that went on while the app was closed are listed again; one whose folder is gone is ended
              if (found) terminals.adopt(found.sessions, (meta) => Boolean(workspaces.byId(meta.workspaceId)));
            })
            .catch(() => {});

    // what a coding tool says about itself reaches its terminal; the listener is on this computer only. Its port
    // and word stay the same from run to run, so a terminal that outlived the app is still heard.
    let hooks = null;
    // how much of each coding tool's plan is used, as the tools themselves report it (limits.js)
    const { resolvePath: toolPath, which: whichTool, childEnv: toolEnv } = require('./shell-env');
    const limits = createLimits({
      env: () => toolEnv(),
      store,
      searchPath: () => toolPath(),
      which: whichTool,
      signIn: require('./plan-auth').status,
    });
    createHookServer({
      port: store.get('hookPort'),
      token: store.secret('hookToken') || undefined,
      onStatusLine: (terminalId, payload) => {
        const account = terminals.startOf(terminalId)?.account;
        const home = account && accounts.byId(account)?.dir;
        if (!account || home) limits.heardStatusLine(payload, undefined, home);
      },
      // the command a coding tool runs in its terminal to start others (orchestrate.js); wired with the window
      onAsk: (terminalId, args) =>
        ctx?.orchestrate ? ctx.orchestrate(terminalId, args) : { ok: false, text: 'Orkosi for desktop is still starting. Ask again.' },
      onEvent: (terminalId, payload) => {
        const named = terminals.report(terminalId, statusOf(payload));
        if (named?.sessionId && named.agent) workspaces.rememberSession(named.workspaceId, named.agent, named.sessionId, named.account);
        if (named?.sessionId && named.agent) ctx?.chatMarks?.heard(named); // (a terminal started as a fork: chats-ipc.js)
        // the file the tool writes this conversation to: the chat of that terminal is read from it
        const file = transcriptFile(payload?.transcript_path, payload?.session_id);
        if (file && terminals.setTranscript(terminalId, file)) transcripts.follow(terminalId, file, 'claude');
        if (payload?.hook_event_name === 'PermissionRequest') {
          terminals.setAsk(terminalId, { tool: payload.tool_name, summary: summaryOf(payload.tool_name, payload.tool_input) });
        } else if (payload?.hook_event_name === 'PreToolUse' && payload.tool_name === 'AskUserQuestion') {
          // a question with choices: said in the chat, answered in the terminal where the choices are
          const question = payload.tool_input?.questions?.[0]?.question;
          terminals.setAsk(terminalId, { question: true, tool: 'a question', summary: typeof question === 'string' ? question : '' });
        }
      },
    })
      .then(async (server) => {
        store.set({ hookPort: server.port });
        store.setSecret('hookToken', server.token);
        // (a status line of the person's own is left in place: the app adds none then)
        const env = await toolEnv().catch(() => process.env);
        const ownStatusLine = hasOwnStatusLine(require('./sessions').claudeHome(env));
        hooks = { ...server, ...installHookFiles(path.join(app.getPath('userData'), 'hooks'), { ownStatusLine }) };
        hooks.command = installCommand(path.join(app.getPath('userData'), 'hooks', 'bin'), { env });
      })
      .catch(() => {});

    const setTab = (tab) => {
      store.set({ tab });
      main?.send('app:tab', tab);
    };

    protocolOwner(app, env());
    const fixture = process.env.ORKOSI_DESKTOP_USER_DATA && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(env().origin).hostname);
    const pendingName = 'browser-sign-in';
    const provider = createBrowserSignIn({
      // Only a throwaway loopback fixture may use an unencrypted verifier.
      read: () => {
        if (!fixture && !store.encrypts()) return null;
        try {
          return JSON.parse(store.secret(pendingName) || 'null');
        } catch {
          return null;
        }
      },
      save: (value) => {
        if (fixture || store.encrypts()) store.setSecret(pendingName, value ? JSON.stringify(value) : null);
      },
      ...(fixture && Number(process.env.ORKOSI_DESKTOP_TEST_AUTH_MS) > 0
        ? { lifetime: Number(process.env.ORKOSI_DESKTOP_TEST_AUTH_MS) }
        : {}),
      expired: (message) => main?.send('session:provider-failed', { message }),
      origin: () => env().origin,
      openExternal: (url) => {
        ensureBrowserReturn(app, env());
        return shell.openExternal(url);
      },
      exchange: (code, verifier, active) => session.signInProvider(code, verifier, active),
    });

    main = createMainWindow({ store, devUrl });

    ctx = {
      app,
      store,
      env,
      key,
      keyName,
      api,
      git,
      workspaces,
      files,
      needs,
      live,
      notices,
      unread,
      awake,
      accounts,
      terminals,
      direct,
      transcripts,
      ptyReady,
      host: () => host,
      session,
      provider,
      readyForSignIn() {
        signInReady = true;
        const callback = pendingCallback;
        pendingCallback = null;
        const name = provider.provider();
        if (callback && name) void completeSignIn(callback);
        return name;
      },
      setTab,
      links,
      window: main,
      dialog,
      shell,
      hooks: () => hooks,
      diagnostics,
      limits,
    };
    diagnostics.attach({
      proc: process,
      app,
      contents: main.win.webContents,
      reload: () => !main.win.isDestroyed() && main.win.webContents.reload(),
    });
    tray = createTray({
      make: () => {
        // (its picture is beside this file, in two sizes; without it there would be an item nobody can see)
        const picture = nativeImage.createFromPath(path.join(__dirname, trayPictureOf()));
        if (picture.isEmpty()) throw new Error('The picture of the menu bar item is missing.');
        if (process.platform === 'darwin') picture.setTemplateImage(true);
        return new Tray(picture);
      },
      menu: (template) => Menu.buildFromTemplate(template),
      wanted: () => store.get('menuBar') !== false,
      sessions: () => [...terminals.list(), ...direct.list()],
      titleOf: (id) => workspaces.byId(id)?.title || null,
      on: {
        show: (asking) => {
          main?.focus();
          setTab('build');
          main?.send('workspace:show', { workspaceId: asking.workspaceId, terminalId: asking.id });
        },
        open: () => main?.focus(),
        settings: () => {
          main?.focus();
          setTab('settings');
        },
        quit: () => app.quit(),
      },
    });
    ctx.tray = tray;
    tray.look();
    // how busy this computer is, for the monitor of the status bar (machine.js)
    ctx.machine = createMachine();
    // whether a newer version of the app is out (updates.js): asked of the app's own release page once a day, by
    // the installed app only (a test run names a stand-in page)
    const feed = process.env.ORKOSI_DESKTOP_UPDATE_FEED || (app.isPackaged ? FEED : null);
    if (feed) {
      ctx.updates = createUpdates({
        get: async (url) => {
          const res = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'orkosi-desktop' } });
          if (!res.ok) throw new Error(`The release page answered ${res.status}.`);
          return res.json();
        },
        version: process.env.ORKOSI_DESKTOP_UPDATE_FEED ? process.env.ORKOSI_DESKTOP_UPDATE_FROM || app.getVersion() : app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        // how this copy was installed on Linux (the .deb, an AppImage, or the archive): the new version is offered
        // the same way. A test run says it (ORKOSI_DESKTOP_UPDATE_AS) to see the words of another way.
        installed: process.env.ORKOSI_DESKTOP_UPDATE_AS || installedAs(process.platform, process.env, app.getPath('exe')),
        wanted: () => store.get('updates') !== false,
        emit: (now) => main?.send('update:ready', now),
        feed,
        // the last look and the notice put away, kept between runs (said in Settings: Updates.jsx)
        remember: { get: () => store.get('updatesKept'), set: (kept) => store.set({ updatesKept: kept }) },
      });
      ctx.updates.start();
      // whether this copy can put that newer version in place itself (self-update.js): read from the copy as it is
      // (its seal, how it was installed), then electron-updater with the feed of the app's own release page
      abilityOf({ platform: process.platform, exe: app.getPath('exe'), env: process.env })
        .then((ability) => {
          let updater = null;
          if (ability.able) {
            const configPath = path.join(app.getPath('userData'), 'update-feed.yml');
            fs.writeFileSync(
              configPath,
              feedConfig({ feed: ability.feed, cacheDir: process.env.ORKOSI_DESKTOP_UPDATE_SELF_CACHE || CACHE_DIR }),
            );
            updater = installerFor({ kind: ability.kind, configPath, packaged: app.isPackaged });
          }
          ctx.selfUpdate = createSelfUpdate({
            updater,
            able: ability.able,
            why: ability.why,
            emit: (self) => main?.send('update:progress', self),
          });
          // (a test run replaces the step that would replace the program; the rest of the path is the real one)
          if (process.env.ORKOSI_DESKTOP_USER_DATA) app.orkosiSelfUpdate = ctx.selfUpdate;
        })
        .catch(() => {
          // the copy stays one that offers the download, as before
        });
    }
    // (a test run reads what the item says through the app itself: a system's own menu cannot be read from outside)
    if (process.env.ORKOSI_DESKTOP_USER_DATA) app.orkosiTray = tray;
    registerIpc(ctx);
    // the person's own keyboard shortcuts (keys.js): the menu is drawn again when one changes
    ctx.keys = createKeys({ get: () => store.get('keys'), set: (keys) => store.set({ keys }) });
    ctx.rebuildMenu = () => Menu.setApplicationMenu(buildMenu(ctx));
    ctx.rebuildMenu();
    taskWatch.start();
    needs.start();
    live.start();

    const first = earlyLink || linkIn(process.argv);
    if (first) handleLink(first);

    /**
     * Quitting with terminals at work: they can go on in their own process, or end with the app. Asked once,
     * whichever way the app is being closed. A test run (its own data folder) answers from the environment.
     * @returns {'keep'|'stop'|'cancel'}
     */
    ctx.decideQuit = () => {
      if (ctx.decided) return ctx.decided;
      const running = terminals.running();
      const canKeep = terminals.kept() > 0;
      const preset = process.env.ORKOSI_DESKTOP_QUIT || (process.env.ORKOSI_DESKTOP_USER_DATA ? 'stop' : '');
      let answer = 'stop';
      if (running && preset) answer = preset === 'keep' && canKeep ? 'keep' : 'stop';
      else if (running) {
        const many = running === 1 ? 'A terminal is still running.' : `${running} terminals are still running.`;
        const choice = dialog.showMessageBoxSync(main.win, {
          type: 'question',
          buttons: canKeep ? ['Keep running', 'Stop and quit', 'Cancel'] : ['Quit', 'Cancel'],
          defaultId: 0,
          cancelId: canKeep ? 2 : 1,
          message: many,
          detail: canKeep
            ? 'They can go on while Orkosi is closed: a coding tool keeps working, and its terminal is back when you open Orkosi again. Stopping ends them now; the work already saved in the folders stays.'
            : 'Quitting stops them. The work already saved in the folders stays on this computer.',
        });
        if (choice === (canKeep ? 2 : 1)) return 'cancel';
        answer = canKeep && choice === 0 ? 'keep' : 'stop';
      }
      ctx.decided = answer;
      return answer;
    };
    // a shortcut that was being chosen when the interface went away (a reload, a crash) is no reason to leave the
    // Build menu without its keys: the interface that starts again is not choosing one
    const keysBack = () => {
      if (!ctx.keysPaused) return;
      ctx.keysPaused = false;
      ctx.rebuildMenu();
    };
    main.win.webContents.on('did-start-loading', keysBack);
    main.win.webContents.on('render-process-gone', keysBack);
    main.win.on('close', (event) => {
      if (ctx.decideQuit() === 'cancel') event.preventDefault();
    });
  });

  app.on('before-quit', (event) => {
    if (!ctx || ctx.left) return;
    const answer = ctx.decideQuit ? ctx.decideQuit() : 'stop';
    if (answer === 'cancel') return event.preventDefault();
    ctx.left = true;
    ctx.awake?.stop();
    ctx.live?.stop();
    ctx.tray?.stop();
    ctx.speech?.dispose(); // nothing keeps listening after a quit
    ctx.direct?.closeAll(); // a conversation without a terminal is a program of this app: it ends with it, and is continued next time
    const host = ctx.host?.();
    if (answer === 'keep') {
      ctx.terminals.leave();
      host?.close();
      return undefined;
    }
    ctx.terminals.closeAll();
    if (!host?.connected()) return undefined;
    // the terminals' own process is told to end, and the app waits (a moment) to know it heard
    event.preventDefault();
    host.shutdown().finally(() => app.quit());
    return undefined;
  });
  app.on('window-all-closed', () => {
    app.quit();
  });
  // a page may never attach a webview or open a window this app did not make
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });
  if (isMac) app.on('activate', () => main?.focus());
}
