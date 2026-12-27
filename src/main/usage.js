'use strict';

/**
 * usage.js — how much the coding tools were used on this computer, day by day, as their own files record it.
 *
 *   - Claude Code writes, with every answer, how many tokens it took: sent, written to its cache, read from its
 *     cache, and answered, with the model. An answer is written in several records that repeat the same count, so
 *     each answer is counted once, by its own id. The conversations of the tools it started itself count too.
 *   - Codex writes a running total of its session; what was added between two totals is what that moment used.
 *
 * These are counts, not money: what a count costs is between the person and whoever they have the tool from, so
 * the app shows no price. Nothing is kept on disk; a file that did not change is not read a second time while the
 * app is open.
 */

const { codexReport, safeModel } = require('./provider-report');
const fs = require('node:fs');
const path = require('node:path');
const { eachLine } = require('./lines');
const { claudeHome, codexHome, codexDays, jsonlOf } = require('./sessions');

const KINDS = ['input', 'output', 'cacheWrite', 'cacheRead'];
const n = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const none = () => ({ answers: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0 });
const add = (to, more) => {
  to.answers += more.answers;
  for (const k of KINDS) to[k] += more[k];
  return to;
};

/** The day of a moment on this computer's clock, as YYYY-MM-DD; null when it is no moment. */
function dayOf(stamp) {
  const d = new Date(stamp);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * What one of Claude Code's conversation files says was used.
 * @returns {Promise<{ rows: { day: string, model: string, answers: number, input: number, output: number, cacheWrite: number, cacheRead: number }[],
 *   each: { id: string|null, day: string, model: string, answers: number, input: number, output: number, cacheWrite: number, cacheRead: number }[],
 *   partial: boolean }>}  `rows`: by day and model; `each`: answer by answer, with the answer's own id (null when it has none)
 */
async function claudeUse(file, opts = {}) {
  const answers = new Map(); // the answer's own id → its last count
  let unnamed = 0;
  const { partial } = await eachLine(
    file,
    (line) => {
      if (!line.includes('"usage"')) return;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        return;
      }
      const u = r?.message?.usage;
      const day = dayOf(r?.timestamp);
      if (r?.type !== 'assistant' || !u || typeof u !== 'object' || !day) return;
      if (
        ![u.input_tokens, u.output_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens].some(
          (v) => Number.isSafeInteger(v) && v >= 0,
        )
      )
        return;
      const named = typeof r.message.id === 'string' && r.message.id ? r.message.id : null;
      const id = named || `unnamed-${(unnamed += 1)}`;
      const model = safeModel(r.message.model) || 'unknown';
      if (r.message.model === '<synthetic>') return; // a line the tool wrote itself, not an answer of a model
      answers.set(id, {
        id: named,
        day,
        model,
        answers: 1,
        input: n(u.input_tokens),
        output: n(u.output_tokens),
        cacheWrite: n(u.cache_creation_input_tokens),
        cacheRead: n(u.cache_read_input_tokens),
      });
    },
    opts,
  );
  const each = [...answers.values()];
  return { rows: sum(each), each, partial };
}

/** What one of Codex's session files says was used: the steps of its running total. */
async function codexUse(file, opts = {}) {
  const rows = [];
  let model = 'unknown';
  let before = null;
  let report = null;
  const { partial } = await eachLine(
    file,
    (line) => {
      const isCount = line.includes('token_count');
      if (!isCount && !line.includes('turn_context')) return;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        return;
      }
      const p = r?.payload;
      if (!p || typeof p !== 'object') return;
      if (r.type === 'turn_context') model = safeModel(p.model) || 'unknown';
      const snapshot = codexReport(r);
      if (snapshot && (!report || snapshot.at >= report.at)) report = snapshot;
      const total = p.type === 'token_count' ? p.info?.total_token_usage : null;
      const day = dayOf(r.timestamp);
      if (!total || typeof total !== 'object' || !day) return;
      const now = { input: n(total.input_tokens), cached: n(total.cached_input_tokens), output: n(total.output_tokens) };
      const was = before || { input: 0, cached: 0, output: 0 };
      before = now;
      // a total that went down is a new count (the session was continued): taken as it is
      const step = (k) => (now[k] >= was[k] ? now[k] - was[k] : now[k]);
      const cached = step('cached');
      const input = Math.max(0, step('input') - cached); // Codex counts what it read from its cache in "input"
      const output = step('output');
      if (input + cached + output > 0) rows.push({ day, model, answers: 1, input, output, cacheWrite: 0, cacheRead: cached });
    },
    opts,
  );
  return { rows: sum(rows), partial, report };
}

