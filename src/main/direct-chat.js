'use strict';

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

const MOST_LINE = 32 * 1024 * 1024; // a line longer than this is not a message of the tool
const KEEP_ITEMS = 800;
const STDERR_TAIL = 8 * 1024;
const MODES = Object.freeze({ ask: 'manual', edits: 'acceptEdits', auto: 'auto', plan: 'plan', full: 'bypassPermissions' });
/** The flag without which the tool refuses to stop asking altogether: given only to a conversation the person set to it. */
const ALLOW_FULL = '--allow-dangerously-skip-permissions';
/** A level of effort as the tool names it: a plain lower-case word, so nothing else is ever passed on as an argument. */
const effortOf = (value) => (typeof value === 'string' && /^[a-z]{2,12}$/.test(value) ? value : null);

/** What a chat may be started with: how much the tool asks before it acts. */
const modeOf = (value) => (Object.hasOwn(MODES, value) ? value : 'ask');

/**
 * The marks of another session of the tool are not handed on (the app may itself have been started from one). The
 * person's own sign-in settings stay as they are, exactly as in a terminal of this app: a person who signs the tool
 * in with a key in their environment is signed in here too. The app reads none of them.
 */
const NOT_PASSED = [
  'CLAUDECODE',
  'CLAUDE_PID',
  'CLAUDE_EFFORT',
  'CLAUDE_AGENT_SDK_VERSION',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_CHILD_NOTES_DIR',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_ENTRYPOINT',
];
function envOf(env) {
  const out = { ...env };
  for (const name of NOT_PASSED) delete out[name];
  out.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS = '1'; // the tool says when it is at rest
  return out;
}

/**
 * The arguments of a conversation.
 * @param {{ sessionId: string, resume?: boolean, mode?: string, model?: string|null, effort?: string|null,
 *   mcpConfig?: string|null }} o
 */
function argsOf({ sessionId, resume = false, mode = 'ask', model = null, effort = null, mcpConfig = null }) {
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--input-format',
    'stream-json',
    '--include-partial-messages',
    '--replay-user-messages',
    '--permission-prompt-tool=stdio',
    '--permission-mode',
    MODES[modeOf(mode)],
  ];
  // the tool only stops asking altogether in a conversation that was started with its own flag for it
  if (modeOf(mode) === 'full') args.push(ALLOW_FULL);
  if (model && /^[\w.[\]:-]{1,80}$/.test(model)) args.push('--model', model);
  if (effortOf(effort)) args.push('--effort', effort);
  if (mcpConfig) args.push('--mcp-config', mcpConfig);
  args.push(resume ? '--resume' : '--session-id', sessionId);
  return args;
}

/** One message of the person, as the tool reads it. */
const userLine = (text) => ({
  type: 'user',
  session_id: '',
  message: { role: 'user', content: [{ type: 'text', text: String(text) }] },
  parent_tool_use_id: null,
});

const short = (value, most = 300) => {
  const s = typeof value === 'string' ? value : value === undefined || value === null ? '' : JSON.stringify(value);
  return s.length > most ? `${s.slice(0, most)}…` : s;
};

/**
 * What the tool asks leave for, as the chat says it.
 * @returns {{ requestId: string, tool: string, summary: string, input: any, toolUseId: string|null,
 *   questions: null | { question: string, header: string, options: { label: string, description: string }[], multi: boolean }[],
 *   plan: string|null }}
 */
