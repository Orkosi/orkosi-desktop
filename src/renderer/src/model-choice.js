/**
 * model-choice.js — the rules of the model picker, without a screen: what the words on the button are, how a
 * search runs across every tool's models, and what choosing a model honestly does to a conversation. A tool is
 * never pretended to change: a model of another tool starts a new conversation, never this one.
 */

export const LEVEL_WORDS = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
  ultra: 'Ultra',
  persistent: 'Persistent',
  minimal: 'Minimal',
};
/** A level of effort in a word; none chosen is the tool's own ("Auto"). */
export const levelWords = (value) => (value ? LEVEL_WORDS[value] || `${value.slice(0, 1).toUpperCase()}${value.slice(1)}` : 'Auto');

/** The model `value` names in the list of `tool`, or null. */
export function modelOf(tool, value) {
  if (!tool || !value) return null;
  return (tool.models || []).find((m) => m.value === value) || null;
}

/**
 * A search across every tool's models: a name or a value that holds the words, in the order of the tools. An
 * empty query is no search.
 * @param {{ id: string, name: string, models?: object[] }[]} tools
 * @param {string} query
 * @returns {{ tool: object, model: object }[]}
 */
export function searchModels(tools, query) {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  const out = [];
  for (const tool of tools) {
    for (const m of tool.models || []) {
      const hay = `${m.name} ${m.value} ${m.about || ''} ${tool.name}`.toLowerCase();
      if (words.every((w) => hay.includes(w))) out.push({ tool, model: m });
    }
  }
  return out;
}

/**
 * What choosing `pick` does to a conversation, in one of a few kinds:
 *   'next-message'       the same tool takes it in this conversation, from the next message (Claude Code, driven directly)
 *   'typed'              the same tool takes it by a line typed into its terminal, at rest (Codex: /model)
 *   'wait'               the same tool would take it, once it has finished
 *   'next-conversation'  the same tool takes a model only when it starts: kept for the next conversation here
 *   'start'              no conversation yet: the box starts that tool with the first message
 *   'other-tool'         another tool cannot take over a conversation that has begun: a new one is offered
 * @param {{ agent: string|null, direct: boolean, hasMessages: boolean, running: boolean, working: boolean }} chat
 * @param {{ tool: string }} pick
 */
export function choiceEffect(chat, pick) {
  if (!chat.agent || !chat.hasMessages) return { kind: pick.tool === chat.agent && chat.direct ? 'next-message' : 'start' };
  if (pick.tool !== chat.agent) return { kind: 'other-tool' };
  if (chat.direct) return { kind: 'next-message' };
  if (chat.agent === 'codex' && chat.running) return { kind: chat.working ? 'wait' : 'typed' };
  return { kind: 'next-conversation' };
}

/**
 * The quiet line under the box after a choice, and the action it offers when this conversation cannot take it.
 * @param {{ kind: string }} effect
 * @param {{ toolName: string, pickedToolName: string, modelName: string, currentName?: string|null }} words
 * @returns {{ words: string, action: null | 'new-conversation' }}
 */
export function effectWords(effect, { toolName, pickedToolName, modelName, currentName = null }) {
  switch (effect.kind) {
    case 'next-message':
      return { words: `${toolName} answers with ${modelName} from your next message.`, action: null };
    case 'typed':
      return { words: `Typed into ${toolName}'s terminal: it answers with ${modelName} from your next message.`, action: null };
    case 'wait':
      return { words: `Wait until ${toolName} has finished, or stop it, then choose the model.`, action: null };
    case 'next-conversation':
      return {
        words: `${toolName} takes a model only when it starts${currentName ? `: this conversation keeps ${currentName}` : ''}. Your next conversation here starts with ${modelName}.`,
        action: 'new-conversation',
      };
    case 'other-tool':
      return { words: `${pickedToolName} cannot take over this conversation.`, action: 'new-conversation' };
    default:
      return { words: `${pickedToolName} starts with ${modelName} on your first message.`, action: null };
  }
}

/**
 * The words of the button: the model's name as the tool lists it (else its value as the tool reported it), the
 * level when one is chosen. A tool that lists nothing and names no model shows only its own name.
 */
export function buttonWords({ tool, value, effort, current = null }) {
  const named = modelOf(tool, value) || modelOf(tool, current);
  const name = named?.name || value || current || '';
  return { name: name || tool?.name || '', level: name && effort ? levelWords(effort) : '', chosen: Boolean(name) };
}
