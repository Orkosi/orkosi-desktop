'use strict';

/**
 * limits.js — how much of each coding tool's plan is used, as the tool itself reports it: the share of a window
 * (the five hours, the week) that is spent, when it resets, the plan's name and the credits when the tool says them.
 *
 *   - Codex writes it into its own session file at the end of each turn (a `token_count` record carries
 *     `rate_limits`: the used percent of its primary and secondary windows, each window's length and reset, the plan,
 *     the credits). The newest record of its last days is read; nothing is asked of anybody.
 *   - Claude Code reports it at the end of each turn, to the chat of this app (a `rate_limit_event` on its own
 *     stream) and to the status line of a terminal started here (the app's own settings file, agent-hooks.js). Both
 *     are kept in memory while the app is open. Behind a switch that is off unless the person turns it on, the app
 *     also asks Anthropic's own usage address with the sign-in Claude Code keeps on this computer: read only at the
 *     moment of asking, kept in memory alone, sent to that one host over https, never written or logged
 *     (limits-ask.js).
 *   - Cursor Agent names its plan through its own `about` command, and nothing it writes says how much of it is
 *     used: behind a switch of its own, off unless turned on, Cursor's own site is asked with the sign-in
 *     `cursor-agent login` keeps, under the same rules (limits-ask.js).
 *   - Gemini CLI and opencode report no limit. A tool whose limit cannot be read honestly is said so in words,
 *     never shown with a guessed percent.
 *
 * A window whose reset has passed is unknown, not stale truth. Nothing here is kept on disk.
 */

const fs = require('node:fs');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { codexHome, codexDays, jsonlOf } = require('./sessions');
const { agentById } = require('./agents');
const { readClaudeToken, readCursorToken, askAnthropic, askCursor } = require('./limits-ask');

const TAIL_BYTES = 96 * 1024;
const FILES_LOOKED = 12; // of Codex's newest session files
const CODEX_DAYS = 8; // a week and a day: a record of its longest window is found until that window is over
const ASK_EVERY = 5 * 60 * 1000; // a network address, at a modest pace
const ASK_FRESH = 60 * 1000; // and no sooner than this when the person presses refresh
const PLAN_EVERY = 10 * 60 * 1000; // Cursor's own command, and each tool's sign-in status
const NO_SIGN_IN = Object.freeze({ signedIn: false, plan: null });

const TOOLS = ['claude', 'codex', 'cursor', 'gemini', 'opencode'];
const WHY = {
  gemini: 'Gemini CLI does not report its limit.',
  opencode: 'opencode does not report a plan limit: it runs on whichever model account you give it.',
  cursor: 'Cursor Agent names its plan but does not report how much of it is used.',
  'cursor-no-plan': 'Cursor Agent does not report how much of its plan is used.',
  codex: 'Codex has not written a rate-limit record on this computer yet: it does so at the end of each turn.',
  claude:
    'Claude Code reports its limits here at the end of each turn of a chat or a terminal started in this app. Nothing has been heard yet.',
  signedIn: (maker, rest) => `Signed in with ${maker}. ${rest}`,
  expired: (name) => `${name}’s last report is older than its window: unknown until it reports again.`,
};
const PLANS = {
  pro: 'Pro',
  plus: 'Plus',
  free: 'Free',
  team: 'Team',
  business: 'Business',
  enterprise: 'Enterprise',
  edu: 'Education',
  max: 'Max',
  ultra: 'Ultra',
};

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const percent = (v) => (finite(v) === null ? null : Math.max(0, Math.min(100, Math.round(v * 10) / 10)));