/** One row per day and model. */
function sum(rows) {
  const by = new Map();
  for (const row of rows) {
    const key = `${row.day}\n${row.model}`;
    if (!by.has(key)) by.set(key, { day: row.day, model: row.model, ...none() });
    add(by.get(key), row);
  }
  return [...by.values()];
}

/** The folders of one folder; [] when it cannot be read. */
const foldersOf = (dir) => {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
};

/** Every conversation file a tool changed since `since`: { tool, file, at, size }. */
function usageFiles({ env = process.env, since, now = Date.now() }) {
  const out = [];
  for (const project of foldersOf(path.join(claudeHome(env), 'projects'))) {
    const mine = jsonlOf(project);
    // the conversations of the tools one of its sessions started: <project>/<session>/subagents/*.jsonl
    const started = foldersOf(project).flatMap((session) => jsonlOf(path.join(session, 'subagents')));
    for (const f of [...mine, ...started]) if (f.at >= since) out.push({ tool: 'claude', ...f });
  }
  const days = Math.ceil((now - since) / 86400000) + 1;
  for (const dir of codexDays(codexHome(env), now, days)) {
    for (const f of jsonlOf(dir, (name) => name.startsWith('rollout-'))) if (f.at >= since) out.push({ tool: 'codex', ...f });
  }
  return out.sort((a, b) => b.at - a.at);
}

/**
 * @param {{ env?: () => NodeJS.ProcessEnv | Promise<NodeJS.ProcessEnv>, now?: () => number }} [deps]
 */
function createUsage({ env = () => process.env, now = () => Date.now() } = {}) {
  const read = new Map(); // file → { at, size, rows, each }: a file that did not change is not read again

  return {
    /**
     * @param {{ days?: number, budgetMs?: number }} [input]
     * @returns {Promise<{ since: string, days: { day: string, tools: Record<string, ReturnType<typeof none>> }[],
     *   models: ({ tool: string, model: string } & ReturnType<typeof none>)[], total: Record<string, ReturnType<typeof none>>,
     *   files: number, partial: boolean }>} days newest first, only those with use; models by how much they answered
     */
    async read({ days = 30, budgetMs = 8000 } = {}) {
      const span = Math.min(90, Math.max(1, Math.round(days)));
      const today = new Date(now());
      const first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (span - 1));
      const since = dayOf(first);
      const until = Date.now() + budgetMs;
      const files = usageFiles({ env: await env(), since: first.getTime(), now: now() });
      const byDay = new Map();
      const byModel = new Map();
      const total = {};
      let partial = false;
      let looked = 0;
      let codex = null;
      // an answer is counted once: a conversation continued or branched into a new file carries its earlier answers along
      const counted = new Set();
      for (const f of files) {
        let known = read.get(f.file);
        if (!known || known.at !== f.at || known.size !== f.size) {
          if (Date.now() > until) {
            partial = true;
            continue;
          }
          const got = await (f.tool === 'codex' ? codexUse : claudeUse)(f.file, { until });
          if (got.partial) {
            partial = true;
            continue; // half a file is not counted: its numbers would be wrong, not merely incomplete
          }
          known = { at: f.at, size: f.size, rows: got.each || got.rows, report: got.report };
          read.set(f.file, known);
        }
        looked += 1;
        if (known.report && known.report.at <= now() && (!codex || known.report.at > codex.at)) codex = known.report;
        for (const row of known.rows) {
          if (row.id) {
            if (counted.has(row.id)) continue;
            counted.add(row.id);
          }
          if (row.day < since) continue;
          if (!byDay.has(row.day)) byDay.set(row.day, {});
          const day = byDay.get(row.day);
          add((day[f.tool] ||= none()), row);
          add((total[f.tool] ||= none()), row);
          const key = `${f.tool}\n${row.model}`;
          if (!byModel.has(key)) byModel.set(key, { tool: f.tool, model: row.model, ...none() });
          add(byModel.get(key), row);
        }
      }
      for (const file of [...read.keys()]) if (!files.some((f) => f.file === file)) read.delete(file);
      return {
        since,
        days: [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, tools]) => ({ day, tools })),
        models: [...byModel.values()].sort((a, b) => b.output - a.output),
        total,
        files: looked,
        codex,
        partial,
      };
    },
  };
}

module.exports = { createUsage, claudeUse, codexUse, usageFiles, dayOf };
