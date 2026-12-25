/**
 * customize-words.js — the words a person reads on the Customize page for what a coding tool's settings call by a
 * code word: the moments of a session its hooks run at, and its permission modes. The same tables as the main
 * process keeps (main/customize-settings.js), for the window.
 */
const EVENTS = {
  SessionStart: 'A session starts',
  SessionEnd: 'A session ends',
  UserPromptSubmit: 'You send a message',
  PreToolUse: 'Before a tool is used',
  PostToolUse: 'After a tool was used',
  PermissionRequest: 'It asks for leave',
  Notification: 'It notifies you',
  Stop: 'It finishes an answer',
  SubagentStop: 'A helper finishes',
  PreCompact: 'Before it shortens its memory',
  TurnComplete: 'A turn is finished',
};
export const eventWords = (event) => EVENTS[event] || String(event || '');

const MODES = {
  default: 'Asks before each tool the rules do not cover.',
  acceptEdits: 'Edits files without asking; asks before commands.',
  plan: 'Plans only: reads, never changes.',
  bypassPermissions: 'Full access: never asks.',
  dontAsk: 'Never asks: what the rules do not allow is refused.',
};
export const modeWords = (mode) => MODES[mode] || String(mode || '');

const CODEX = {
  untrusted: 'asks before every command it does not know to be safe',
  'on-failure': 'runs in its sandbox; asks only when something fails',
  'on-request': 'asks when it decides it should',
  never: 'never asks',
  'read-only': 'reads only; changes nothing',
  'workspace-write': 'may change this folder, nothing outside it',
  'danger-full-access': 'full access to this computer',
};
export const codexWords = (value) => CODEX[value] || String(value || '');
