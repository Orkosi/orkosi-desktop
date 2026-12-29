'use strict';

const { providerMessage } = require('./ui-guidance');

/**
 * terminals.js — the terminals of the Build tab. Each is a real pseudo-terminal (node-pty) running either a coding
 * tool or the person's shell in a workspace folder. The window only draws it (xterm.js): bytes go both ways over
 * IPC, and the last screenfuls are kept here so a window that reloads gets its terminals back.
 */

const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createSignalReader, topicOf, sitesIn } = require('./term-signals');

const KEEP_BYTES = 400 * 1024;
const isWindows = process.platform === 'win32';

/** node-pty is a native module: loaded on first use, so a broken build still opens the app and says why. */
function loadPty() {
  return require('@lydell/node-pty');
}

const defaultShell = () =>
  isWindows ? process.env.COMSPEC || 'powershell.exe' : process.env.SHELL || (os.platform() === 'darwin' ? '/bin/zsh' : '/bin/bash');

/**
 * `host` is the terminals' own process (pty-client.js) when the app reached one: terminals started there go on
 * while the app is closed. Without one they are the app's own and end with it.
 * @param {{ emit: (channel: string, payload: any) => void, pty?: () => any, host?: () => any,
 *   onWaiting?: (session: any) => void, quietMs?: number, sayDelayMs?: number }} deps
 */
