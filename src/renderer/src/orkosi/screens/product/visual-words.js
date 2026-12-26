/**
 * visual-words.js — what the page editor says and sends, without the drawing (_visual.jsx, _visual-side.jsx draw).
 * The bodies follow the website's editor (frontend/src/pages/Editor/visual: VisualDock visualEditBody, changeSet
 * toPayload), so the same routes of Orkosi answer the app: POST /visual-edit for a text kept in place, POST
 * /visual-changes for the ones sent as one task, POST /editor/assist for the assistant.
 * Pure; a test reads it with plain Node.
 */

/** The refusals of a direct edit that become an offer to send it as a task (the website's REFUSED set). */
export const REFUSED = new Set(['EXPRESSION', 'AMBIGUOUS', 'TEXT_NOT_FOUND', 'NO_SOURCE_LOC', 'STALE_TEXT']);

/** Why a text could not be saved in place, in the person's words. */
export function refusalWords(code, message = '') {
  switch (code) {
    case 'EXPRESSION':
      return 'These words come from code, not from a text of the page.';
    case 'AMBIGUOUS':
      return 'These words are in more than one place of the code.';
    case 'TEXT_NOT_FOUND':
      return 'These words were not found in the code of the page.';
    case 'NO_SOURCE_LOC':
      return 'The page does not say where these words come from.';
    case 'STALE_TEXT':
      return 'This text changed since you opened the page. Reload it.';
    case 'DEV_ONLY':
      return 'Changes made here land on Development, never straight on the live site.';
    default:
      return message || 'The change could not be saved.';
  }
}

/**
 * The body of POST /customer-apps/:app/visual-edit for one text change (the website's visualEditBody): the stamp
 * only when the build carries one, the tag so the server prefers a text under it, the page it was made on.
 * @param {{ locator?: { src?: string|null, tag?: string, path?: string }, old: string, new: string }} change
 * @param {{ page?: string|null, branch?: string|null, path?: string|null }} [where]  `path`: the file the last
 *   edit of this page landed in, looked up first
 */
export function editBody(change, { page = null, branch = null, path = null } = {}) {
  const body = { old: change.old, new: change.new };
  if (change.locator?.src) body.src = change.locator.src;
  if (change.locator?.tag) body.tag = String(change.locator.tag).toLowerCase();
  if (page) body.page = page;
  if (branch) body.branch = branch;
  if (path && !body.src) body.path = path;
  return body;
}

/**
 * The body of POST /customer-apps/:app/visual-changes: the changes that wait to go as one task (the website's toPayload).
 * @param {{ change: any, page?: string }[]} rows
 * @param {{ page?: string, url?: string, branch?: string|null }} where
 */
export function taskBody(rows, { page = '/', url = '', branch = null } = {}) {
  return {
    page: page || '/',
    url: url || undefined,
    branch: branch || undefined,
    changes: rows.map((row) => ({ page: row.page || page || '/', ...row.change })),
  };
}

/** The name of an element for a person: "the heading", "the button", "the paragraph", else "the <tag>". */
export function elementName(tag) {
  const t = String(tag || '').toLowerCase();
  if (/^h[1-6]$/.test(t)) return 'the heading';
  if (t === 'p') return 'the paragraph';
  if (t === 'a') return 'the link';
  if (t === 'button') return 'the button';
  if (t === 'img') return 'the picture';
  if (t === 'li') return 'the list item';
  if (t === 'span' || t === 'strong' || t === 'em' || t === 'b' || t === 'i') return 'the words';
  if (t === 'section' || t === 'div' || t === 'article' || t === 'header' || t === 'footer' || t === 'nav' || t === 'main')
    return 'the section';
  return t ? `the ${t}` : 'the element';
}

/** One line a change reads as in the list: `the heading: "Welcome" to "Welcome to the Harbor"`. */
export function changeWords(change) {
  const where = elementName(change?.locator?.tag);
  const cut = (s) => {
    const words = String(s || '');
    return words.length > 48 ? `${words.slice(0, 47)}…` : words;
  };
  if (change?.kind === 'text') return `${where}: "${cut(change.old)}" to "${cut(change.new)}"`;
  return where;
}

/**
 * What the assistant is told about the element the person chose, before their own words (the website's bundleText):
 * the tag, where it is in the code when the build says so, and the words it shows.
 * @param {{ locator?: { src?: string|null, path?: string }, tag?: string, text?: string }|null} selected
 */
