/**
 * api/blog.mjs — the stand-in's side of the Blog routes seo-ads.mjs does not answer: one run being written (asked
 * for until it ends), the run of a retry key, and where one article went. Shapes read from the real routes
 * (backend/routes/marketing/blog-generate.js, blog-publishing.js; services/marketing/blog-article-job-rows.js view,
 * blog-delivery.js publicDelivery). The runs and the articles themselves live in seo-ads.mjs's state (`saJobs`,
 * `saArticles`), which comes first by name.
 */
import { refuse } from './index.mjs';

const HOUR = 3600000;
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const list = (rows, extra = {}) => ({ data: rows, page: { limit: 100, offset: 0, total: rows.length, has_more: false }, ...extra });

/** The steps a run takes, as the server names them, each read of the run moving it one step on. */
const PHASES = [
  ['structure', 'Planning the sections', 15],
  ['content', 'Writing the first part', 40],
  ['images', 'Making the pictures', 70],
  ['validation', 'Reading it over', 90],
  ['completed', null, 100],
];

/** The run moves one step; at the end its article is a draft of the list. */
function advance(job, state) {
  if (job.status !== 'running' && job.status !== 'queued') return job;
  const at = PHASES.findIndex(([phase]) => phase === job.phase);
  const [phase, words, progress] = PHASES[Math.min(at + 1, PHASES.length - 1)];
  Object.assign(job, { status: 'running', phase, phase_description: words, progress });
  if (phase === 'completed') {
    const id = String((state.saId += 1));
    state.saArticles.unshift({
      id,
      title: job.title || 'A new article',
      slug: (job.title || 'a-new-article').toLowerCase().replace(/[^a-z]+/g, '-'),
      excerpt: 'Written by Orkosi.',
      content: '## What this is about\n\nThe draft Orkosi wrote.\n\n- One point\n- Another',
      status: 'draft',
      cover_image_url: null,
      author_name: 'Ana',
      tags: [],
      primary_keyword: job.keyword || null,
      meta_title: null,
      meta_description: null,
      canonical_url: null,
      og_image_url: null,
      view_count: 0,
      reading_time: 4,
      published_at: null,
      scheduled_at: null,
      updated_at: ago(0),
      on_site: false,
      url: `https://harbor-cafe.orkosi.app/blog/${id}`,
    });
    Object.assign(job, {
      status: 'done',
      post_id: Number(id),
      finished_at: ago(0),
      cost: { amount_cents: 97, waived: false },
      cover: { asked: true, made: true },
      pictures: { asked: 2, made: 2 },
    });
  }
  return job;
}

export const seed = () => ({
  saDeliveries: [
    {
      id: 1,
      post_id: 81,
      destination_id: 1,
      provider: 'wordpress',
      name: 'WordPress',
      label: 'blog.harborcafe.test',
      action: 'publish',
      status: 'failed',
      url: null,
      attempts: 3,
      error: 'The blog did not answer.',
      error_kind: 'network',
      next_attempt_at: null,
      delivered_at: null,
      removed_at: null,
      updated_at: ago(3),
    },
    {
      id: 2,
      post_id: 81,
      destination_id: 2,
      provider: 'webflow',
      name: 'Webflow',
      label: 'Harbor Cafe site',
      action: 'publish',
      status: 'delivered',
      url: 'https://harborcafe.webflow.io/blog/five-tables',
      attempts: 1,
      error: null,
      error_kind: null,
      next_attempt_at: null,
      delivered_at: ago(190),
      removed_at: null,
      updated_at: ago(190),
    },
  ],
});

export const routes = {
  'GET /marketing/blog/jobs/:id': ({ params, state }) => {
    const job = state.saJobs.find((j) => String(j.id) === String(params.id));
    if (!job) throw refuse(404, 'NOT_FOUND', 'Not found');
    return { data: advance(job, state) };
  },
  'GET /marketing/blog/generate/:key': ({ params, state }) => {
    const job = state.saJobs.find((j) => j.generation_key === params.key) || null;
    return { data: { ready: Boolean(job?.post_id), job } };
  },
  'GET /marketing/blog/:id/deliveries': ({ params, state }) =>
    list(state.saDeliveries.filter((d) => String(d.post_id) === String(params.id))),
};
