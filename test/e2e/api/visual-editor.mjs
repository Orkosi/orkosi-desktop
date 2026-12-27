/**
 * api/visual-editor.mjs — the stand-in's side of Product › Editor › Page: a text of the live page kept in place as one
 * commit (routes/customer-apps/visual-edit.js), that commit taken back (editor.js commits/:sha/undo), the changes the
 * code could not take sent as one task (visual-changes.js), and the assistant with its proposals (editor-assist.js).
 * The shapes are the real routes' own; the refusals too (422 EXPRESSION for words that come from code, 404
 * TEXT_NOT_FOUND for words no file holds).
 *
 * The page itself: `siteHtml(state)` draws Harbor Cafe's home page from `state.veSite`, so the run's own little
 * server (visual-editor.e2e.mjs) serves what a kept edit changed and a reload shows the new words.
 */
import { refuse } from './index.mjs';

const sha = (n) => `${n}`.repeat(40).slice(0, 40);

export const seed = () => ({
  veSite: {
    heading: 'Welcome to Harbor Cafe',
    lead: 'Coffee by the water, from early morning.',
    price: 'From 3 euros', // these words come from code on the real server (a template expression)
    button: 'See the menu',
  },
  veEdits: [], // { sha, key, old, new, undone }
  veProposals: [],
  veReads: {}, // proposal id → how often it was read (a pending one settles on the second read)
});