function askOf(message) {
  const r = message?.request || {};
  const input = r.input && typeof r.input === 'object' ? r.input : {};
  const tool = short(r.display_name || r.tool_name || 'a tool', 60);
  let questions = null;
  if (r.tool_name === 'AskUserQuestion' && Array.isArray(input.questions)) {
    questions = input.questions
      .filter((q) => q && typeof q.question === 'string')
      .slice(0, 6)
      .map((q) => ({
        question: short(q.question, 600),
        header: short(q.header, 40),
        multi: q.multiSelect === true,
        options: (Array.isArray(q.options) ? q.options : [])
          .filter((o) => o && typeof o.label === 'string')
          .slice(0, 8)
          .map((o) => ({ label: short(o.label, 120), description: short(o.description, 300) })),
      }));
    if (!questions.length) questions = null;
  }
  const summary =
    typeof input.command === 'string'
      ? input.command
      : typeof input.file_path === 'string'
        ? input.file_path
        : typeof input.url === 'string'
          ? input.url
          : typeof r.description === 'string'
            ? r.description
            : '';
  return {
    requestId: String(message.request_id || ''),
    tool,
    summary: short(summary, 400),
    input,
    toolUseId: typeof r.tool_use_id === 'string' ? r.tool_use_id : null,
    questions,
    plan: r.tool_name === 'ExitPlanMode' && typeof input.plan === 'string' ? short(input.plan, 6000) : null,
  };
}

/** The first words of what the person asked, as the name of the conversation. */
const topicOf = (text) => {
  const line = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
};

/** Whether what ended a turn says the tool is not signed in (and not, say, that the service is busy). */
function notSignedIn(text, status) {
  if (status === 401) return true;
  return /not logged in|please run \/login|invalid api key|no_credential|token_revoked|oauth token has expired|authentication_error/i.test(
    String(text || ''),
  );
}

/**
 * @param {{
 *   emit: (channel: string, payload: any) => void,
 *   spawn: (file: string, args: string[], options: object) => any,
 *   newId?: () => string,
 *   now?: () => string,
 * }} deps
 */
