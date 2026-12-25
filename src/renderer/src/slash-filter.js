/**
 * slash-filter.js — the list under "/" in the message box: when the message is a command being typed, which of the
 * tool's commands fit the letters so far, and what choosing one writes into the message. SlashPicker.jsx draws it;
 * main/slash-commands.js finds the commands.
 */

export const MOST_SHOWN = 12;

/**
 * The command being typed: "/" as the first thing in the message, then letters without a space, with the caret in
 * them. Null otherwise (a "/" later in a sentence is a word, not a command).
 * @param {string} draft @param {number} caret @returns {{ from: number, to: number, q: string }|null}
 */
export function slashQuery(draft, caret) {
  const text = String(draft || '');
  const found = /^\/([\w:.-]*)/.exec(text);
  if (!found) return null;
  const to = found[0].length;
  if (caret < 1 || caret > to) return null;
  return { from: 0, to, q: found[1] };
}

const rank = (c, q) => {
  const name = c.name.toLowerCase();
  if (!q) return 2;
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  // a part of the name after a colon ("frontend:component" for "comp"), or a word of the description
  if (name.split(':').some((part) => part.startsWith(q))) return 2;
  if (name.includes(q)) return 3;
  if ((c.description || '').toLowerCase().includes(q)) return 4;
  return -1;
};

/**
 * The commands that fit what was typed, best first: the whole name, then a name that starts with it, a part of the
 * name, a name that holds it, a description that does. Without letters, every command in the order given.
 * @param {{ name: string, description?: string }[]} list @param {string} query
 */
export function filterCommands(list, query, most = MOST_SHOWN) {
  const q = String(query || '').toLowerCase();
  return (list || [])
    .map((c, n) => ({ c, n, r: rank(c, q) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.n - b.n)
    .slice(0, most)
    .map((x) => x.c);
}

/**
 * The message once a command is chosen: "/name " and, when the command takes something, its hint after it,
 * selected so that typing replaces it.
 * @returns {{ text: string, select: [number, number] }}
 */
export function chosen(draft, span, command) {
  const rest = String(draft || '')
    .slice(span.to)
    .replace(/^\s+/, '');
  const head = `/${command.name} `;
  if (command.hint) {
    const text = `${head}${command.hint}${rest ? ` ${rest}` : ''}`;
    return { text, select: [head.length, head.length + command.hint.length] };
  }
  const text = `${head}${rest}`;
  return { text, select: [head.length, head.length] };
}

/** Where a command comes from, in a person's words. */
export function fromWords(command) {
  if (command.kind === 'skill') return command.from === 'project' ? 'Skill of this folder' : 'Your skill';
  if (command.from === 'project') return 'Command of this folder';
  if (command.from === 'you') return 'Your command';
  return 'Built in';
}