/** The home page of Harbor Cafe as the run's server shows it: the words of `state.veSite`. */
export function siteHtml(state) {
  const s = state.veSite;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Harbor Cafe</title>
<style>body{margin:0;font-family:Georgia,serif;color:#1d2b36;background:#fbf7f0}header{padding:40px 48px;background:#e8dfd0}
h1{margin:0 0 12px;font-size:40px}p{font-size:18px;line-height:1.5}.price{color:#7a4a1a;font-weight:bold}a.button{display:inline-block;margin-top:16px;padding:10px 18px;background:#1d2b36;color:#fff;text-decoration:none;border-radius:6px}
section{padding:32px 48px}ul{padding-left:20px}</style></head><body>
<header><h1 id="welcome">${esc(s.heading)}</h1><p class="lead">${esc(s.lead)}</p><p class="price">${esc(s.price)}</p><a class="button" href="/menu">${esc(s.button)}</a></header>
<section><h2>Opening hours</h2><ul><li>Monday to Friday, 8:00 to 18:00</li><li>Saturday, 9:00 to 14:00</li></ul></section>
</body></html>`;
}

const A = '/customer-apps/:id';
const E = `${A}/editor`;

/** The key of `state.veSite` that holds these exact words, or null. */
const keyOf = (state, words) => Object.keys(state.veSite).find((k) => state.veSite[k] === words) || null;

const proposal = (state, body, prompt) => {
  const id = state.veProposals.length + 1;
  const row = {
    id,
    prompt,
    mode: null,
    summary: null,
    status: 'pending',
    base_sha: sha(3),
    commit_sha: null,
    task_id: null,
    model: null,
    credits_charged: 0,
    error: null,
    created_at: new Date().toISOString(),
    decided_at: null,
    stage: 'queued',
    branch: body.branch || 'dev',
    details: { context: { problems: 0, history: 0, reply_to: null } },
    files: [],
  };
  state.veProposals.unshift(row);
  return row;
};

/** A pending proposal settles when read again: a request for a change is proposed, a question is answered. */
const settle = (state, row) => {
  state.veReads[row.id] = (state.veReads[row.id] || 0) + 1;
  if (row.status !== 'pending' || state.veReads[row.id] < 2) return row;
  const words = row.prompt.toLowerCase();
  row.decided_at = new Date().toISOString();
  if (/^(what|why|how|when|is |are |does )/.test(words)) {
    Object.assign(row, {
      mode: 'answer',
      status: 'accepted',
      stage: 'done',
      summary: 'The heading is set in src/pages/Home.jsx, line 12.',
    });
  } else if (words.includes('whole site') || words.includes('every page')) {
    Object.assign(row, { mode: 'task', status: 'accepted', stage: 'done', task_id: 508, summary: 'This is work for a task.' });
  } else {
    Object.assign(row, {
      mode: 'inline',
      status: 'proposed',
      stage: 'proposed',
      summary: 'Make the heading larger: 48 px instead of 40.',
      files: [{ path: 'src/pages/Home.jsx', action: 'modify', before: 'font-size: 40px', after: 'font-size: 48px' }],
    });
  }
  return row;
};
/** A proposal as the list answers it: without its files (the one-proposal route carries those). */
const shown = (row) => {
  const copy = { ...row };
  delete copy.files;
  return copy;
};

export const routes = {
  // ── a text kept in place: one commit on Development ──────────────────────────────────────────────────────────
  [`POST ${A}/visual-edit`]: ({ body, state }) => {
    if (typeof body.old !== 'string' || typeof body.new !== 'string') throw refuse(400, 'VALIDATION', 'old and new are needed');
    if (body.branch && body.branch !== 'dev' && !String(body.branch).startsWith('edit/'))
      throw refuse(403, 'DEV_ONLY', `Visual edits never land on ${body.branch}`);
    const key = keyOf(state, body.old);
    if (!key) throw refuse(404, 'TEXT_NOT_FOUND', `"${body.old}" was not found in any file of the repository`);
    if (key === 'price') throw refuse(422, 'EXPRESSION', 'These words come from an expression in src/pages/Home.jsx:14, not from a text');
    if (body.old === body.new) throw refuse(422, 'UNCHANGED', 'Nothing changed');
    const n = state.veEdits.length + 1;
    const commit = {
      sha: sha(n),
      url: `https://github.com/harbor-example/harbor-cafe/commit/${sha(n)}`,
      branch: 'dev',
      message: `Text edit: '${body.old}' → '${body.new}'`,
    };
    state.veEdits.push({
      sha: commit.sha,
      key,
      old: body.old,
      new: body.new,
      undone: false,
      tag: body.tag || null,
      page: body.page || '/',
    });
    state.veSite[key] = body.new;
    return [
      201,
      {
        data: {
          commit,
          file: { path: 'src/pages/Home.jsx', line: key === 'heading' ? 12 : 13, sha: sha(n + 5), located: true },
          trail: { task_id: 9000 + n },
          credits: 0,
          preview: { painted_ms: null },
        },
      },
    ];
  },
  [`POST ${E}/commits/:sha/undo`]: ({ params, state }) => {
    const edit = state.veEdits.find((e) => e.sha === params.sha);
    if (!edit) throw refuse(404, 'NOT_FOUND', 'No such commit on this branch');
    if (edit.undone) throw refuse(409, 'CHANGED_SINCE', 'This commit was already taken back');
    edit.undone = true;
    state.veSite[edit.key] = edit.old;
    const n = state.veEdits.length + 50;
    return [201, { data: { commit: { sha: sha(n % 10), branch: 'dev', message: `Undo: ${edit.sha.slice(0, 7)}` } } }];
  },

  // ── the changes the code could not take, as one task ─────────────────────────────────────────────────────────
  [`POST ${A}/visual-changes`]: ({ body, state }) => {
    if (!Array.isArray(body.changes) || !body.changes.length) throw refuse(400, 'VALIDATION', 'No changes');
    state.veTask = { page: body.page, changes: body.changes };
    return [
      201,
      {
        data: {
          task: { id: 507, title: `Visual changes on ${body.page || '/'}`, status: 'backlog' },
          change_set: { id: 1, change_count: body.changes.length },
        },
      },
    ];
  },

  // ── the assistant ─────────────────────────────────────────────────────────────────────────────────────────────
  [`POST ${E}/assist`]: ({ body, state }) => {
    const prompt = String(body.prompt || '').trim();
    if (prompt.length < 2) throw refuse(400, 'EMPTY_PROMPT', 'Describe the change you want');
    if (prompt.length > 4000) throw refuse(400, 'PROMPT_TOO_LONG', 'Keep the request under 4000 characters');
    state.veAsked = body;
    return [202, { data: { proposal: shown(proposal(state, body, prompt)) } }];
  },
  [`GET ${E}/proposals`]: ({ state, query }) => ({
    data: state.veProposals.slice(0, Number(query.limit) || 20).map(shown),
    page: { limit: Number(query.limit) || 20, offset: 0 },
  }),
  [`GET ${E}/proposals/:pid`]: ({ params, state }) => {
    const row = state.veProposals.find((p) => String(p.id) === params.pid);
    if (!row) throw refuse(404, 'NOT_FOUND', 'No such proposal');
    return { data: settle(state, row) };
  },
  [`POST ${E}/proposals/:pid/accept`]: ({ params, state }) => {
    const row = state.veProposals.find((p) => String(p.id) === params.pid);
    if (!row) throw refuse(404, 'NOT_FOUND', 'No such proposal');
    if (row.mode !== 'inline') throw refuse(409, 'NOT_INLINE', 'This proposal became a task; there is nothing to commit');
    if (row.status !== 'proposed') throw refuse(409, 'ALREADY_DECIDED', `Proposal already ${row.status}`);
    Object.assign(row, { status: 'accepted', stage: 'applying', commit_sha: sha(7), decided_at: new Date().toISOString() });
    return { data: { proposal: shown(row), commit: { sha: sha(7), branch: 'dev', message: row.summary } } };
  },
  [`POST ${E}/proposals/:pid/reject`]: ({ params, state }) => {
    const row = state.veProposals.find((p) => String(p.id) === params.pid);
    if (!row) throw refuse(404, 'NOT_FOUND', 'No such proposal');
    Object.assign(row, { status: 'rejected', stage: 'rejected', decided_at: new Date().toISOString() });
    return { data: { proposal: shown(row) } };
  },
};