function createDirectChats({ emit, spawn, newId = () => crypto.randomUUID(), now = () => new Date().toISOString() }) {
  /** @type {Map<string, any>} */
  const sessions = new Map();

  const publicOf = (s) => ({
    id: s.id,
    workspaceId: s.workspaceId,
    kind: 'agent',
    agent: s.agent,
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
    // the models the person's own tool says it offers (its first answer), and the one chosen here
    models: s.models,
    wanted: s.wantModel || null,
    // how hard the tool thinks, among the levels its own answer names for the model in use (none: no choice shown)
    effort: s.wantEffort || null,
    efforts: effortsOf(s),
    session: s.sessionId,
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
      activity: s.activity,
      why: s.why,
      ask: askNow(s),
    });
  const setActivity = (s, activity, why = null) => {
    if (s.activity === activity && s.why === why) return;
    s.activity = activity;
    s.why = why;
    tellActivity(s);
  };

  const push = (s, items) => {
    const shown = [];
    for (const item of items) {
      if (item.kind === 'usage') {
        // (how much the model can hold is the tool's own figure: kept from its last report when a line names none)
        s.usage = { model: item.model || s.model || null, tokens: item.tokens, window: item.window || s.usage?.window || null };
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
    emit('chat:items', { id: s.id, items: shown, usage: s.usage || null });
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
    if (m.type === 'system') {
      if (m.subtype === 'init') {
        if (typeof m.model === 'string') s.model = m.model;
        s.signIn = typeof m.apiKeySource === 'string' ? m.apiKeySource : null;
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
      if (m.parent_tool_use_id) return;
      if (m.type === 'assistant') clearLive(s);
      const record = { ...m, timestamp: typeof m.timestamp === 'string' ? m.timestamp : now() };
      if (m.type === 'assistant' && m.error) record.isApiErrorMessage = true;
      push(s, itemsOf(record));
      if (m.type === 'user' && s.activity !== 'working' && !s.asks.size) setActivity(s, 'working');
      return;
    }
    if (m.type === 'result') {
      clearLive(s);
      s.asks.clear();
      if (typeof m.total_cost_usd === 'number') s.cost = m.total_cost_usd;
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
        s.usage = { model: s.usage?.model || s.model || (typeof r.model === 'string' ? r.model : null), tokens, window };
        emit('chat:items', { id: s.id, items: [], usage: s.usage });
      })
      .catch(() => {});
  };

  function launch(s, resume) {
    const child = spawn(
      s.file,
      argsOf({ sessionId: s.sessionId, resume, mode: s.mode, model: s.wantModel, effort: s.wantEffort, mcpConfig: s.mcpConfig }),
      {
        cwd: s.cwd,
        env: envOf(s.env),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    s.child = child;
    s.allowsFull = s.mode === 'full'; // what this program was started with: it cannot be given later
    s.running = true;
    s.exitCode = null;
    s.started = true;
    s.stderr = '';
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
      id: o.id || `chat-${newId()}`,
      workspaceId: o.workspaceId,
      cwd: o.cwd,
      file: o.file,
      env: o.env,
      agent: o.agent,
      title: o.title,
      topic: o.topic || null,
      mode: modeOf(o.mode),
      wantModel: o.model || null,
      wantEffort: effortOf(o.effort),
      model: null,
      // what the tool said it offers the last time it ran here, so the choice can be seen before it runs again
      models: modelsOf(o.models),
      mcpConfig: o.mcpConfig || null,
      sessionId: o.sessionId || newId(),
      resumable: Boolean(o.sessionId && o.resume),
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
    sessions.set(s.id, s);
    return s;
  }

  return {
    /**
     * A conversation in a folder. With `sessionId` and `resume` it continues one the tool already has.
     * @param {{ workspaceId: string, cwd: string, file: string, env: object, agent: string, title: string,
     *   mode?: string, model?: string|null, mcpConfig?: string|null, sessionId?: string|null, resume?: boolean,
     *   items?: any[], topic?: string|null, id?: string }} o
     */
    start(o) {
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
    has: (id) => sessions.has(id),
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
        cutStart: s.cutStart,
        live: { ...s.live },
      };
    },
    /** A message of the person. A conversation whose program ended is started again where it was. */
    say(id, text) {
      const s = sessions.get(id);
      const said = String(text ?? '').trim();
      if (!s) throw new Error('This conversation is no longer open.');
      if (!said) return;
      if (!s.running) {
        s.closing = false;
        launch(s, s.started || s.resumable);
      }
      if (!s.topic) {
        s.topic = topicOf(said);
        emit('terminal:topic', { id: s.id, workspaceId: s.workspaceId, topic: s.topic });
      }
      if (!write(s, userLine(said))) throw new Error('The message could not be given to Claude Code.');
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

/**
 * The models a tool says it offers, as the window lists them: the value the tool takes, its name and one line about
 * it. Anything that is not a plain name is left out, so nothing the tool wrote is ever passed on as an argument.
 * @param {unknown} list
 * @returns {Array<{ value: string, name: string, about: string, efforts: string[] }>}
 */
function modelsOf(list) {
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const m of list) {
    const value = typeof m?.value === 'string' ? m.value : '';
    if (!/^[\w.[\]:-]{1,80}$/.test(value) || seen.has(value)) continue;
    seen.add(value);
    out.push({
      value,
      name: short(text(m.displayName) || text(m.name) || value, 60),
      about: short(text(m.description) || text(m.about), 120),
      efforts: effortsOfModel(m),
    });
    if (out.length >= 30) break;
  }
  return out;
}

/** The levels of effort a model takes, as the tool's own answer names them (none when it takes none). */
function effortsOfModel(m) {
  if (m?.supportsEffort === false) return [];
  const list = Array.isArray(m?.supportedEffortLevels) ? m.supportedEffortLevels : Array.isArray(m?.efforts) ? m.efforts : [];
  return [...new Set(list.map(effortOf).filter(Boolean))].slice(0, 8);
}

/** The choices of the person as the tool reads them: the question's own words → the chosen words. */
function answersOf(ask, chosen) {
  const out = {};
  for (const q of ask.questions || []) {
    const value = chosen[q.question];
    if (typeof value === 'string' && value.trim()) out[q.question] = value.trim().slice(0, 2000);
  }
  return out;
}

module.exports = { createDirectChats, argsOf, envOf, askOf, userLine, modeOf, modelsOf, effortOf, topicOf, notSignedIn, MODES };
