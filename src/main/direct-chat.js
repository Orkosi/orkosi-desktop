'use strict';

const { providerMessage } = require('./ui-guidance');

/**
 * direct-chat.js — a conversation with Claude Code without a terminal.
 *
 * The app starts the person's own `claude` program as a plain child process in the folder and speaks the tool's own
 * stream of JSON lines with it (`claude -p --input-format stream-json --output-format stream-json`): a message of
 * the person goes in as one line, what the tool says, does and asks comes out as lines, and a question of the tool
 * ("may I run this command?") is answered with a line. It is the same program with the same sign-in the person
 * has in a terminal: the app starts no service of its own, reads no sign-in and keeps none. Sign-in keys that
 * happen to be in the environment are not passed on, so the tool uses the sign-in it shows in a terminal.
 *
 * The lines (kinds, fields, the question and its answer) were read from Claude Code 2.1.354 itself, and from how
 * Orca drives it (https://github.com/stablyai/orca, src/main/claude, MIT License, Copyright (c) 2026 Lovecast
 * Inc.); the code here is this app's own.
 *
 * What comes out is told to the window in the shapes the terminal-backed chat already uses (transcript.js items,
 * `terminal:activity`), so one chat screen draws both.
 */

const crypto = require('node:crypto');
const { itemsOf } = require('./transcript');
const { titleOf, personWordsOf } = require('./chat-title');

const MOST_LINE = 32 * 1024 * 1024; // a line longer than this is not a message of the tool
const KEEP_ITEMS = 800;
const STDERR_TAIL = 8 * 1024;
const { safeModel, claudeReport } = require('./provider-report');
const {
  MODES,
  effortOf,
  modeOf,
  envOf,
  argsOf,
  userLine,
  short,
  askOf,
  topicOf,
  notSignedIn,
  modelsOf,
  commandsOf,
  windowOf,
  answersOf,
} = require('./direct-chat-lines');

/**
 * @param {{
 *   emit: (channel: string, payload: any) => void,
 *   spawn: (file: string, args: string[], options: object) => any,
 *   newId?: () => string,
 *   now?: () => string,
 * }} deps
 */
