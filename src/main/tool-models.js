'use strict';

/**
 * tool-models.js — the models a person's own coding tool offers, and the levels of effort each takes, read from the
 * tool itself. The app keeps no list of models of its own: each tool is asked the way it answers, and a tool that
 * cannot be asked shows only the model it is set to, with the words "chosen in the tool".
 *
 *   Claude Code   the answer to its `initialize` line when driven without a terminal (direct-chat-lines.js): each
 *                 model with its levels and whether it has a fast mode; also whether fast is open over this channel
 *   Codex         `codex app-server`, request `model/list` (one JSON object a line); else the cache Codex itself
 *                 writes in its home, `models_cache.json`. Both shapes were read from Codex 0.180.0 on a Mac.
 *   Cursor Agent  `cursor-agent --list-models`: one line a model, "id - Name"; the id names the level and whether it
 *                 is the fast one ("gpt-5.3-codex-high-fast"), so the lines are folded into one model with levels
 *   opencode      no list command in its documentation: the model its own configuration names (not run here)
 *   Gemini CLI    no list command: the model named in its own settings file (its documentation; not run here)
 *
 * Everything that reads is a plain function over plain data, so it is tested without a tool; `listModels` runs the
 * commands. No prompt is ever sent to a model here: a list costs nothing.
 */

const fs = require('node:fs');
const path = require('node:path');
// Model discovery also runs CLI tools installed by npm as Windows .cmd launchers.
const spawn = require('cross-spawn');
const { modelsOf, effortOf, short } = require('./direct-chat-lines');

const MOST = 40;
const NAME = /^[\w.[\]:/-]{1,80}$/;
const text = (v) => (typeof v === 'string' ? v.replace(/\u200b/g, '').trim() : '');

/** One model as every screen sees it. */
const model = ({ value, name, about = '', efforts = [], fast = false, defaultEffort = null, ids = null }) => ({
  value,
  name: short(name || value, 60),
  about: short(about, 120),
  efforts: [...new Set(efforts.map(effortOf).filter(Boolean))].slice(0, 8),
  fast: Boolean(fast),
  defaultEffort: effortOf(defaultEffort),
  ...(ids ? { ids } : {}),
});

/**
 * Claude Code: the `initialize` answer. `fast` says whether its fast mode can be turned on from here: the tool
 * itself says when it cannot (`fast_mode_disabled_reason`), and then no switch is drawn.
 * @param {any} answer
 */
function claudeModels(answer) {
  const list = modelsOf(answer?.models).map((m) => {
    const own = (answer.models || []).find((x) => x?.value === m.value) || {};
    return model({ ...m, fast: own.supportsFastMode === true });
  });
  const reason = text(answer?.fast_mode_disabled_reason);
  const state = text(answer?.fast_mode_state);
  return {
    models: list,
    fast: { available: list.some((m) => m.fast) && !reason && state !== 'disabled', reason: reason || null },
  };
}

/**
 * Codex: the `model/list` answer of its app-server (`data`, camelCase) or its own `models_cache.json` (`models`,
 * snake_case). A model the tool hides is left out; a cache lists the fast speed tier per model.
 * @param {any} answer
 */
function codexModels(answer) {
  const rows = Array.isArray(answer?.data)
    ? answer.data
    : Array.isArray(answer?.models)
      ? answer.models
      : Array.isArray(answer)
        ? answer
        : [];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    if (r.hidden === true || (typeof r.visibility === 'string' && r.visibility !== 'list')) continue;
    const value = text(r.id || r.model || r.slug);
    if (!NAME.test(value) || out.some((m) => m.value === value)) continue;
    const levels = Array.isArray(r.supportedReasoningEfforts)
      ? r.supportedReasoningEfforts
      : Array.isArray(r.supported_reasoning_levels)
        ? r.supported_reasoning_levels
        : [];
    const tiers = Array.isArray(r.additional_speed_tiers)
      ? r.additional_speed_tiers
      : Array.isArray(r.additionalSpeedTiers)
        ? r.additionalSpeedTiers
        : [];
    out.push(
      model({
        value,
        name: text(r.displayName || r.display_name) || value,
        about: text(r.description),
        efforts: levels.map((l) => (typeof l === 'string' ? l : text(l?.reasoningEffort || l?.effort))),
        defaultEffort: text(r.defaultReasoningEffort || r.default_reasoning_level) || null,
        fast: tiers.includes('fast'),
      }),
    );
    if (out.length >= MOST) break;
  }
  return out;
}