export function aboutLine(selected) {
  if (!selected) return '';
  const where = selected.locator?.src || selected.locator?.path || null;
  const words = String(selected.text || '').slice(0, 80);
  return `- <${selected.tag || 'element'}>${where ? ` at ${where}` : ''}${words ? `: "${words}"` : ''}`;
}

/** The whole message for POST /editor/assist: the person's words, then the element they chose. */
export function assistPrompt(words, selected, page = '/') {
  const own = String(words || '').trim();
  const about = aboutLine(selected);
  if (!about) return own;
  return `${own}\n\nAbout this element of the page ${page || '/'}:\n${about}`;
}

/**
 * What a proposal of the assistant says and offers, from its row (routes/customer-apps/editor-assist.js publicProposal).
 * @returns {{ tone: 'muted'|'ok'|'warn'|'bad', words: string, offer: 'accept'|'retry'|'task'|null }}
 */
export function proposalWords(p) {
  if (!p) return { tone: 'muted', words: '', offer: null };
  const files = Array.isArray(p.files) ? p.files.length : 0;
  switch (p.status) {
    case 'pending':
      return {
        tone: 'muted',
        words: p.stage && p.stage !== 'queued' ? `Working: ${String(p.stage).replace(/_/g, ' ')}` : 'Working…',
        offer: null,
      };
    case 'proposed':
      return {
        tone: 'warn',
        words: `${p.summary || 'A change is ready.'}${files ? ` ${files === 1 ? 'One file' : `${files} files`} would change.` : ''} Accept it to save it to ${p.branch || 'Development'}.`,
        offer: 'accept',
      };
    case 'accepted':
      if (p.task_id) return { tone: 'ok', words: `${p.summary || 'This became a task.'} It is task #${p.task_id}.`, offer: 'task' };
      if (p.mode === 'answer') return { tone: 'ok', words: p.summary || 'Answered.', offer: null };
      return { tone: 'ok', words: `${p.summary ? `${p.summary} ` : ''}Saved to ${p.branch || 'Development'}.`, offer: null };
    case 'rejected':
      return { tone: 'muted', words: 'Not applied.', offer: null };
    case 'cancelled':
      return { tone: 'muted', words: 'Stopped.', offer: null };
    case 'undone':
      return { tone: 'muted', words: 'Taken back.', offer: null };
    case 'failed':
      return { tone: 'bad', words: p.error || 'The assistant could not do this.', offer: 'retry' };
    default:
      return { tone: 'muted', words: p.summary || String(p.status || ''), offer: null };
  }
}

/**
 * The address the editor shows: the Development environment when it runs (changes land there), else Production
 * only to look at, with a word on why nothing can be saved there.
 * @param {{ environments?: { env: string, status: string, url?: string, public_url?: string }[] }|undefined} hosting
 * @returns {{ url: string|null, env: 'dev'|'prod'|null, note: string|null }}
 */
export function siteOf(hosting) {
  const rows = hosting?.environments || [];
  const live = (env) => rows.find((e) => e.env === env && e.status === 'running' && (e.url || e.public_url));
  const dev = live('dev');
  if (dev) return { url: dev.url || dev.public_url, env: 'dev', note: null };
  const prod = live('prod');
  if (prod)
    return {
      url: prod.url || prod.public_url,
      env: 'prod',
      note: 'Development is not running, so this is the live site. Changes are saved to Development and show there once it runs.',
    };
  return { url: null, env: null, note: null };
}

/** The lines of a change's row: what it says of itself, by its state. */
export function rowWords(row) {
  switch (row.state) {
    case 'saving':
      return { tone: 'muted', words: 'Saving…' };
    case 'saved':
      return {
        tone: 'ok',
        words: `Saved to ${row.commit?.branch || 'Development'}${row.file?.path ? ` in ${row.file.path}` : ''}.`,
      };
    case 'undoing':
      return { tone: 'muted', words: 'Taking it back…' };
    case 'undone':
      return { tone: 'muted', words: 'Taken back.' };
    case 'refused':
      return { tone: 'warn', words: `Not saved in place: ${row.reason}` };
    case 'failed':
      return { tone: 'bad', words: row.reason || 'The change could not be saved.' };
    case 'task':
      return { tone: 'muted', words: 'Waits to go as a task.' };
    case 'sending':
      return { tone: 'muted', words: 'Sending…' };
    case 'sent':
      return { tone: 'ok', words: `Sent as task #${row.task?.id}.` };
    default:
      return { tone: 'muted', words: '' };
  }
}