function createDirectChats({ verifyChat, emit, spawn, newId = () => crypto.randomUUID(), now = () => new Date().toISOString() }) {
  /** @type {Map<string, any>} */
  const sessions = new Map();

  const publicOf = (s) => ({
    id: s.id,
    workspaceId: s.workspaceId,
    kind: 'agent',
    agent: s.agent,
    revision: s.revision,
    ...(s.uiWork ? { uiWork: s.uiWork } : {}),
    title: s.title,
    topic: s.topic || null,
    running: s.running,
    activity: s.activity,
    why: s.why,
    ask: askNow(s),
    chat: true,
    direct: true,
    mode: s.mode,
    model: s.model || null,
    execution: s.execution,
    // the models the person's own tool says it offers (its first answer), and the one chosen here
    models: s.models,
    wanted: s.wantModel || null,
    // how hard the tool thinks, among the levels its own answer names for the model in use (none: no choice shown)
    effort: s.wantEffort || null,
    efforts: effortsOf(s),
    // whether the tool's fast mode can be turned on from here (its own answer; today it says it cannot over this channel)
    fast: s.fast,
    session: s.sessionId,
    account: s.account || null,
    fork: s.fork,
    exitCode: s.exitCode ?? null,
  });
  /** The model a conversation answers with, as the tool listed it: the chosen one, else the tool's own choice. */
  const modelNow = (s) => s.models.find((m) => m.value === (s.wantModel || 'default')) || (s.wantModel ? null : s.models[0]) || null;
  const effortsOf = (s) => modelNow(s)?.efforts || [];
  // the window never needs the whole input of a tool (it may be a file's content). `requestId` names WHICH question
  // this is: the tool may ask a second before the first is answered, and an answer goes to the one the person saw.
  const askForWindow = (ask) => ({
    requestId: ask.requestId,
    tool: ask.tool,
    summary: ask.summary,
    questions: ask.questions,
    plan: ask.plan,
    direct: true,
  });
  /** The question in front of the person: the oldest one not answered yet. */
  const askNow = (s) => {
    const first = s.asks.values().next().value;
    return first ? askForWindow(first) : null;
  };

  const tellActivity = (s) =>
    emit('terminal:activity', {
      id: s.id,
      workspaceId: s.workspaceId,
      agent: s.agent || null,
      activity: s.activity,
      why: s.why,
      ask: askNow(s),
      execution: s.execution,
    });
  const setActivity = (s, activity, why = null) => {
    if (s.activity === activity && s.why === why) return;
    s.activity = activity;
    s.why = why;
    tellActivity(s);
  };

  /**
   * What the tool itself said of the conversation's size and cost, kept together: each figure stays from its last
   * report until the tool names it again. Nothing is estimated here: a figure the tool never gave is null.
   */
  const setUsage = (s, patch) => {
    const had = s.usage || { model: null, tokens: null, window: null, cost: null };
    // (a figure given as null is taken back; one left out stays as it was)
    const pick = (key, fallback = null) => (patch[key] !== undefined ? patch[key] : (had[key] ?? fallback));
    s.usage = { model: pick('model', s.model ?? null), tokens: pick('tokens'), window: pick('window'), cost: pick('cost') };
  };
  const push = (s, items) => {
    const shown = [];
    for (const item of items) {
      if (item.kind === 'usage') {
        // (how much the model can hold is the tool's own figure: kept from its last report when a line names none)
        setUsage(s, { model: item.model || undefined, tokens: item.tokens, window: item.window || undefined });
        continue;
      }
      if (item.kind === 'title') continue;
      // the tool repeats a message it already told (a turn that is told again after a pause): shown once
      if (item.id && s.seen.has(`${item.kind}:${item.id}`)) continue;
      if (item.id) s.seen.add(`${item.kind}:${item.id}`);
      shown.push(item);
    }
    if (!shown.length && !s.usage) return;
    s.items.push(...shown);
    if (s.items.length > KEEP_ITEMS) {
      s.items.splice(0, s.items.length - KEEP_ITEMS);
      s.cutStart = true;
    }
    emit('chat:items', {
      id: s.id,
      items: shown,
      usage: s.usage || null,
      execution: s.execution,
      workspaceId: s.workspaceId,
      agent: s.agent,
    });
  };
  const note = (s, text, error = false) =>
    push(s, [{ kind: error ? 'assistant' : 'note', id: `note-${(s.noteN += 1)}`, at: now(), text, ...(error ? { error: true } : {}) }]);

  const write = (s, line) => {
    if (!s.child || !s.running) return false;
    try {
      s.child.stdin.write(`${JSON.stringify(line)}\n`);
      return true;
    } catch {
      return false;
    }
  };

  /** What is being written right now, before the tool tells the whole message. */
  const tellLive = (s) => {
    if (s.liveTimer) return;
    s.liveTimer = setTimeout(() => {
      s.liveTimer = null;
      emit('chat:live', { id: s.id, text: s.live.text, thinking: s.live.thinking });
    }, 60);
  };
  const clearLive = (s) => {
    if (s.liveTimer) clearTimeout(s.liveTimer);
    s.liveTimer = null;
    if (!s.live.text && !s.live.thinking) return;
    s.live = { text: '', thinking: '' };
    emit('chat:live', { id: s.id, text: '', thinking: '' });
  };

  function onLine(s, raw) {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return; // not a message of the tool (a line some hook printed)
    }
    if (!m || typeof m !== 'object') return;
    if (m.type === 'rate_limit_event') {
      // The per-account report and the live plan meter both need this event. Newer CLIs report
      // several windows together and may omit the top-level utilization.
      const info = m.rate_limit_info;
      if (!info || typeof info !== 'object' || Array.isArray(info)) return;
      const at = Date.parse(now());
      const keep = (row) => {
        if (row) (s.limits ??= new Map()).set(row.label, row);
      };
      keep(claudeReport(info, at));
      for (const [rateLimitType, window] of Object.entries(info.unifiedWindows || {})) {
        if (window && typeof window === 'object') keep(claudeReport({ ...window, rateLimitType }, at));
      }
      emit('chat:limits', { id: s.id, agent: s.agent, info, account: s.env?.ORKOSI_ACCOUNT_CLAUDE });
      return;
    }
    if (m.type === 'assistant' && !m.error && !m.parent_tool_use_id && !m.isReplay && safeModel(m.message?.model)) {
      s.execution = {
        actual: m.message.model,
        requested: safeModel(s.wantModel),
        apiKey: ['user', 'project', 'org', 'temporary', 'ANTHROPIC_API_KEY'].includes(s.signIn),
        at: Date.parse(now()),
      };
    }
    if (m.type === 'system') {
      if (m.subtype === 'init') {
        if (typeof m.model === 'string') s.model = m.model;
        s.signIn = typeof m.apiKeySource === 'string' ? m.apiKeySource : null;
        // the commands the tool itself offers in this conversation, by name (its first answer has the words)
        if (Array.isArray(m.slash_commands)) s.commands = commandsOf(m.slash_commands, s.commands);
        // started as a fork: the tool chose the new conversation's id; from here on that is the one continued
        if (
          s.fork &&
          typeof m.session_id === 'string' &&
          /^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(m.session_id) &&
          m.session_id !== s.sessionId
        ) {
          s.sessionId = m.session_id;
          s.fork = false;
          emit('chat:session', { id: s.id, workspaceId: s.workspaceId, agent: s.agent, session: s.sessionId });
        }
      } else if (m.subtype === 'session_state_changed') {
        // the tool's own word on whether it is at rest, when no end of turn was told
        if (m.state === 'idle' && s.activity === 'working') setActivity(s, 'waiting', 'done');
        else if (m.state === 'running' && s.activity !== 'working' && !s.asks.size) setActivity(s, 'working');
      } else if (m.subtype === 'compact_boundary') {
        note(s, 'The conversation so far was summarised to make room.');
      }
      return;
    }
    if (m.type === 'stream_event') {
      if (m.parent_tool_use_id) return; // a helper the tool started writes for itself
      const e = m.event || {};
      if (e.type === 'message_start') s.live = { text: '', thinking: '' };
      else if (e.type === 'content_block_delta') {
        if (e.delta?.type === 'text_delta' && typeof e.delta.text === 'string') s.live.text += e.delta.text;
        else if (e.delta?.type === 'thinking_delta' && typeof e.delta.thinking === 'string') s.live.thinking += e.delta.thinking;
        else return;
        if (s.live.text.length > 200000) s.live.text = s.live.text.slice(-200000);
        tellLive(s);
      }
      return;
    }
    if (m.type === 'assistant' || m.type === 'user') {
      if (m.type === 'assistant') s.observe?.(m);
      if (m.parent_tool_use_id) return;
      if (m.type === 'assistant') clearLive(s);
      const record = { ...m, timestamp: typeof m.timestamp === 'string' ? m.timestamp : now() };
      if (m.type === 'assistant' && m.error) record.isApiErrorMessage = true;
      push(s, itemsOf(record));
      if (m.type === 'user' && s.activity !== 'working' && !s.asks.size) setActivity(s, 'working');
      return;
    }
    if (m.type === 'result') {
      s.observe?.(m);
      clearLive(s);
      s.asks.clear();
      // the tool's own figures for the whole run: what it cost so far, and how much its model can hold
      const told = {};
      if (typeof m.total_cost_usd === 'number' && Number.isFinite(m.total_cost_usd) && m.total_cost_usd >= 0) told.cost = m.total_cost_usd;
      const window = windowOf(m.modelUsage, s.model);
      if (window) told.window = window;
      if (Object.keys(told).length) {
        s.cost = told.cost ?? s.cost;
        setUsage(s, told);
        emit('chat:items', { id: s.id, items: [], usage: s.usage });
      }
      if (m.is_error || (m.subtype && m.subtype !== 'success')) {
        const text = typeof m.result === 'string' ? m.result : '';
        if (m.subtype === 'error_during_execution' && s.stopping) note(s, 'Stopped by you.');
        else if (notSignedIn(text, m.api_error_status)) {
          s.needsSignIn = true;
          note(s, 'Claude Code is not signed in on this computer. Open a terminal here, run “claude” and sign in; then write again.', true);
        } else if (text && !s.items.some((i) => i.kind === 'assistant' && i.text === text)) note(s, text, true);
        else if (!text)
          note(s, m.subtype === 'error_max_turns' ? 'It stopped: too many steps in one turn.' : 'It stopped with an error.', true);
      }
      s.stopping = false;
      setActivity(s, 'waiting', 'done');
      emit('chat:turn', { id: s.id, workspaceId: s.workspaceId, cost: s.cost ?? null });
      askContext(s);
      return;
    }
    if (m.type === 'control_request') {
      const subtype = m.request?.subtype;
      if (subtype === 'can_use_tool') {
        const ask = askOf(m);
        s.asks.set(ask.requestId, ask);
        s.activity = 'waiting';
        s.why = 'asks';
        tellActivity(s);
      } else {
        // a question this app has no answer for (a form of a connected service): refused, so the tool goes on
        write(s, {
          type: 'control_response',
          response: { subtype: 'error', request_id: m.request_id, error: 'Not supported by this app.' },
        });
      }
      return;
    }
    if (m.type === 'control_cancel_request') {
      // the tool takes a question back (it was stopped, or answered another way): it is no longer in front of the person
      if (s.asks.delete(String(m.request_id || ''))) afterAsk(s);
      return;
    }
    if (m.type === 'control_response') {
      const id = m.response?.request_id;
      const waiting = s.asked.get(id);
      if (waiting) {
        s.asked.delete(id);
        waiting(
          m.response?.subtype === 'success' ? null : new Error(short(m.response?.error || 'The tool refused.', 200)),
          m.response?.response,
        );
      }
    }
  }

  /** One question less: the next one comes in front, or the tool is at work again. */
  function afterAsk(s) {
    if (s.asks.size) {
      s.activity = 'waiting';
      s.why = 'asks';
    } else {
      s.activity = 'working';
      s.why = null;
    }
    tellActivity(s);
  }
  /** Gives the tool the answer to ONE of its questions. */
  function respond(s, ask, allow, more = {}) {
    const response = allow
      ? {
          behavior: 'allow',
          updatedInput: ask.questions && more.answers ? { ...ask.input, answers: answersOf(ask, more.answers) } : ask.input,
          ...(ask.toolUseId ? { toolUseID: ask.toolUseId } : {}),
        }
      : {
          behavior: 'deny',
          message: short(more.words, 2000) || 'The person refused this.',
          ...(ask.toolUseId ? { toolUseID: ask.toolUseId } : {}),
        };
    if (!write(s, { type: 'control_response', response: { subtype: 'success', request_id: ask.requestId, response } })) return false;
    s.asks.delete(ask.requestId);
    return true;
  }

  /** Asks the tool itself for something (to stop, another mode): answered when the tool says so. */
  const request = (s, body) =>
    new Promise((resolve, reject) => {
      const id = `orkosi-${(s.requestN += 1)}`;
      const timer = setTimeout(() => {
        s.asked.delete(id);
        reject(new Error('The tool did not answer.'));
      }, 30000);
      timer.unref?.(); // a question nobody answers never keeps the app from ending
      s.asked.set(id, (err, value) => {
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(value);
      });
      if (!write(s, { type: 'control_request', request_id: id, request: body })) {
        clearTimeout(timer);
        s.asked.delete(id);
        reject(new Error('This conversation is not running.'));
      }
    });

  /**
   * What the tool itself says it holds of the conversation and how much its model can hold: asked at the start and
   * after each answer. It costs nothing (the tool counts, no model is called); a tool that does not say is left be.
   */
  const askContext = (s) => {
    if (!s.running) return;
    request(s, { subtype: 'get_context_usage' })
      .then((r) => {
        const tokens = Number(r?.totalTokens);
        const window = Number(r?.rawMaxTokens) || Number(r?.maxTokens);
        if (!Number.isFinite(tokens) || tokens < 0 || !(window > 0)) return;
        setUsage(s, { model: s.usage?.model || s.model || (typeof r.model === 'string' ? r.model : undefined), tokens, window });
        emit('chat:items', { id: s.id, items: [], usage: s.usage });
      })
      .catch(() => {});
  };

  function launch(s, resume) {
    const args = argsOf({
      sessionId: s.sessionId,
      resume,
      fork: s.fork,
      mode: s.mode,
      model: s.wantModel,
      effort: s.wantEffort,
      mcpConfig: s.mcpConfig,
    });
    // a .cmd / .bat shim (a tool installed with npm on Windows) only runs through the command interpreter, as in
    // terminals.js; Node itself refuses to start one directly
    const shim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(s.file);
    const child = spawn(shim ? process.env.COMSPEC || 'cmd.exe' : s.file, shim ? ['/d', '/s', '/c', s.file, ...args] : args, {
      cwd: s.cwd,
      env: envOf({ ...s.env, ORKOSI_TERMINAL_ID: s.id }),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    s.child = child;
    s.allowsFull = s.mode === 'full'; // what this program was started with: it cannot be given later
    s.running = true;
    s.exitCode = null;
    s.started = true;
    s.stderr = '';
    // the cost the tool reports is the cost of one run of its program: a new run starts its figure again
    if (s.usage?.cost !== null && s.usage?.cost !== undefined) {
      s.cost = null;
      setUsage(s, { cost: null });
      emit('chat:items', { id: s.id, items: [], usage: s.usage });
    }
    let rest = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      rest += chunk;
      if (rest.length > MOST_LINE) rest = '';
      let at;
      while ((at = rest.indexOf('\n')) >= 0) {
        const line = rest.slice(0, at).trim();
        rest = rest.slice(at + 1);
        if (line) onLine(s, line);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      s.stderr = (s.stderr + chunk).slice(-STDERR_TAIL);
    });
    child.stdin.on('error', () => {}); // the tool went away while a line was written: its end says why
    const ended = (code, error) => {
      if (s.child !== child) return;
      s.child = null;
      s.running = false;
      s.exitCode = typeof code === 'number' ? code : null;
      clearLive(s);
      s.asks.clear();
      s.stopping = false;
      for (const waiting of s.asked.values()) waiting(new Error('The tool ended.'));
      s.asked.clear();
      if (s.swapping) {
        // ended by the app itself, to start it again with another flag: nothing ended for the person
        s.swapping = false;
        s.activity = 'idle';
        s.why = null;
        s.swapped?.();
        return;
      }
      const said = (error?.message || s.stderr || '').trim();
      if (!s.closing && (error || (code && code !== 0))) {
        if (/No conversation found with session ID/i.test(said)) {
          // the tool no longer has this conversation (its files were removed): the next message starts a new one
          s.sessionId = newId();
          s.resumable = false;
          s.started = false;
          note(s, 'Claude Code no longer has this conversation. Your next message starts a new one here.');
        } else if (error?.code === 'ENOENT') note(s, 'Claude Code was not found on this computer any more.', true);
        else
          note(
            s,
            said ? `Claude Code ended: ${short(said.split('\n').slice(-3).join(' '), 400)}` : 'Claude Code ended unexpectedly.',
            true,
          );
      }
      s.activity = 'idle';
      s.why = null;
      tellActivity(s);
      emit('terminal:exit', { id: s.id, workspaceId: s.workspaceId, exitCode: s.exitCode, direct: true });
    };
    child.on('error', (error) => ended(null, error));
    child.on('exit', (code) => ended(code, null));
    // the tool waits for this first line before it reads a message; its answer says which models it offers
    const first = `orkosi-init-${(s.requestN += 1)}`;
    s.asked.set(first, (err, value) => {
      if (err) return;
      s.models = modelsOf(value?.models);
      // a model chosen earlier that this tool no longer offers is not asked for again
      if (s.wantModel && s.models.length && !s.models.some((m) => m.value === s.wantModel)) s.wantModel = null;
      // the same for a level of effort the model in use does not take
      if (s.wantEffort && s.models.length && !effortsOf(s).includes(s.wantEffort)) s.wantEffort = null;
      // the tool's commands with their words (the init line only has the names)
      if (Array.isArray(value?.commands)) s.commands = commandsOf(value.commands, s.commands);
      // its fast mode: offered only when the tool names no reason it is shut over this channel
      const reason = typeof value?.fast_mode_disabled_reason === 'string' ? value.fast_mode_disabled_reason : null;
      s.fast = { available: s.models.some((m) => m.fast) && !reason && value?.fast_mode_state !== 'disabled', reason };
      // a tool whose own settings refuse full access starts in another mode and says so: the window shows what holds
      const held = typeof value?.current_permission_mode === 'string' ? value.current_permission_mode : null;
      if (s.mode === 'full' && held && held !== MODES.full) {
        s.mode = 'ask';
        note(s, 'The settings of Claude Code on this computer do not allow full access. It asks before it acts.');
        emit('terminal:mode', { id: s.id, workspaceId: s.workspaceId, mode: s.mode });
      }
      emit('terminal:models', {
        id: s.id,
        workspaceId: s.workspaceId,
        agent: s.agent,
        models: s.models,
        wanted: s.wantModel || null,
        effort: s.wantEffort || null,
        efforts: effortsOf(s),
        fast: s.fast,
      });
      askContext(s);
    });
    write(s, { type: 'control_request', request_id: first, request: { subtype: 'initialize', hooks: {} } });
  }

  /**
   * Ends the program of a conversation at rest and starts it again in another mode, where it was. A conversation
   * with no message yet has nothing to continue: it starts as a new one.
   */
  function swap(s, mode) {
    return new Promise((resolve) => {
      const child = s.child;
      s.swapping = true;
      const timer = setTimeout(() => child.kill(), 3000);
      s.swapped = () => {
        clearTimeout(timer);
        s.swapped = null;
        s.mode = mode;
        if (!s.resumable) s.sessionId = newId();
        launch(s, s.resumable);
        resolve();
      };
      try {
        child.stdin.end();
      } catch {
        child.kill();
      }
    });
  }

  /** A conversation as this file keeps it; nothing is started yet. */
  function make(o) {
    const s = {
      revision: o.revision,
      uiWork: o.uiWork || false,
      id: o.id || `chat-${newId()}`,
      workspaceId: o.workspaceId,
      cwd: o.cwd,
      file: o.file,
      env: o.env,
      account: o.account || null,
      agent: o.agent,
      title: o.title,
      topic: o.topic || null,
      mode: modeOf(o.mode),
      wantModel: o.model || null,
      wantEffort: effortOf(o.effort),
      model: null,
      // what the tool said it offers the last time it ran here, so the choice can be seen before it runs again
      models: modelsOf(o.models),
      fast: { available: false, reason: null },
      mcpConfig: o.mcpConfig || null,
      sessionId: o.sessionId || newId(),
      resumable: Boolean(o.sessionId && o.resume),
      // a fork of that conversation: the tool copies it into a new one and says the new one's id (onLine)
      fork: Boolean(o.sessionId && o.resume && o.fork),
      started: false,
      running: false,
      child: null,
      activity: 'idle',
      why: null,
      asks: new Map(), // what the tool asks leave for and was not answered yet, by the tool's own id of the request
      items: Array.isArray(o.items) ? o.items.slice(-KEEP_ITEMS) : [],
      seen: new Set(),
      cutStart: false,
      usage: null,
      cost: null,
      commands: [], // what the tool said "/" offers: { name, description, hint }
      live: { text: '', thinking: '' },
      liveTimer: null,
      asked: new Map(),
      requestN: 0,
      noteN: 0,
      stderr: '',
      closing: false,
      stopping: false,
      swapping: false,
      swapped: null,
      allowsFull: false,
    };
    for (const item of s.items) if (item.id) s.seen.add(`${item.kind}:${item.id}`);
    s.observe = o.answers?.attach(s);
    sessions.set(s.id, s);
    // (told the way every change of its state is: a row drawn before it existed learns of it and of its tool)
    tellActivity(s);
    return s;
  }

  return {
    /**
     * A conversation in a folder. With `sessionId` and `resume` it continues one the tool already has.
     * @param {{ workspaceId: string, cwd: string, file: string, env: object, agent: string, title: string,
     *   mode?: string, model?: string|null, mcpConfig?: string|null, sessionId?: string|null, resume?: boolean,
     *   answers?: object, fork?: boolean, items?: any[], topic?: string|null, id?: string }} o `fork`: the conversation is continued
     *   as a new one of the tool's own (argsOf), the first left as it was
     */
    start(o) {
      verifyChat?.(o);
      const s = make(o);
      launch(s, s.resumable);
      return publicOf(s);
    },
    /**
     * A conversation of an earlier run of the app: shown as it was, and started again (where the tool has it) by
     * the next message of the person.
     */
    restore(o) {
      const s = make({ ...o, resume: true });
      return publicOf(s);
    },
    report(home) {
      const rows = new Map();
      let apiCost = null;
      for (const s of sessions.values()) {
        if (s.env?.ORKOSI_ACCOUNT_CLAUDE !== home) continue;
        for (const row of s.limits?.values() || []) if (!rows.has(row.label) || row.at > rows.get(row.label).at) rows.set(row.label, row);
        if (s.execution?.apiKey && Number.isFinite(s.cost)) apiCost = (apiCost ?? 0) + s.cost;
      }
      const windows = [...rows.values()];
      return { windows, at: windows.length ? Math.max(...windows.map((w) => w.at)) : null, apiCost };
    },
    has: (id) => sessions.has(id),
    /** The commands the tool of a conversation said it offers (none until it has spoken). */
    commandsOf: (id) => (sessions.has(id) ? sessions.get(id).commands.slice() : []),
    /** The folder a conversation runs in, and its tool. */
    whereOf: (id) => (sessions.has(id) ? { cwd: sessions.get(id).cwd, agent: sessions.get(id).agent } : null),
    list: (workspaceId) => [...sessions.values()].filter((s) => !workspaceId || s.workspaceId === workspaceId).map(publicOf),
    get: (id) => (sessions.has(id) ? publicOf(sessions.get(id)) : null),
    /** How many wait for the person (finished, or asking), and how many are at work: the icon's count, keep-awake. */
    waiting: () => [...sessions.values()].filter((s) => s.activity === 'waiting').length,
    working: () => [...sessions.values()].filter((s) => s.running && s.activity === 'working').length,
    /** What the chat screen shows when it opens. */
    open(id) {
      const s = sessions.get(id);
      if (!s) return { known: false, items: [], title: null, usage: null, cutStart: false };
      return {
        known: true,
        items: s.items.slice(),
        title: s.topic || null,
        usage: s.usage || null,
        execution: s.execution,
        cutStart: s.cutStart,
        live: { ...s.live },
      };
    },
    /**
     * A message of the person. A conversation whose program ended is started again where it was. `mark`: where
     * the message came from when not from this window (a paired phone or browser), shown in the conversation
     * before it.
     */
    say(id, text, mark = null) {
      const s = sessions.get(id);
      const said = require('./chat-input').messageText(text);
      if (!s) throw new Error('This conversation is no longer open.');
      if (!said.trim()) return;
      verifyChat?.(s);
      if (!s.running) {
        s.closing = false;
        launch(s, s.started || s.resumable);
      }
      s.observe?.('sent');
      if (!s.topic) {
        // a short title made from the first message the person wrote (chat-title.js), its first words when none
        // can be made; a message a harness wrote in their place names nothing, the next one gets its turn
        s.topic = titleOf(said) || (personWordsOf(said) ? topicOf(said) : null);
        if (s.topic) emit('terminal:topic', { id: s.id, workspaceId: s.workspaceId, agent: s.agent || null, topic: s.topic });
      }
      if (!write(s, userLine(providerMessage(s.agent, said, s)))) throw new Error('The message could not be given to Claude Code.');
      if (mark) note(s, short(String(mark), 200));
      s.resumable = true;
      if (!s.asks.size) setActivity(s, 'working');
    },
    /**
     * The answer to what the tool asks leave for. `requestId` is the question the person was shown: an answer that
     * names none, or one that is no longer open, goes nowhere (a second question may have arrived meanwhile, and a
     * yes meant for the first must never land on it). `answers`: for a question with choices, the choice per question.
     * @param {string} id @param {boolean} allow
     * @param {{ requestId?: string, answers?: Record<string, string>, words?: string }} [more]
     */
    answer(id, allow, more = {}) {
      const s = sessions.get(id);
      const ask = s && typeof more.requestId === 'string' ? s.asks.get(more.requestId) : null;
      if (!ask) return false;
      if (!respond(s, ask, allow, more)) return false;
      // a question with choices, answered: the conversation keeps a quiet line of what was chosen (the labels as
      // the tool wrote them; the window takes the "(Recommended)" tail off when it draws the line)
      if (ask.questions) {
        const given = allow ? answersOf(ask, more.answers || {}) : {};
        push(s, [
          {
            kind: 'chosen',
            id: `chosen-${ask.requestId}`,
            at: now(),
            skipped: !allow,
            answers: ask.questions.map((q) => ({ question: q.question, answer: given[q.question] || '' })),
          },
        ]);
      }
      afterAsk(s);
      return true;
    },
    /** The person looked at a conversation that had finished: it no longer asks for attention. */
    seen(id) {
      const s = sessions.get(id);
      if (s && s.activity === 'waiting' && s.why === 'done') setActivity(s, 'idle');
    },
    /** Stops what the tool is doing; the conversation stays. */
    async interrupt(id) {
      const s = sessions.get(id);
      if (!s?.running) return false;
      s.stopping = true;
      // everything it asked is refused first: a tool that waits for an answer does not hear a stop
      const open = [...s.asks.values()];
      for (const ask of open) respond(s, ask, false, { words: 'Stopped by the person.' });
      if (open.length) afterAsk(s);
      await request(s, { subtype: 'interrupt' }).catch(() => {});
      return true;
    },
    /** How much the tool asks before it acts, from now on. */
    async setMode(id, mode) {
      const s = sessions.get(id);
      if (!s) throw new Error('This conversation is no longer open.');
      const next = modeOf(mode);
      if (s.running && next === 'full' && !s.allowsFull) {
        // the tool takes full access only from its start: the program is ended and started again where it was
        if (s.activity === 'working' || s.asks.size)
          throw new Error('Wait until Claude Code has finished, or stop it, then choose full access.');
        await swap(s, next);
      } else {
        if (s.running) await request(s, { subtype: 'set_permission_mode', mode: MODES[next] });
        s.mode = next;
      }
      return publicOf(s);
    },
    /**
     * How hard the tool thinks from the next message on: one of the levels the tool itself names for the model in
     * use (`null`: the tool's own choice). A running tool is told; one that is started again is started with it.
     */
    async setEffort(id, effort) {
      const s = sessions.get(id);
      if (!s) throw new Error('This conversation is no longer open.');
      const next = effortOf(effort);
      if (next && !effortsOf(s).includes(next)) throw new Error('This model does not offer that level of effort.');
      if (s.running) await request(s, { subtype: 'apply_flag_settings', settings: { effortLevel: next } });
      s.wantEffort = next;
      return publicOf(s);
    },
    /**
     * The model the tool answers with from the next message on: one of those the tool itself offers (`null` or
     * 'default': the tool's own choice). A running tool is told; one that is started again is started with it.
     */
    async setModel(id, model) {
      const s = sessions.get(id);
      if (!s) throw new Error('This conversation is no longer open.');
      const next = model && model !== 'default' ? String(model) : null;
      if (next && !s.models.some((m) => m.value === next)) throw new Error('This tool does not offer that model.');
      if (s.running) await request(s, { subtype: 'set_model', model: next || 'default' });
      s.wantModel = next;
      // a level of effort the new model does not take is not asked of it
      if (s.wantEffort && !effortsOf(s).includes(s.wantEffort)) {
        if (s.running) await request(s, { subtype: 'apply_flag_settings', settings: { effortLevel: null } }).catch(() => {});
        s.wantEffort = null;
      }
      return publicOf(s);
    },
    /** Ends the program and forgets the conversation here (the tool keeps its own record of it). */
    close(id) {
      const s = sessions.get(id);
      if (!s) return false;
      s.closing = true;
      sessions.delete(id);
      if (s.liveTimer) clearTimeout(s.liveTimer);
      const child = s.child;
      if (child) {
        try {
          child.stdin.end();
        } catch {
          /* already gone */
        }
        const timer = setTimeout(() => child.kill(), 1500);
        child.once('exit', () => clearTimeout(timer));
      }
      return true;
    },
    closeAll() {
      for (const id of [...sessions.keys()]) this.close(id);
    },
  };
}

module.exports = {
  createDirectChats,
  argsOf,
  envOf,
  askOf,
  userLine,
  modeOf,
  modelsOf,
  effortOf,
  topicOf,
  notSignedIn,
  commandsOf,
  windowOf,
  MODES,
};