/** The model Codex starts with when none is chosen: the row its list marks as the default. */
function codexDefault(answer) {
  const rows = Array.isArray(answer?.data) ? answer.data : Array.isArray(answer?.models) ? answer.models : [];
  const row = rows.find((r) => r && (r.isDefault === true || r.is_default === true));
  return row ? text(row.id || row.model || row.slug) || null : null;
}

const CURSOR_LEVEL = /-(low|medium|high|xhigh)(?=(-fast)?$)/;
const LEVEL_WORDS = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra High' };
/**
 * Cursor Agent: the lines of `--list-models`. Ids that differ only by their level and by "-fast" are one model
 * with those levels and a fast mode; `ids` keeps the tool's own id for each (level, fast) pair, `current` the one
 * the tool marks as in use.
 * @param {string} lines
 * @returns {{ models: object[], current: string|null }}
 */
function cursorModels(lines) {
  const by = new Map();
  let current = null;
  for (const raw of String(lines || '').split('\n')) {
    const line = text(raw);
    const m = /^(\S+) - (.+)$/.exec(line);
    if (!m || !NAME.test(m[1])) continue;
    const id = m[1];
    const fast = /-fast$/.test(id);
    const level = CURSOR_LEVEL.exec(id)?.[1] || null;
    const base = id.replace(/-fast$/, '').replace(CURSOR_LEVEL, '');
    const isCurrent = /\(current/.test(m[2]);
    let name = m[2].replace(/\s*\(.*\)\s*$/, '').trim();
    if (fast) name = name.replace(/\s+Fast$/i, '');
    if (level) name = name.replace(new RegExp(`\\s+${LEVEL_WORDS[level]}$`, 'i'), '');
    const had = by.get(base) || { value: base, name, levels: new Set(), fast: false, ids: {}, current: false };
    if (level) had.levels.add(level);
    if (fast) had.fast = true;
    had.ids[`${level || ''}|${fast ? 1 : 0}`] = id;
    if (isCurrent) {
      had.current = true;
      current = base;
    }
    if (name.length < had.name.length) had.name = name;
    by.set(base, had);
  }
  const order = ['low', 'medium', 'high', 'xhigh'];
  const models = [...by.values()]
    .slice(0, MOST)
    .map((m) => model({ value: m.value, name: m.name, efforts: order.filter((l) => m.levels.has(l)), fast: m.fast, ids: m.ids }));
  return { models, current };
}

/** The id Cursor Agent takes for a model at a level, fast or not: the nearest one it listed. */
function cursorModelId(m, effort = null, fast = false) {
  if (!m?.ids) return m?.value || null;
  const ids = m.ids;
  return (
    ids[`${effort || ''}|${fast ? 1 : 0}`] ||
    ids[`${effort || ''}|0`] ||
    ids[`|${fast ? 1 : 0}`] ||
    ids['|0'] ||
    Object.values(ids)[0] ||
    m.value
  );
}

/** opencode: the lines of `opencode models`, "provider/model" each. */
function opencodeModels(lines) {
  const out = [];
  for (const raw of String(lines || '').split('\n')) {
    const line = text(raw);
    const m = /^([\w.-]+)\/([\w.:/-]+)$/.exec(line);
    if (!m || !NAME.test(line) || out.some((x) => x.value === line)) continue;
    out.push(model({ value: line, name: m[2], about: m[1] }));
    if (out.length >= MOST) break;
  }
  return out;
}

/** Gemini CLI: the model its settings file names (`model.name`, or the older plain `model`), else null. */
function geminiCurrent(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const value = text(typeof s.model === 'string' ? s.model : s.model?.name);
  return NAME.test(value) ? value : null;
}

/** opencode: the `model` its configuration names ("provider/model", a "#variant" left off), else null. */
function opencodeCurrent(config) {
  const value = text(config && typeof config === 'object' && typeof config.model === 'string' ? config.model : '').replace(/#.*$/, '');
  return /^[\w.-]+\/[\w.:/-]+$/.test(value) && NAME.test(value) ? value : null;
}

/** A command run for its output, in time or not at all. */
const output = (file, args, env, ms = 20000) =>
  new Promise((resolve) => {
    const child = spawn(file, args, { env, windowsHide: true, timeout: ms, stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    let size = 0;
    child.on('error', () => resolve(''));
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) {
        child.kill();
        resolve('');
      } else chunks.push(chunk);
    });
    child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });

/**
 * One request to a program that speaks JSON lines: the lines to write, and the answer whose id (or request id) is
 * waited for. Ends the program afterwards.
 */
const jsonLines = (file, args, env, lines, isAnswer, ms = 20000) =>
  new Promise((resolve) => {
    let child;
    try {
      child = spawn(file, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch {
      return resolve(null);
    }
    let rest = '';
    let done = false;
    const end = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        child.stdin.end();
      } catch {
        /* gone */
      }
      setTimeout(() => child.kill(), 300).unref?.();
      resolve(value);
    };
    const timer = setTimeout(() => end(null), ms);
    timer.unref?.();
    child.on('error', () => end(null));
    child.on('exit', () => end(null));
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      rest += chunk;
      if (rest.length > 8 * 1024 * 1024) rest = '';
      let at;
      while ((at = rest.indexOf('\n')) >= 0) {
        const line = rest.slice(0, at).trim();
        rest = rest.slice(at + 1);
        if (!line) continue;
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        const answer = isAnswer(m, (next) => child.stdin.write(`${JSON.stringify(next)}\n`));
        if (answer !== undefined) return end(answer);
      }
    });
    for (const line of lines) child.stdin.write(`${JSON.stringify(line)}\n`);
    return undefined;
  });

