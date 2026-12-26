'use strict';

/**
 * model-choice.test.js — the rules of the model picker (renderer/model-choice.js), without React: the words of the
 * button, a search across every tool's models, and what choosing a model honestly does to a conversation.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/model-choice.js');

const claude = {
  id: 'claude',
  name: 'Claude Code',
  models: [
    { value: 'default', name: 'Default (recommended)', about: 'Opus 5.6', efforts: ['low', 'medium', 'high'], fast: false },
    {
      value: 'fable',
      name: 'Fable 5.2',
      about: 'For your toughest challenges',
      efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
      fast: true,
    },
  ],
};
const codex = {
  id: 'codex',
  name: 'Codex',
  models: [
    { value: 'gpt-6.3-astra', name: 'GPT-6.3-Astra', about: 'Our most capable model.', efforts: ['low', 'medium', 'high'], fast: true },
  ],
};
const gemini = { id: 'gemini', name: 'Gemini CLI', models: [], current: 'gemini-2.5-pro' };

test('the button names the model as the tool lists it, with its level; a tool that lists nothing shows what it is set to', async () => {
  const { buttonWords, levelWords } = await load();
  assert.deepEqual(buttonWords({ tool: claude, value: 'fable', effort: 'high' }), { name: 'Fable 5.2', level: 'High', chosen: true });
  assert.deepEqual(buttonWords({ tool: claude, value: null, effort: 'xhigh' }), { name: 'Claude Code', level: '', chosen: false });
  assert.deepEqual(buttonWords({ tool: codex, value: 'gpt-6.9-unknown', effort: null }), {
    name: 'gpt-6.9-unknown',
    level: '',
    chosen: true,
  });
  assert.deepEqual(buttonWords({ tool: gemini, value: null, effort: null, current: 'gemini-2.5-pro' }), {
    name: 'gemini-2.5-pro',
    level: '',
    chosen: true,
  });
  assert.equal(levelWords('xhigh'), 'Extra high');
  assert.equal(levelWords(null), 'Auto');
  assert.equal(levelWords('odd'), 'Odd');
});

test('a search runs across every tool’s models; no result is no result', async () => {
  const { searchModels } = await load();
  const found = searchModels([claude, codex, gemini], 'astra');
  assert.deepEqual(
    found.map((f) => [f.tool.id, f.model.value]),
    [['codex', 'gpt-6.3-astra']],
  );
  assert.deepEqual(
    searchModels([claude, codex], 'tough').map((f) => f.model.value),
    ['fable'],
    'the words about a model count',
  );
  assert.deepEqual(
    searchModels([claude, codex], 'codex').map((f) => f.model.value),
    ['gpt-6.3-astra'],
    'the name of the tool counts',
  );
  assert.deepEqual(searchModels([claude, codex], 'zzz'), []);
  assert.deepEqual(searchModels([claude, codex], '  '), []);
});

test('what choosing does: the same tool takes it the way it allows; another tool never takes over a conversation', async () => {
  const { choiceEffect, effectWords } = await load();
  const direct = { agent: 'claude', direct: true, hasMessages: true, running: true, working: false };
  assert.deepEqual(choiceEffect(direct, { tool: 'claude' }), { kind: 'next-message' });
  assert.deepEqual(choiceEffect({ ...direct, hasMessages: false }, { tool: 'claude' }), { kind: 'next-message' });
  assert.deepEqual(choiceEffect(direct, { tool: 'codex' }), { kind: 'other-tool' });
  assert.deepEqual(
    choiceEffect({ ...direct, hasMessages: false }, { tool: 'codex' }),
    { kind: 'start' },
    'nothing said yet: that tool starts instead',
  );
  const codexTerm = { agent: 'codex', direct: false, hasMessages: true, running: true, working: false };
  assert.deepEqual(choiceEffect(codexTerm, { tool: 'codex' }), { kind: 'typed' }, 'Codex takes /model typed into its terminal');
  assert.deepEqual(choiceEffect({ ...codexTerm, working: true }, { tool: 'codex' }), { kind: 'wait' });
  assert.deepEqual(choiceEffect({ ...codexTerm, running: false }, { tool: 'codex' }), { kind: 'next-conversation' });
  const cursorTerm = { agent: 'cursor', direct: false, hasMessages: true, running: true, working: false };
  assert.deepEqual(
    choiceEffect(cursorTerm, { tool: 'cursor' }),
    { kind: 'next-conversation' },
    'Cursor Agent takes a model only at its start',
  );
  assert.deepEqual(choiceEffect(cursorTerm, { tool: 'claude' }), { kind: 'other-tool' });
  assert.deepEqual(choiceEffect({ agent: null, direct: false, hasMessages: false, running: false, working: false }, { tool: 'claude' }), {
    kind: 'start',
  });

  const words = (kind, more = {}) =>
    effectWords({ kind }, { toolName: 'Cursor Agent', pickedToolName: 'Codex', modelName: 'GPT-6.3-Astra', ...more });
  assert.deepEqual(words('next-message', { toolName: 'Claude Code' }), {
    words: 'Claude Code answers with GPT-6.3-Astra from your next message.',
    action: null,
  });
  assert.deepEqual(words('typed', { toolName: 'Codex' }), {
    words: "Typed into Codex's terminal: it answers with GPT-6.3-Astra from your next message.",
    action: null,
  });
  assert.equal(words('wait', { toolName: 'Codex' }).action, null);
  assert.deepEqual(words('next-conversation', { currentName: 'Codex 5.3' }), {
    words:
      'Cursor Agent takes a model only when it starts: this conversation keeps Codex 5.3. Your next conversation here starts with GPT-6.3-Astra.',
    action: 'new-conversation',
  });
  assert.deepEqual(words('other-tool'), { words: 'Codex cannot take over this conversation.', action: 'new-conversation' });
  assert.deepEqual(words('start'), { words: 'Codex starts with GPT-6.3-Astra on your first message.', action: null });
});
