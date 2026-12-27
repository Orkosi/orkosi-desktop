'use strict';

/**
 * tool-models.test.js — the models each coding tool offers, read from records in the shapes the real tools give
 * (main/tool-models.js): Claude Code's `initialize` answer (read from Claude Code 2.1.358), Codex's app-server
 * `model/list` and its `models_cache.json` (read from Codex 0.180.0), Cursor Agent's `--list-models` lines (read
 * from Cursor Agent 2026.12.23), Gemini CLI's and opencode's settings (their documentation); the typed Codex line;
 * and what each tool is started with when a model was chosen (main/agents.js).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  claudeModels,
  codexModels,
  cursorModels,
  cursorModelId,
  opencodeCurrent,
  geminiCurrent,
  codexModelLine,
  listModels,
  codexDefault,
} = require('../src/main/tool-models');
const { launchOf } = require('../src/main/agents');

const CLAUDE_INIT = {
  commands: [],
  models: [
    {
      value: 'default',
      resolvedModel: 'claude-opus-5-6',
      displayName: 'Default (recommended)',
      description: 'Opus 5.6 · For complex work and everyday tasks',
      supportsEffort: true,
      supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'],
      supportsAdaptiveThinking: true,
    },
    {
      value: 'fable',
      resolvedModel: 'claude-fable-5-2',
      displayName: 'Fable 5.2',
      description: 'For your toughest challenges',
      supportsEffort: true,
      supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'],
      supportsFastMode: true,
    },
    {
      value: 'claude-haiku-4-5-20251001',
      displayName: 'Haiku 4.5',
      description: '',
      overflow: true,
      supportsEffort: false,
      supportedEffortLevels: [],
    },
    { value: 'bad value; rm -rf', displayName: 'Nope' },
  ],
  fast_mode_state: 'off',
  fast_mode_disabled_reason: 'sdk_opt_in_required',
  current_permission_mode: 'default',
};

test('Claude Code: its initialize answer gives the models, their levels, and whether fast can be turned on from here', () => {
  const got = claudeModels(CLAUDE_INIT);
  assert.deepEqual(
    got.models.map((m) => [m.value, m.name, m.efforts.join('/'), m.fast]),
    [
      ['default', 'Default (recommended)', 'low/medium/high/xhigh/max', false],
      ['fable', 'Fable 5.2', 'low/medium/high/xhigh/max', true],
      ['claude-haiku-4-5-20251001', 'Haiku 4.5', '', false],
    ],
    'a value that is not a plain name is left out',
  );
  // the real tool says fast needs an opt-in over this channel: no switch is offered, and the reason is kept
  assert.deepEqual(got.fast, { available: false, reason: 'sdk_opt_in_required' });
  const open = claudeModels({ ...CLAUDE_INIT, fast_mode_disabled_reason: undefined });
  assert.deepEqual(open.fast, { available: true, reason: null });
  assert.deepEqual(claudeModels({}).models, []);
});

const CODEX_LIST = {
  data: [
    {
      id: 'gpt-6.3-astra',
      model: 'gpt-6.3-astra',
      displayName: 'GPT-6.3-Astra',
      description: 'Our most capable and intuitive model.',
      hidden: false,
      supportedReasoningEfforts: [
        { reasoningEffort: 'low', description: 'Fast responses with lighter reasoning' },
        { reasoningEffort: 'medium', description: 'Balances speed and reasoning depth for everyday tasks' },
        { reasoningEffort: 'high', description: 'Greater reasoning depth for complex problems' },
        { reasoningEffort: 'xhigh', description: 'Extra high reasoning depth for complex problems' },
        { reasoningEffort: 'max', description: 'Maximum reasoning depth for the hardest problems' },
        { reasoningEffort: 'ultra', description: 'Maximum reasoning with automatic task delegation' },
        { reasoningEffort: 'persistent', description: 'Keep working on long-running tasks' },
      ],
      defaultReasoningEffort: 'medium',
      isDefault: true,
    },
    {
      id: 'gpt-6-luna',
      model: 'gpt-6-luna',
      displayName: 'GPT-6-Luna',
      hidden: false,
      supportedReasoningEfforts: [{ reasoningEffort: 'low' }],
    },
    { id: 'codex-auto-review', model: 'codex-auto-review', displayName: 'Codex Auto Review', hidden: true, supportedReasoningEfforts: [] },
  ],
  nextCursor: null,
};
const CODEX_CACHE = {
  fetched_at: '2026-12-26T19:25:31.430133Z',
  client_version: '0.180.0',
  models: [
    {
      slug: 'gpt-6.3-astra',
      display_name: 'GPT-6.3-Astra',
      description: 'Our most capable and intuitive model.',
      default_reasoning_level: 'medium',
      supported_reasoning_levels: [
        { effort: 'low', description: 'Fast responses with lighter reasoning' },
        { effort: 'medium', description: 'Balances speed and reasoning depth for everyday tasks' },
        { effort: 'high', description: 'Greater reasoning depth for complex problems' },
      ],
      visibility: 'list',
      priority: 1,
      additional_speed_tiers: ['fast'],
    },
    { slug: 'gpt-reserve', display_name: 'GPT-Reserve', supported_reasoning_levels: [{ effort: 'low' }], visibility: 'hide', priority: 4 },
    {
      slug: 'gpt-6-luna',
      display_name: 'GPT-6-Luna',
      supported_reasoning_levels: [{ effort: 'low' }, { effort: 'medium' }],
      visibility: 'list',
      priority: 9,
    },
  ],
};

test('Codex: its app-server model/list and its own models cache give the same models, with levels and the fast tier', () => {
  const live = codexModels(CODEX_LIST);
  assert.deepEqual(
    live.map((m) => [m.value, m.name, m.efforts.join('/'), m.defaultEffort, m.fast]),
    [
      ['gpt-6.3-astra', 'GPT-6.3-Astra', 'low/medium/high/xhigh/max/ultra/persistent', 'medium', false],
      ['gpt-6-luna', 'GPT-6-Luna', 'low', null, false],
    ],
    'a hidden model is left out; the live list names no speed tier',
  );
  assert.equal(live[0].about, 'Our most capable and intuitive model.');
  const cached = codexModels(CODEX_CACHE);
  assert.deepEqual(
    cached.map((m) => [m.value, m.efforts.join('/'), m.fast]),
    [
      ['gpt-6.3-astra', 'low/medium/high', true],
      ['gpt-6-luna', 'low/medium', false],
    ],
    'a model the cache hides is left out; the cache names the fast tier',
  );
  assert.deepEqual(codexModels(null), []);
  assert.deepEqual(codexModels({ data: [{ id: 'x y', displayName: 'bad' }] }), []);
  // what it starts with when none is chosen: the row it marks as the default
  assert.equal(codexDefault(CODEX_LIST), 'gpt-6.3-astra');
  assert.equal(codexDefault(CODEX_CACHE), null);
  assert.equal(codexDefault(null), null);
});

const CURSOR_LINES = `Available models

auto - Auto (current, default)
gpt-5.3-codex-low - Codex 5.3 Low
gpt-5.3-codex-low-fast - Codex 5.3 Low Fast
gpt-5.3-codex - Codex 5.3
gpt-5.3-codex-fast - Codex 5.3 Fast
gpt-5.3-codex-high - Codex 5.3 High
gpt-5.3-codex-high-fast - Codex 5.3 High Fast
gpt-5.3-codex-xhigh - Codex 5.3 Extra High
gpt-5.3-codex-xhigh-fast - Codex 5.3 Extra High Fast
gpt-5.2 - GPT-5.2
composer-2.5 - Composer 2.5
grok-4.7-low - Grok 4.7 Low
grok-4.7-low-fast - Grok 4.7 Low Fast\u200b\u200b
grok-4.7-medium - Grok 4.7 Medium
grok-4.7-high - Grok 4.7 High
`;

test('Cursor Agent: the lines of --list-models fold into models with levels and a fast mode, and back into its own ids', () => {
  const got = cursorModels(CURSOR_LINES);
  assert.equal(got.current, 'auto');
  assert.deepEqual(
    got.models.map((m) => [m.value, m.name, m.efforts.join('/'), m.fast]),
    [
      ['auto', 'Auto', '', false],
      ['gpt-5.3-codex', 'Codex 5.3', 'low/high/xhigh', true],
      ['gpt-5.2', 'GPT-5.2', '', false],
      ['composer-2.5', 'Composer 2.5', '', false],
      ['grok-4.7', 'Grok 4.7', 'low/medium/high', true],
    ],
  );
  const codex = got.models[1];
  assert.equal(cursorModelId(codex, null, false), 'gpt-5.3-codex');
  assert.equal(cursorModelId(codex, 'high', false), 'gpt-5.3-codex-high');
  assert.equal(cursorModelId(codex, 'high', true), 'gpt-5.3-codex-high-fast');
  assert.equal(cursorModelId(codex, 'xhigh', true), 'gpt-5.3-codex-xhigh-fast');
  assert.equal(cursorModelId(codex, 'medium', true), 'gpt-5.3-codex-fast', 'a level it does not list: the nearest id it has');
  const grok = got.models[4];
  assert.equal(cursorModelId(grok, 'medium', true), 'grok-4.7-medium', 'no fast twin at that level: the plain one');
  assert.equal(cursorModelId(got.models[0], 'high', true), 'auto');
  assert.deepEqual(cursorModels('').models, []);
  assert.deepEqual(cursorModels('Not signed in. Run cursor-agent login.').models, []);
});

test('Gemini CLI and opencode name the model they are set to in their own settings; nothing else is listed', () => {
  assert.equal(geminiCurrent({ model: { name: 'gemini-2.5-pro' } }), 'gemini-2.5-pro');
  assert.equal(geminiCurrent({ model: 'flash' }), 'flash');
  assert.equal(geminiCurrent({}), null);
  assert.equal(geminiCurrent({ model: { name: 'bad name' } }), null);
  assert.equal(opencodeCurrent({ model: 'anthropic/claude-sonnet-5-5' }), 'anthropic/claude-sonnet-5-5');
  assert.equal(opencodeCurrent({ model: 'openai/gpt-6.1-sol#high' }), 'openai/gpt-6.1-sol', 'the variant is left off');
  assert.equal(opencodeCurrent({ model: 'no-provider' }), null);
  assert.equal(opencodeCurrent(null), null);
});

test('the line typed into Codex’s terminal to change its model is its own /model, and never anything unsafe', () => {
  assert.equal(codexModelLine({ model: 'gpt-6.2-sol', effort: 'high' }), '/model gpt-6.2-sol --reasoning=high');
  assert.equal(codexModelLine({ model: 'gpt-6.2-sol', effort: null, fast: true }), '/model gpt-6.2-sol --speed=fast');
  assert.equal(codexModelLine({ effort: 'low' }), '/model --reasoning=low');
  assert.equal(codexModelLine({}), null);
  assert.equal(codexModelLine({ model: 'x; rm -rf ~' }), null);
  assert.equal(codexModelLine({ model: 'gpt-6.2-sol', effort: 'HIGH!' }), null);
});

test('a tool that can list nothing says so, with the model it is set to when its settings name one', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-tool-models-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ model: { name: 'gemini-2.5-flash' } }));
  const gemini = await listModels({ tool: 'gemini', file: '/bin/gemini', env: {}, homes: { gemini: dir } });
  assert.deepEqual(gemini, {
    models: [],
    source: 'none',
    current: 'gemini-2.5-flash',
    fast: { available: false, reason: null },
    line: 'Gemini CLI lists its models in its own window (/model).',
  });
  const none = await listModels({ tool: 'grok', file: '/bin/grok', env: {} });
  assert.equal(none.source, 'none');
  assert.match(none.line, /its own window/);
  const missing = await listModels({ tool: 'claude', file: null, env: {} });
  assert.equal(missing.line, 'This tool is not installed on this computer.');
  // Codex without its program answering: the cache it keeps itself
  fs.writeFileSync(path.join(dir, 'models_cache.json'), JSON.stringify(CODEX_CACHE));
  const codex = await listModels({ tool: 'codex', file: path.join(dir, 'no-such-codex'), env: {}, homes: { codex: dir } });
  assert.equal(codex.source, 'file');
  assert.deepEqual(
    codex.models.map((m) => m.value),
    ['gpt-6.3-astra', 'gpt-6-luna'],
  );
  assert.equal(codex.fast.available, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a chosen model and level reach each tool the way it takes them at its start; a continued conversation gets none', () => {
  const args = (id, ctx) => launchOf(id, { file: `/bin/${id}`, first: false, ...ctx }).args;
  assert.deepEqual(args('codex', { model: 'gpt-6.2-sol', effort: 'high', fast: true }), [
    '-m',
    'gpt-6.2-sol',
    '-c',
    'model_reasoning_effort=high',
    '-c',
    'service_tier="fast"',
  ]);
  assert.deepEqual(args('codex', { model: 'gpt-6.2-sol' }), ['-m', 'gpt-6.2-sol']);
  assert.deepEqual(args('gemini', { model: 'gemini-2.5-flash', effort: 'high' }), ['-m', 'gemini-2.5-flash'], 'Gemini CLI takes no level');
  assert.deepEqual(args('cursor', { model: 'gpt-5.3-codex-high-fast' }), ['--model', 'gpt-5.3-codex-high-fast']);
  assert.deepEqual(args('opencode', { model: 'anthropic/claude-sonnet-5-5' }), ['--model', 'anthropic/claude-sonnet-5-5']);
  assert.deepEqual(args('codex', { model: 'x; rm -rf ~', effort: 'HIGH' }), [], 'nothing unsafe is passed on');
  assert.deepEqual(args('codex', { model: 'gpt-6.2-sol', resume: true }), ['resume', '--last'], 'a continued conversation keeps its model');
  assert.deepEqual(args('codex', {}), []);
});

test('model discovery can initialize an npm launcher in a path with spaces without sending a chat', async (t) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const { writeDirectTool, directNotes } = await import('./e2e/direct-tool.mjs');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi model tools '));
  t.after(() => fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const bin = path.join(temp, 'bin');
  writeDirectTool(bin);
  const file = path.join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude');
  const result = await listModels({ tool: 'claude', file, env: process.env });
  assert.equal(result.source, 'tool');
  assert.deepEqual(
    result.models.map((m) => m.value),
    ['default', 'stand-in-small'],
  );
  assert.ok(directNotes(bin).starts[0].args.includes('{"disableAllHooks":true}'));
  assert.ok(!directNotes(bin).asked.some((m) => m.type === 'user'));
});