function createTerminals({ verifyChat, emit, pty = loadPty, host = () => null, onWaiting = () => {}, quietMs = 6000, sayDelayMs = 500 }) {
  const hosted = () => (host()?.connected() ? host() : null);
  /** @type {Map<string, any>} */
  const sessions = new Map();

  const describe = (s) => ({
    id: s.id,
    workspaceId: s.workspaceId,
    revision: s.revision,
    title: s.title,
    ...(s.context ? { model: s.context.model, restartable: true } : {}),
    kind: s.kind,
    agent: s.agent,
    running: s.running,
    exitCode: s.exitCode,
    activity: s.activity,
    why: s.why,
    sessionId: s.sessionId,
    topic: s.topic || null, // what the conversation is about, as the tool's own title says
    startedAt: s.startedAt || 0,
    site: s.site || null, // the last address of this computer its program printed (a site it serves)
    remote: Boolean(s.remote), // it runs on another computer, through ssh
    forward: s.forward || null, // it brings a port of that computer here: { port, local }
    account: s.account || null, // the account of the coding tool it started with; null: the computer's own
    chat: Boolean(s.transcript), // its conversation can be read as messages (transcript.js)
    ask: s.ask || null, // what the tool asks leave for now: { tool, summary }
  });

  /**
   * @param {{ workspaceId: string, cwd: string, title: string, kind: 'agent'|'shell', agent?: string,
   *   file?: string, args?: string[], env: NodeJS.ProcessEnv, cols?: number, rows?: number, remote?: boolean }} a
   */
  function start({
    workspaceId,
    cwd,
    title,
    kind,
    agent,
    file,
    args = [],
    revision,
    uiWork = false,
    env,
    cols = 100,
    rows = 30,
    remote = false,
    forward = null,
    account = null,
    context = null,
    restart = null,
    selectedSession = null,
  }) {
    if (kind === 'agent') verifyChat?.({ workspaceId, revision });
    const brings = forward ? { port: Number(forward.port), local: Number(forward.local) } : null;
    let command = file || defaultShell();
    let argv = file ? args : isWindows ? [] : ['-l'];
    // a .cmd / .bat shim (npm-installed tools on Windows) only runs through the command interpreter
    if (isWindows && /\.(cmd|bat)$/i.test(command)) {
      argv = ['/d', '/s', '/c', command, ...argv];
      command = process.env.COMSPEC || 'cmd.exe';
    }
    // A restart is a main-process capability. Never let a renderer choose a process id.
    const previous = restart && sessions.get(restart.id);
    if (
      restart &&
      (!previous ||
        previous.running ||
        previous.startedAt !== restart.startedAt ||
        previous.kind !== 'agent' ||
        previous.workspaceId !== workspaceId ||
        previous.agent !== agent ||
        previous.account !== account ||
        !file ||
        kind !== 'agent')
    )
      throw new Error('This conversation changed. Review it before sending again.');
    const id = previous?.id || crypto.randomUUID();
    const startedAt = Math.max(Date.now(), (previous?.startedAt || 0) + 1);
    const transcript = restart?.file || selectedSession?.file || null;
    const sessionId = restart?.session || selectedSession?.id || null;
    previous?.home?.forget(id);
    const startedBy = path.basename(command);
    const home = hosted();
    const proc = (home ? home.pty : pty()).spawn(command, argv, {
      // what the terminals' own process remembers of a terminal, for the app that opens again
      meta: {
        revision,
        ...(uiWork ? { uiWork } : {}),
        workspaceId,
        title,
        kind,
        agent: agent || null,
        startedBy,
        startedAt,
        ...(context ? { context, transcript, sessionId, topic: previous?.topic || null } : {}),
        remote: Boolean(remote),
        ...(brings ? { forward: brings } : {}),
        ...(account ? { account: String(account) } : {}),
      },
      name: 'xterm-256color',
      cols: Math.max(20, cols),
      rows: Math.max(5, rows),
      cwd,
      // ORKOSI_TERMINAL_ID: how a coding tool's own report (agent-hooks.js) names the terminal it runs in
      env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'OrkosiDesktop', ORKOSI_TERMINAL_ID: id },
    });
    const session = {
      revision,
      uiWork,
      id,
      workspaceId,
      title,
      kind,
      agent: agent || null,
      remote: Boolean(remote), // on another computer: an address it prints is of that computer, not of this one
      forward: brings,
      account: account ? String(account) : null, // the account of the tool it started with (accounts.js)
      proc,
      running: true,
      exitCode: null,
      buffer: '',
      activity: 'idle', // idle | working | waiting (a coding tool that wrote, then went quiet: it waits for the person)
      lastOutput: 0,
      typingUntil: 0,
      why: null, // why it waits: 'asks' (a question, a permission) or 'done' (the turn is finished)
      reported: false, // the tool reports its own state: nothing is guessed from its screen any more
      told: false, // the tool says its state in its own output (its title, a status report)
      sessionId,
      topic: previous?.topic || null,
      context,
      startedAt,
      cwd,
      transcript, // the file the tool writes its conversation to, once it named it
      startedBy,
      home, // the process it lives in, when that is not the app
      n: 0, // the number of the last piece of output
    };
    sessions.set(session.id, session);
    wire(session);
    // the new terminal is told the way every change of its state is: a row drawn from the list asked before it
    // existed learns of it and of the tool that works in it (a tool that stays quiet changes no state for a while)
    emit('terminal:activity', {
      id: session.id,
      workspaceId: session.workspaceId,
      activity: session.activity,
      ...(previous ? { running: true, exitCode: null, startedAt, chat: Boolean(transcript) } : {}),
      why: null,
      ask: null,
      agent: session.agent || null,
    });
    return describe(session);
  }

  /** A terminal's output and end, whether it was started now or kept by the terminals' own process. */
  function wire(session) {
    const proc = session.proc;
    proc.onData((data, n) => {
      session.n = n || session.n + 1;
      session.buffer = (session.buffer + data).slice(-KEEP_BYTES);
      emit('terminal:data', { id: session.id, data, n: session.n });
      session.lastOutput = Date.now();
      // what the program says in its own output (term-signals.js): its title, its status report, a real bell
      const said = (session.read ||= createSignalReader())(data);
      // a site of this computer the program says it serves: the folder offers to open it (an address may come in
      // two pieces: the end of the piece before is read with this one)
      const site = session.remote ? null : sitesIn((session.tail || '') + data).pop() || null;
      session.tail = data.slice(-160);
      if (site && site !== session.site) {
        session.site = site;
        emit('terminal:site', { id: session.id, workspaceId: session.workspaceId, site });
      }
      // what the tool's title says the conversation is about names its tab
      const topic = session.kind === 'agent' && said.title ? topicOf(said.title) : null;
      if (topic && topic !== session.topic) {
        session.topic = topic;
        session.topicOwn = true; // the tool's own words come before a name made from the conversation
        session.home?.setMeta(session.id, { topic });
        emit('terminal:topic', { id: session.id, workspaceId: session.workspaceId, agent: session.agent || null, topic });
      }
      if (session.reported) return undefined; // the tool reports through its hook: that is the state
      if (session.kind === 'agent' && said.states.length > 0) return tell(session, said.states);
      if (session.told) return undefined; // the tool says its state in its output: nothing is guessed from its screen
      if (said.bell) return setActivity(session, 'waiting', 'asks'); // the bell: the tool asks for the person
      // not work: a redraw of a few bytes (a cursor, a clock), and the echo of what the person types
      if (session.kind !== 'agent' || data.length <= 16 || session.lastOutput < session.typingUntil) return undefined;
      // the screen a tool redraws right after it said "finished" is not new work
      if (session.settledAt && session.lastOutput - session.settledAt < 1500) return undefined;
      setActivity(session, 'working');
      return watch();
    });
    proc.onExit(({ exitCode }) => {
      session.running = false;
      session.endedAt = Date.now();
      if (session.context) session.home?.setMeta(session.id, { endedAt: session.endedAt });
      session.exitCode = exitCode;
      if (session.activity === 'working') setActivity(session, 'waiting');
      emit('terminal:exit', { id: session.id, exitCode, ...(session.context ? { workspaceId: session.workspaceId } : {}) });
    });
  }

  /**
   * The terminals the app finds in their own process when it opens: each is listed again, running or ended, with
   * the same id (so a coding tool's reports still reach it).
   * @param {any[]} kept what the host listed
   * @param {(meta: any) => boolean} [wanted] false for a terminal whose workspace is gone: it is ended
   */
  function adopt(kept, wanted = () => true) {
    const home = hosted();
    if (!home) return [];
    const back = [];
    for (const k of kept) {
      const meta = k.meta || {};
      if (sessions.has(k.id)) continue;
      if (!meta.workspaceId || !wanted(meta)) {
        home.forget(k.id);
        continue;
      }
      const session = {
        id: k.id,
        revision: meta.revision,
        context: meta.context || null,
        endedAt: meta.endedAt,
        uiWork: meta.uiWork || false,
        workspaceId: meta.workspaceId,
        title: meta.title || 'Terminal',
        kind: meta.kind === 'agent' ? 'agent' : 'shell',
        agent: meta.agent || null,
        remote: Boolean(meta.remote),
        account: typeof meta.account === 'string' ? meta.account : null,
        forward:
          Number.isInteger(meta.forward?.port) && Number.isInteger(meta.forward?.local)
            ? { port: meta.forward.port, local: meta.forward.local }
            : null,
        proc: home.attach(k.id),
        running: Boolean(k.alive),
        exitCode: k.exitCode ?? null,
        buffer: '',
        activity: 'idle',
        lastOutput: 0,
        typingUntil: 0,
        why: null,
        reported: false,
        told: false,
        sessionId: meta.sessionId || null,
        startedAt: Number(meta.startedAt) || 0,
        cwd: null,
        transcript: typeof meta.transcript === 'string' ? meta.transcript : null,
        topic: typeof meta.topic === 'string' ? meta.topic.slice(0, 120) : null,
        startedBy: meta.startedBy || '',
        home,
        n: 0,
      };
      sessions.set(session.id, session);
      wire(session);
      back.push(describe(session));
    }
    return back;
  }

  /**
   * The states a coding tool gave in its own output, in order. From the first "working" or "waits for the person"
   * on, the terminal's state is what the tool says there (a title that only ever says "at rest" decides nothing).
   */
  function tell(session, states) {
    for (const state of states) {
      if (state === 'idle') {
        // at rest after work: the turn is finished
        if (session.told && session.activity === 'working') setActivity(session, 'waiting', 'done');
        continue;
      }
      session.told = true;
      if (state === 'working') setActivity(session, 'working');
      else setActivity(session, 'waiting', 'asks');
    }
  }

  function setActivity(session, activity, why = null) {
    if (session.activity === activity && session.why === why) return;
    const was = session.activity;
    session.activity = activity;
    session.why = activity === 'waiting' ? why : null;
    if (session.why !== 'asks') session.ask = null;
    // (the tool's name travels with it: a row drawn before the list of terminals was asked again still shows its mark)
    emit('terminal:activity', {
      id: session.id,
      workspaceId: session.workspaceId,
      activity,
      why: session.why,
      ask: session.ask || null,
      agent: session.agent || null,
    });
    if (was === 'waiting' && activity === 'waiting') return; // the reason changed: the person was already told
    if (activity === 'waiting') onWaiting(describe(session));
  }

  // one clock for all terminals, running only while a coding tool is at work
  let timer = null;
  function watch() {
    if (timer) return;
    timer = setInterval(() => {
      let working = 0;
      for (const s of sessions.values()) {
        if (s.activity !== 'working') continue;
        if (Date.now() - s.lastOutput >= quietMs) setActivity(s, 'waiting');
        else working += 1;
      }
      if (!working) {
        clearInterval(timer);
        timer = null;
      }
    }, 1000);
    timer.unref?.();
  }

  return {
    start,
    /**
     * The tool's own report of what it is doing (agent-hooks.js statusOf). From the first one on, this terminal's
     * state is what the tool says, not what its screen suggests.
     */
    report(id, status) {
      const s = sessions.get(id);
      if (!s || !s.running) return null;
      // a tool that reports every moment owns the state from now on; one that only says "finished" does not
      if (status.partial) s.settledAt = Date.now();
      else s.reported = true;
      const fresh = status.sessionId && status.sessionId !== s.sessionId;
      if (fresh) {
        s.sessionId = status.sessionId;
        s.home?.setMeta(s.id, { sessionId: s.sessionId });
      }
      if (status.activity) setActivity(s, status.activity, status.why);
      return fresh ? describe(s) : null;
    },
    /** The tool named the file it writes its conversation to (a new session: a new file). */
    setTranscript(id, file) {
      const s = sessions.get(id);
      if (!s || !file || s.transcript === file) return false;
      s.transcript = file;
      s.home?.setMeta(s.id, { transcript: file });
      emit('terminal:chat', { id: s.id, workspaceId: s.workspaceId, chat: true });
      return true;
    },
    transcriptOf: (id) => sessions.get(id)?.transcript || null,
    /**
     * The conversation of a terminal got a name from its own file (the tool's title for it, or a short title made
     * from the first message): the terminal is named by it while the tool's own window title names nothing.
     */
    suggestTopic(id, topic) {
      const s = sessions.get(id);
      const words = typeof topic === 'string' ? topic.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
      if (!s || !words || s.topicOwn || s.topic === words) return false;
      s.topic = words;
      s.home?.setMeta(s.id, { topic: words });
      emit('terminal:topic', { id: s.id, workspaceId: s.workspaceId, agent: s.agent || null, topic: words });
      return true;
    },
    /** Only processes launched here with the original checkout and tool choices can be replaced. */
    continuationOf(id) {
      const s = sessions.get(id);
      if (!s?.context || s.running || s.remote || s.kind !== 'agent') return null;
      return { ...describe(s), context: s.context, endedAt: s.endedAt, uiWork: s.uiWork };
    },
    startOf(id) {
      const s = sessions.get(id);
      return s
        ? {
            sessionId: s.sessionId,
            endedAt: s.endedAt,
            agent: s.agent,
            startedAt: s.startedAt,
            workspaceId: s.workspaceId,
            running: s.running,
            account: s.account || null,
          }
        : null;
    },
    /** What the tool asks leave for (its own report of a permission request), while it waits for the answer. */
    setAsk(id, ask) {
      const s = sessions.get(id);
      if (!s || s.activity !== 'waiting' || s.why !== 'asks') return;
      s.ask = {
        tool: String(ask?.tool || 'a tool').slice(0, 80),
        summary: String(ask?.summary || '').slice(0, 400),
        question: Boolean(ask?.question), // a question with choices, not a request for leave: answered in the terminal
      };
      emit('terminal:activity', {
        id: s.id,
        workspaceId: s.workspaceId,
        agent: s.agent || null,
        activity: s.activity,
        why: s.why,
        ask: s.ask,
      });
    },
    /**
     * The answer to that request, as the keys of the tool's own prompt: 1 is its first choice (yes, this once),
     * Escape refuses. Typed only while the tool says it waits for this answer.
     */
    answer(id, allow) {
      const s = sessions.get(id);
      if (!s?.running || s.activity !== 'waiting' || s.why !== 'asks' || s.ask?.question) return false;
      s.proc.write(allow ? '1' : '\x1b');
      return true;
    },
    /**
     * A message written in the chat is typed into the tool's terminal as one paste, then sent with Enter: what the
     * person would do by hand. Escape characters are left out, so the text cannot end the paste itself.
     */
    say(id, text) {
      const s = sessions.get(id);
      const input = require('./chat-input').messageText(text);
      if (!s?.running || !input.trim()) return false;
      if (s.kind === 'agent') verifyChat?.(s);
      const previous = s.uiWork;
      const words = providerMessage(s.agent, input, s);
      if (s.uiWork !== previous) s.home?.setMeta(s.id, { uiWork: s.uiWork });
      // a short line is typed as it is; anything longer, or with line breaks, goes in as one paste. Enter is a
      // write of its own a moment later: in the same write a tool may take it for part of the paste.
      const paste = words.includes('\n') || Buffer.byteLength(words) > 512;
      this.write(id, paste ? `\x1b[200~${words}\x1b[201~` : words);
      const enter = setTimeout(() => {
        if (sessions.get(id) !== s || !s.running) return;
        try {
          if (s.kind === 'agent') verifyChat?.(s);
        } catch {
          return;
        }
        this.write(id, '\r');
      }, sayDelayMs);
      enter.unref?.();
      return true;
    },
    /**
     * The same for a program that has only just been started: said once its screen has come to rest (it wrote
     * something and then nothing for a moment), or after `mostMs` whatever it shows.
     */
    sayAtRest(id, text, { restMs = 1500, mostMs = 20000, everyMs = 200 } = {}) {
      require('./chat-input').messageText(text);
      const began = Date.now();
      const original = sessions.get(id);
      const timer = setInterval(() => {
        const s = sessions.get(id);
        if (s !== original || !s?.running) return clearInterval(timer);
        const atRest = s.lastOutput > 0 && Date.now() - s.lastOutput >= restMs;
        if (!atRest && Date.now() - began < mostMs) return undefined;
        clearInterval(timer);
        try {
          return this.say(id, text);
        } catch (error) {
          if (error.code !== 'STALE_TASK') throw error;
        }
      }, everyMs);
      timer.unref?.();
    },
    /** Stop what the tool is doing now: the Escape key, as in its terminal. */
    interrupt(id) {
      const s = sessions.get(id);
      if (!s?.running) return false;
      s.proc.write('\x1b');
      return true;
    },
    /** The person looked at a terminal (or typed in it): it no longer asks for attention. */
    seen(id) {
      const s = sessions.get(id);
      // a tool that says its own state and asks for an answer goes on asking until it says the next one:
      // its chat shows the question for as long as it is open
      if (s?.activity === 'waiting' && !((s.reported || s.told) && s.why === 'asks')) setActivity(s, 'idle');
    },
    waiting: () => [...sessions.values()].filter((s) => s.activity === 'waiting').length,
    /** How many coding tools work now (not the ones that wait for the person, nor a plain terminal). */
    working: () => [...sessions.values()].filter((s) => s.running && s.kind === 'agent' && s.activity === 'working').length,
    list: (workspaceId) => [...sessions.values()].filter((s) => !workspaceId || s.workspaceId === workspaceId).map(describe),
    /** The folder a terminal was started in (a path printed in it is read from there), or null for one not known. */
    cwdOf: (id) => sessions.get(id)?.cwd || null,
    adopt,
    /**
     * What a window draws a terminal from: its screen (from its own process when it lives there, else the last
     * output kept here) and the number of the last piece of output that screen holds.
     */
    async replay(id) {
      const s = sessions.get(id);
      if (!s) return { data: '', n: 0 };
      if (s.home?.connected()) {
        const shot = await s.home.snapshot(id);
        if (shot.data || shot.n) return shot;
      }
      return { data: s.buffer, n: s.n };
    },
    write(id, data) {
      const s = sessions.get(id);
      if (!s?.running) return;
      s.proc.write(String(data));
      // until Enter is pressed the tool only echoes: that is the person at work, not the tool
      s.typingUntil = /[\r\n]/.test(String(data)) ? 0 : Date.now() + 800;
      if (s.activity === 'waiting') setActivity(s, 'idle');
    },
    resize(id, cols, rows) {
      const s = sessions.get(id);
      if (!s?.running) return;
      try {
        s.proc.resize(Math.max(20, cols | 0), Math.max(5, rows | 0));
      } catch {
        /* the process ended between the check and the call */
      }
    },
    close(id) {
      const s = sessions.get(id);
      if (!s) return;
      if (s.running) {
        try {
          s.proc.kill();
        } catch {
          /* already gone */
        }
      } else {
        s.home?.forget(id); // an ended terminal its own process still showed
      }
      sessions.delete(id);
    },
    closeWorkspace(workspaceId) {
      for (const s of [...sessions.values()]) if (s.workspaceId === workspaceId) this.close(s.id);
    },
    closeAll() {
      for (const id of [...sessions.keys()]) this.close(id);
    },
    /** How many terminals would go on in their own process if the app closed now. */
    kept: () => [...sessions.values()].filter((s) => s.running && s.home?.connected()).length,
    /** The app closes and the terminals stay: nothing is ended, their own process keeps them. */
    leave() {
      for (const s of [...sessions.values()]) {
        if (s.running && s.home?.connected()) sessions.delete(s.id);
        else this.close(s.id);
      }
    },
    running: () => [...sessions.values()].filter((s) => s.running).length,
  };
}

module.exports = { createTerminals, defaultShell };
