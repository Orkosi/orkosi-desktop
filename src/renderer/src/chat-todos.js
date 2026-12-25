/**
 * chat-todos.js — the to-do list a coding tool keeps while it works (Claude Code's own to-do tool), as the chat pins
 * it: the latest list the tool wrote, how many are done, and when it is no longer shown (the tool wrote none, wrote
 * an empty one, or finished every item and the person has moved on to another message).
 */

/**
 * @param {any[]} items the items of the conversation, in order (a tool step with `todos` is a list the tool wrote)
 * @returns {{ todos: { text: string, status: 'done'|'doing'|'todo' }[], done: number, total: number, doing: string|null }|null}
 */
export function todoListOf(items) {
  let last = null;
  let moved = false;
  for (const item of items || []) {
    if (item?.kind === 'tool' && Array.isArray(item.todos)) {
      last = item.todos;
      moved = false;
    } else if (item?.kind === 'user' && last) moved = true;
  }
  if (!last || !last.length) return null;
  const done = last.filter((t) => t.status === 'done').length;
  if (done === last.length && moved) return null;
  return { todos: last, done, total: last.length, doing: last.find((t) => t.status === 'doing')?.text || null };
}

/** "2 of 5" */
export const progressWords = (list) => `${list.done} of ${list.total}`;

/** The status in a person's words. */
export const statusWords = { done: 'Done', doing: 'In progress', todo: 'To do' };
