import { chargedCredits, exactCredits } from './usage-evidence.mjs';
import { ToolIcon } from './ToolIcon.jsx';
import { Icon } from './icons.jsx';

const providers = new Map([
  ['openai', 'codex'],
  ['anthropic', 'claude'],
  ['claude code', 'claude'],
  ['claude', 'claude'],
  ['codex', 'codex'],
  ['cursor', 'cursor'],
  ['google', 'gemini'],
  ['gemini', 'gemini'],
]);
const mark = (name) => providers.get(String(name || '').toLowerCase());
const toolNames = { claude: 'Claude Code', cursor: 'Cursor', codex: 'Codex', gemini: 'Gemini' };
const ownMark = (name) =>
  Object.keys(toolNames).find((key) =>
    String(name || '')
      .toLowerCase()
      .includes(key),
  );
export function TaskMark({ task }) {
  const own = task.built_by?.builder === 'own_tool';
  const provider = task.execution?.vendor || task.model_vendor;
  const id = own ? ownMark(task.built_by.tool) : mark(provider);
  return id ? (
    <ToolIcon tool={id} size={13} name={own ? toolNames[id] : provider} />
  ) : (
    <Icon name="cloud" size={13} label={task.built_by?.builder === 'own_tool' ? 'Own tool' : 'Remote task'} />
  );
}
export function taskRun(task, credits) {
  const charge = chargedCredits(credits);
  const own = task.built_by?.builder === 'own_tool';
  const run = task.execution;
  return [
    own ? toolNames[ownMark(task.built_by.tool)] || 'Own tool' : 'Remote',
    own ? 'Tool billing unavailable' : null,
    run?.actual ? (own ? 'Orkosi served ' : 'Served ') + run.actual : task.model ? 'Model · ' + task.model : null,
    run?.requested ? 'Requested ' + run.requested : null,
    run?.fallback ? 'Fallback' : null,
    credits?.counting
      ? 'Orkosi ledger · Charge pending'
      : charge !== null
        ? 'Orkosi ledger · Charged ' + exactCredits(charge)
        : own
          ? null
          : 'Billing unavailable',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function LocalRun({ workspace, terms }) {
  const rows = Object.values(terms)
    .filter((t) => t.workspaceId === workspace.id && t.execution)
    .sort((a, b) => b.execution.at - a.execution.at);
  const words = rows.map(({ execution: e }) =>
    [
      e.actual ? 'Used ' + e.actual : e.context ? 'Context ' + e.context : null,
      e.requested ? 'Requested ' + e.requested : null,
      e.apiKey ? 'API key' : null,
      'Billing unavailable',
    ]
      .filter(Boolean)
      .join(' · '),
  );
  if (!words.length) {
    if (!workspace.agent && !Object.values(terms).some((t) => t.workspaceId === workspace.id && t.agent)) return null;
    words.push('Billing unavailable');
  }
  const text = [workspace.remote ? 'Remote' : 'Local', ...words].join(' · ');
  return (
    <span className="ws-execution" title={text}>
      {text}
    </span>
  );
}