/** A plan's name as a word: "pro" → "Pro"; null when none is said. */
function planName(value) {
  const word = typeof value === 'string' ? value.trim() : '';
  if (!word) return null;
  return PLANS[word.toLowerCase()] || word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** A moment the tools write (epoch seconds, epoch milliseconds, an ISO date) as milliseconds; null when none. */
function momentOf(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value > 1e11 ? value : value * 1000;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n > 1e11 ? n : n * 1000;
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

/** The name of a window by its length: 300 minutes is "5-hour", a week "Weekly". */
function windowName(minutes) {
  if (minutes === 300) return '5-hour';
  if (minutes === 1440) return 'Daily';
  if (minutes === 10080) return 'Weekly';
  if (minutes === 43200) return 'Monthly';
  if (minutes % 1440 === 0) return `${minutes / 1440}-day`;
  if (minutes % 60 === 0) return `${minutes / 60}-hour`;
  return `${minutes}-minute`;
}
const windowId = (minutes) => (minutes === 300 ? 'five_hour' : minutes === 10080 ? 'seven_day' : `m${minutes}`);
const MINUTES = { five_hour: 300, seven_day: 10080 };

/** One window as the screens read it; null when it has no usable share. */
function windowOf({ id, minutes, used, resetsAt, reached = false }) {
  const share = percent(used);
  if (share === null) return null;
  const length = finite(minutes) && minutes > 0 ? Math.round(minutes) : MINUTES[id] || null;
  return {
    id: id || windowId(length),
    name: length ? windowName(length) : 'Limit',
    minutes: length,
    used: share,
    resetsAt: momentOf(resetsAt),
    reached: reached === true,
  };
}

/**
 * What one of Codex's records says (the `rate_limits` of a `token_count` event, or that object alone).
 * @returns {{ windows: any[], plan: string|null, credits: { balance: number|null, unlimited: boolean }|null, reached: boolean }|null}
 */
function codexRecordOf(record) {
  const r = isObject(record) ? record : null;
  const limits =
    r && isObject(r.payload) && isObject(r.payload.rate_limits) ? r.payload.rate_limits : r && isObject(r.rate_limits) ? r.rate_limits : r;
  if (!isObject(limits) || (!isObject(limits.primary) && !isObject(limits.secondary))) return null;
  const reachedType = typeof limits.rate_limit_reached_type === 'string' ? limits.rate_limit_reached_type : null;
  const windows = [];
  for (const [key, w] of [
    ['primary', limits.primary],
    ['secondary', limits.secondary],
  ]) {
    if (!isObject(w)) continue;
    const minutes = finite(w.window_minutes);
    const window = windowOf({
      id: minutes ? windowId(minutes) : key,
      minutes,
      used: w.used_percent,
      resetsAt: w.resets_at,
      reached: reachedType === key,
    });
    if (window) windows.push(window);
  }
  if (!windows.length) return null;
  const c = isObject(limits.credits) ? limits.credits : null;
  const balance = c ? finite(Number(c.balance)) : null;
  return {
    windows,
    plan: planName(limits.plan_type),
    credits:
      c && (c.has_credits === true || c.unlimited === true)
        ? { balance: c.unlimited ? null : balance, unlimited: c.unlimited === true }
        : null,
    reached: reachedType !== null,
  };
}

/** The last bytes of a file as whole lines, newest last; [] when it cannot be read. */
function tailLines(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const from = Math.max(0, size - TAIL_BYTES);
    const buffer = Buffer.alloc(size - from);
    const text = buffer.subarray(0, fs.readSync(fd, buffer, 0, buffer.length, from)).toString('utf8');
    const lines = text.split('\n');
    if (from > 0) lines.shift(); // a line cut in the middle
    return lines;
  } catch {
    return [];
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * The newest rate-limit record among Codex's session files of the last days.
 * @returns {{ at: number, info: NonNullable<ReturnType<typeof codexRecordOf>> }|null}
 */
function readCodexRecord({ home, now = Date.now() }) {
  const files = codexDays(home, now, CODEX_DAYS)
    .flatMap((dir) => jsonlOf(dir, (name) => name.startsWith('rollout-')))
    .sort((a, b) => b.at - a.at)
    .slice(0, FILES_LOOKED);
  let best = null;
  for (const f of files) {
    if (best && f.at < best.at) break; // the files left were last written before the record already found
    const lines = tailLines(f.file);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (!lines[i].includes('"rate_limits"')) continue;
      let record;
      try {
        record = JSON.parse(lines[i]);
      } catch {
        continue;
      }
      const info = codexRecordOf(record);
      const at = momentOf(record?.timestamp) || f.at;
      if (info && (!best || at > best.at)) best = { at, info };
      break; // the last such line of a file is its newest
    }
  }
  return best;
}

/**
 * What Claude Code says in a `rate_limit_event` of its stream: both windows when it gives them (`unifiedWindows`,
 * each with a share from 0 to 1), else the one window the event is about.
 * @returns {{ windows: any[], reached: boolean }|null}
 */
function claudeEventOf(info) {
  if (!isObject(info)) return null;
  const windows = [];
  const unified = isObject(info.unifiedWindows) ? info.unifiedWindows : null;
  if (unified) {
    for (const id of ['five_hour', 'seven_day']) {
      const w = unified[id];
      if (!isObject(w) || finite(w.utilization) === null) continue;
      const window = windowOf({ id, used: w.utilization * 100, resetsAt: w.resetsAt ?? w.resets_at, reached: w.status === 'rejected' });
      if (window) windows.push(window);
    }
  } else if (MINUTES[info.rateLimitType] && finite(info.utilization) !== null) {
    const window = windowOf({
      id: info.rateLimitType,
      used: info.utilization * 100,
      resetsAt: info.resetsAt,
      reached: info.status === 'rejected',
    });
    if (window) windows.push(window);
  }
  return windows.length ? { windows, reached: info.status === 'rejected' } : null;
}

/** What Claude Code gives its status line (`rate_limits.five_hour` and `seven_day`, each a percent and a reset). */
function claudeStatusLineOf(json) {
  const limits = isObject(json) && isObject(json.rate_limits) ? json.rate_limits : null;
  if (!limits) return null;
  const windows = [];
  for (const id of ['five_hour', 'seven_day']) {
    const w = limits[id];
    if (!isObject(w)) continue;
    const window = windowOf({
      id,
      used: finite(w.used_percentage) ?? (finite(w.utilization) === null ? null : w.utilization),
      resetsAt: w.resets_at,
    });
    if (window) windows.push(window);
  }
  return windows.length ? { windows, reached: false } : null;
}

/** What Anthropic's usage address answers (each window a percent from 0 to 100 and a reset). */
function claudeUsageAnswerOf(body) {
  if (!isObject(body)) return null;
  const windows = [];
  for (const id of ['five_hour', 'seven_day']) {
    const w = body[id];
    if (!isObject(w)) continue;
    const window = windowOf({ id, used: finite(w.utilization) ?? finite(w.used_percentage), resetsAt: w.resets_at ?? w.resetsAt });
    if (window) windows.push(window);
  }
  return windows.length ? { windows, reached: false } : null;
}

/** The plan Cursor Agent's `about` names ("Subscription Tier   Pro"); null when it names none. */
function planOfAbout(text) {
  const m = /^\s*Subscription Tier\s{2,}(.+?)\s*$/m.exec(String(text || ''));
  return m ? planName(m[1]) : null;
}

/**
 * What Cursor's own site answers about the account's plan: the share of the plan's pool used over the billing
 * cycle (the one figure its own dashboard leads with), or the current period alone (`planUsage`). The pools it
 * also names inside the plan (its own models, other models) are not limits of their own and are left out.
 * @returns {{ windows: any[], plan: string|null, unlimited: boolean, reached: boolean }|null}
 */
function cursorAnswerOf(body) {
  if (!isObject(body)) return null;
  const use = isObject(body.individualUsage) ? body.individualUsage : null;
  const pool = [use?.plan, use?.overall, body.planUsage].find((p) => isObject(p) && p.enabled !== false) || null;
  const start = momentOf(body.billingCycleStart);
  const end = momentOf(body.billingCycleEnd);
  const minutes = start && end && end > start ? Math.round((end - start) / 60000) : 43200;
  const name = minutes >= 27 * 1440 && minutes <= 32 * 1440 ? 'Monthly' : windowName(minutes);
  const share = (p) => {
    if (!p) return null;
    const direct = p.totalPercentUsed;
    if (direct !== null && direct !== undefined && direct !== '' && finite(Number(direct)) !== null) return Number(direct);
    const used = finite(Number(p.used));
    const limit = finite(Number(p.limit));
    return used !== null && limit !== null && limit > 0 ? (used / limit) * 100 : null;
  };
  const main = windowOf({ id: 'cycle', minutes, used: share(pool), resetsAt: end });
  const windows = main ? [{ ...main, name }] : [];
  const unlimited = body.isUnlimited === true;
  if (!windows.length && !unlimited) return null;
  return { windows, plan: planName(body.membershipType), unlimited, reached: windows.some((w) => w.used >= 100) };
}

/** What each switch says, and where its answer goes. */
const ASKS = {
  claude: {
    setting: 'claudeUsageFromAnthropic',
    words: 'Ask Anthropic for your plan use with the sign-in Claude Code keeps on this computer',
    host: 'api.anthropic.com',
    source: 'anthropic',
  },
  cursor: {
    setting: 'cursorUsageFromCursor',
    words: 'Ask Cursor for your plan use with the sign-in Cursor Agent keeps on this computer',
    host: 'cursor.com',
    source: 'cursor-site',
  },
};

/**
 * @param {{ env?: () => NodeJS.ProcessEnv | Promise<NodeJS.ProcessEnv>, now?: () => number,
 *   store?: { get: (k: string) => any }, searchPath?: () => Promise<string>|string, which?: (bin: string, searchPath: string) => string|null,
 *   run?: typeof execFile, fetch?: typeof globalThis.fetch, token?: () => Promise<string>,
 *   cursorToken?: () => Promise<{ token: string, subject: string }>, platform?: string }} [deps]
 *   `token`, `cursorToken`: the sign-ins, read at the moment of a call (stand-ins in the tests)
 *   `signIn(tool, file, env, cwd)`: the tool's own sign-in status (plan-auth.js `status`); none unless given
 */
function createLimits({
  env = () => process.env,
  now = () => Date.now(),
  store = { get: () => undefined },
  searchPath = async () => '',
  which = () => null,
  run = execFile,
  fetch = globalThis.fetch,
  token = null,
  cursorToken = null,
  platform = process.platform,
  signIn = async () => null,
} = {}) {
  // A chat started before an account change still reports to the original account.
  const claudeAccounts = new Map();
  const claudeOf = (home) => {
    const key = home || '';
    if (!claudeAccounts.has(key)) claudeAccounts.set(key, { windows: new Map(), reached: false });
    return claudeAccounts.get(key);
  };
  let cursor = { plan: null, at: 0 }; // what Cursor Agent's `about` named, and when
  let cursorSite = { info: null, at: 0 }; // what Cursor's own site answered, and when
  const asked = { claude: { at: 0, error: null }, cursor: { at: 0, error: null } };
  const signIns = new Map(); // tool + its account folder → what its own status command last answered

  const keepClaude = (info, at, source, home) => {
    if (!info) return false;
    const account = claudeOf(home);
    const claude = account.windows;
    for (const w of info.windows) {
      const had = claude.get(w.id);
      if (!had || at >= had.at) claude.set(w.id, { ...w, at, source });
    }
    account.reached = info.reached;
    return true;
  };
  const fresh = (windows, t) => windows.filter((w) => !(w.resetsAt && w.resetsAt < t));
  const readToken = token || (() => readClaudeToken({ platform, env: process.env, run }));
  const readCursor = cursorToken || ((e) => readCursorToken({ platform, env: e, run, now: now() }));

  /** One paced call to a maker's address; a failure is kept in words, the last good figure stays. */
  async function ask(id, force, call) {
    const t = now();
    if (t - asked[id].at < (force ? ASK_FRESH : ASK_EVERY)) return;
    asked[id] = { at: t, error: null };
    try {
      await call();
    } catch (err) {
      asked[id] = { at: t, error: err?.message || 'It could not be asked.' };
    }
  }
  const askClaude = (force) =>
    ask('claude', force, async () => {
      const got = await readToken(); // (never kept beyond this call, never logged)
      const info = claudeUsageAnswerOf(await askAnthropic({ token: got, fetch }));
      if (!info) throw new Error('Anthropic’s answer named no window.');
      keepClaude(info, now(), 'anthropic');
    });
  const askCursorSite = (force, e) =>
    ask('cursor', force, async () => {
      const { token: got, subject } = await readCursor(e); // (the same: read, used, let go)
      const origin = e.ORKOSI_DESKTOP_CURSOR_ORIGIN || process.env.ORKOSI_DESKTOP_CURSOR_ORIGIN || null;
      const info = cursorAnswerOf(await askCursor({ token: got, subject, fetch, origin }));
      if (!info) throw new Error('Cursor’s answer named no plan use.');
      cursorSite = { info, at: now() };
    });
  const askOf = (id, on) => ({ ...ASKS[id], on, error: on ? asked[id].error : null, keychain: platform === 'darwin' });

  /**
   * The sign-in of a tool as the tool itself answers (plan-auth.js: no model call), kept per account at the pace
   * of a plan; a refresh asks again. Only a verified subscription sign-in counts, never an API key.
   */
  function signedInOf(tool, file, e, home, force) {
    if (!file) return Promise.resolve(NO_SIGN_IN);
    const key = `${tool}\n${home || ''}`;
    const had = signIns.get(key) || { at: null, value: NO_SIGN_IN, probe: null };
    signIns.set(key, had);
    if (!force && had.at != null && now() - had.at < PLAN_EVERY) return Promise.resolve(had.value);
    if (!had.probe)
      had.probe = Promise.resolve()
        .then(() => signIn(tool, file, e, home || os.homedir()))
        .then(
          (got) => ({ signedIn: got?.method === 'account', plan: got?.method === 'account' ? planName(got.plan) : null }),
          () => NO_SIGN_IN,
        )
        .then((value) => {
          had.at = now();
          had.value = value;
          had.probe = null;
          return value;
        });
    return had.probe;
  }

  function cursorPlan(file, force) {
    const t = now();
    if (!file || t - cursor.at < (force ? ASK_FRESH : PLAN_EVERY)) return Promise.resolve(cursor.plan);
    cursor = { plan: cursor.plan, at: t };
    return new Promise((resolve) => {
      run(file, ['about'], { timeout: 15000, maxBuffer: 1024 * 1024, env: { ...process.env, NO_COLOR: '1' } }, (err, stdout) => {
        const plan = err ? null : planOfAbout(stdout);
        if (plan) cursor = { plan, at: t };
        resolve(cursor.plan);
      });
    });
  }

  const row = (id, more) => ({
    tool: id,
    name: agentById(id)?.name || id,
    plan: null,
    signedIn: false,
    windows: [],
    credits: null,
    readAt: null,
    source: null,
    why: null,
    ...more,
  });

  return {
    resetClaudeLogin(home) {
      claudeAccounts.delete(home || '');
      signIns.delete(`claude\n${home || ''}`);
      if (home) return;
      asked.claude = { at: 0, error: null };
    },
    /** Claude Code's `rate_limit_event`, heard on the stream of a chat of this app. */
    heard(info, at = now(), home) {
      return keepClaude(claudeEventOf(info), at, 'claude', home);
    },
    /** What Claude Code gave the status line of a terminal started here. */
    heardStatusLine(json, at = now(), home) {
      return keepClaude(claudeStatusLineOf(json), at, 'claude', home);
    },
    /**
     * @param {{ fresh?: boolean }} [input] `fresh`: the person pressed refresh (a network address is still paced)
     * @returns {Promise<{ at: number, tools: any[] }>} one row per coding tool found on this computer, or with a
     *   record of its own, in the order the app lists the tools
     */
    async read({ fresh: force = false } = {}) {
      const e = await env();
      const paths = await searchPath();
      const t = now();
      const found = Object.fromEntries(TOOLS.map((id) => [id, which(agentById(id).bin, paths)]));
      const tools = [];

      // Claude Code: what it reported here, and Anthropic's own answer when the person turned that on
      const home = e.ORKOSI_ACCOUNT_CLAUDE;
      const account = claudeOf(home);
      const claude = account.windows;
      // The optional keychain query is for the computer's default sign-in only.
      const askC = !home && store.get(ASKS.claude.setting) === true;
      if (askC && found.claude) await askClaude(force);
      // the three sign-ins are asked together: each is the tool's own status command, none a model call
      const [claudeIn, codexIn, cursorIn] = await Promise.all([
        signedInOf('claude', found.claude, home ? require('./plan-auth').profileEnv(e, { dir: home }) : e, home, force),
        signedInOf('codex', found.codex, e, e.ORKOSI_ACCOUNT_CODEX, force),
        signedInOf('cursor', found.cursor, e, null, force),
      ]);
      const kept = fresh([...claude.values()], t).sort((a, b) => (a.id === 'five_hour' ? -1 : b.id === 'five_hour' ? 1 : 0));
      if (found.claude || claude.size) {
        const readAt = kept.length ? Math.max(...kept.map((w) => w.at)) : null;
        tools.push(
          row('claude', {
            plan: claudeIn.plan,
            signedIn: claudeIn.signedIn,
            windows: kept.map((w) => ({
              id: w.id,
              name: w.name,
              minutes: w.minutes,
              used: w.used,
              resetsAt: w.resetsAt,
              reached: w.reached,
            })),
            readAt,
            source: kept.some((w) => w.source === 'anthropic') ? 'anthropic' : kept.length ? 'claude' : null,
            reached: account.reached && kept.some((w) => w.reached),
            why: kept.length
              ? null
              : claude.size
                ? WHY.expired('Claude Code')
                : claudeIn.signedIn
                  ? WHY.signedIn('Claude', WHY.claude)
                  : WHY.claude,
            ask: home ? null : askOf('claude', askC),
          }),
        );
      }

      // Codex: its own session record, also when the program is not on the path (it may run inside another app)
      const codex = readCodexRecord({ home: codexHome(e), now: t });
      if (found.codex || codex) {
        const windows = codex ? fresh(codex.info.windows, t) : [];
        tools.push(
          row('codex', {
            plan: codex?.info.plan || null,
            signedIn: codexIn.signedIn,
            windows,
            credits: codex?.info.credits || null,
            readAt: codex ? codex.at : null,
            source: windows.length ? 'codex' : null,
            reached: Boolean(codex?.info.reached) && windows.some((w) => w.reached),
            why: windows.length ? null : codex ? WHY.expired('Codex') : codexIn.signedIn ? WHY.signedIn('ChatGPT', WHY.codex) : WHY.codex,
          }),
        );
      }

      // Cursor Agent: its plan from its own command; its use only from Cursor's site, behind the switch
      if (found.cursor) {
        const askS = store.get(ASKS.cursor.setting) === true;
        if (askS) await askCursorSite(force, e);
        const site = askS ? cursorSite : { info: null, at: 0 };
        const windows = site.info ? fresh(site.info.windows, t) : [];
        const plan = site.info?.plan || cursorIn.plan || (await cursorPlan(found.cursor, force));
        const cursorWhy = plan ? WHY.cursor : WHY['cursor-no-plan'];
        tools.push(
          row('cursor', {
            plan,
            signedIn: cursorIn.signedIn,
            windows,
            readAt: windows.length || site.info?.unlimited ? site.at : null,
            source: windows.length ? 'cursor-site' : null,
            reached: Boolean(site.info?.reached),
            why: windows.length
              ? null
              : site.info?.unlimited
                ? 'Cursor says this plan has no limit.'
                : site.info
                  ? WHY.expired('Cursor')
                  : cursorIn.signedIn
                    ? WHY.signedIn('Cursor', cursorWhy)
                    : cursorWhy,
            ask: askOf('cursor', askS),
          }),
        );
      }
      if (found.gemini) tools.push(row('gemini', { why: WHY.gemini }));
      if (found.opencode) tools.push(row('opencode', { why: WHY.opencode }));
      return { at: t, tools };
    },
  };
}

module.exports = {
  createLimits,
  codexRecordOf,
  readCodexRecord,
  claudeEventOf,
  claudeStatusLineOf,
  claudeUsageAnswerOf,
  cursorAnswerOf,
  planOfAbout,
  planName,
  windowName,
  momentOf,
  ASKS,
  WHY,
};