/** Claude Code's answer to `initialize`, driven as the chat drives it; nothing is asked of a model. */
async function askClaude(file, env) {
  const { argsOf, envOf } = require('./direct-chat-lines');
  const crypto = require('node:crypto');
  const args = argsOf({ sessionId: crypto.randomUUID(), mode: 'ask' });
  return jsonLines(
    file,
    [...args, '--settings', '{"disableAllHooks":true}'],
    envOf(env),
    [{ type: 'control_request', request_id: 'orkosi-models', request: { subtype: 'initialize', hooks: {} } }],
    (m) => (m.type === 'control_response' && m.response?.request_id === 'orkosi-models' ? m.response.response || null : undefined),
  );
}

/** Codex's `model/list`, after its `initialize` (its app-server speaks JSON lines over its standard streams). */
async function askCodex(file, env) {
  return jsonLines(
    file,
    ['app-server'],
    env,
    [{ id: 1, method: 'initialize', params: { clientInfo: { name: 'orkosi-desktop', title: 'Orkosi', version: '0' } } }],
    (m, write) => {
      if (m.id === 1) {
        write({ id: 2, method: 'model/list', params: {} });
        return undefined;
      }
      return m.id === 2 ? m.result || null : undefined;
    },
  );
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * The models of one tool, from the tool. `source` says where they came from: 'tool' (asked now), 'file' (a file the
 * tool itself keeps), 'none' (the tool has no way to list them: `current` is what it is set to, when known).
 * @param {{ tool: string, file: string|null, env: NodeJS.ProcessEnv, homes?: { codex?: string, gemini?: string, opencode?: string } }} o
 * @returns {Promise<{ models: object[], source: 'tool'|'file'|'none', current: string|null,
 *   fast: { available: boolean, reason: string|null }, line: string|null }>}
 */
async function listModels({ tool, file, env, homes = {} }) {
  const none = (line, current = null) => ({ models: [], source: 'none', current, fast: { available: false, reason: null }, line });
  if (!file) return none('This tool is not installed on this computer.');
  if (tool === 'claude') {
    const answer = await askClaude(file, env);
    if (!answer?.models) return none('Claude Code did not say which models it offers.');
    const got = claudeModels(answer);
    // (the one it calls "default" is what it starts with when none is chosen)
    const current = got.models.some((m) => m.value === 'default') ? 'default' : null;
    return { models: got.models, source: 'tool', current, fast: got.fast, line: null };
  }
  if (tool === 'codex') {
    const live = await askCodex(file, env);
    const fromTool = live ? codexModels(live) : [];
    if (fromTool.length) {
      // the live list names no speed tiers; the cache Codex keeps beside it does
      const cached = codexModels(readJson(path.join(homes.codex || '', 'models_cache.json')) || {});
      const models = fromTool.map((m) => ({ ...m, fast: cached.find((c) => c.value === m.value)?.fast || false }));
      return {
        models,
        source: 'tool',
        current: codexDefault(live),
        fast: { available: models.some((m) => m.fast), reason: null },
        line: null,
      };
    }
    const cached = codexModels(readJson(path.join(homes.codex || '', 'models_cache.json')) || {});
    if (cached.length)
      return { models: cached, source: 'file', current: null, fast: { available: cached.some((m) => m.fast), reason: null }, line: null };
    return none('Codex did not say which models it offers. Sign in to it in a terminal, then look again.');
  }
  if (tool === 'cursor') {
    const got = cursorModels(await output(file, ['--list-models'], env));
    if (!got.models.length) return none('Cursor Agent did not list its models. Sign in to it in a terminal, then look again.');
    return {
      models: got.models,
      source: 'tool',
      current: got.current,
      fast: { available: got.models.some((m) => m.fast), reason: null },
      line: null,
    };
  }
  if (tool === 'opencode') {
    // its documentation names no command that lists models: the one its own configuration file sets is shown
    const current = opencodeCurrent(
      readJson(path.join(homes.opencode || '', 'opencode.json')) || readJson(path.join(homes.opencode || '', 'opencode.jsonc')),
    );
    return none('opencode lists its models in its own window (/models).', current);
  }
  if (tool === 'gemini') {
    const current = geminiCurrent(readJson(path.join(homes.gemini || '', 'settings.json')));
    return none('Gemini CLI lists its models in its own window (/model).', current);
  }
  return none('This tool chooses its model in its own window.');
}

/**
 * What is typed into Codex's own terminal to change the model of a running conversation: its inline `/model`
 * (`/model [model] [--reasoning=<level>] [--speed=<tier>]`, its command reference). Null for anything unsafe.
 */
function codexModelLine({ model = null, effort = null, fast = false } = {}) {
  const parts = ['/model'];
  if (model) {
    if (!NAME.test(model)) return null;
    parts.push(model);
  }
  if (effort) {
    if (!effortOf(effort)) return null;
    parts.push(`--reasoning=${effort}`);
  }
  if (fast) parts.push('--speed=fast');
  return parts.length > 1 ? parts.join(' ') : null;
}

module.exports = {
  claudeModels,
  codexModels,
  codexDefault,
  cursorModels,
  cursorModelId,
  opencodeModels,
  opencodeCurrent,
  geminiCurrent,
  codexModelLine,
  listModels,
  askClaude,
  askCodex,
};
