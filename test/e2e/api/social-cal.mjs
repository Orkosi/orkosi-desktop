/**
 * api/social-cal.mjs — the stand-in's routes behind the Social calendar and the Posts list that comms.mjs does not
 * have (the posts themselves, GET /posts, /calendar, publish, cancel and reschedule are there), in the shapes of
 * routes/marketing/social-tags.js and social.js of the real server:
 *
 *   GET  /marketing/social/post-tags?post_ids=1,2   { data: { "<post id>": [tag id, …] } } (a post without tags is absent)
 *   POST /marketing/social/posts/:id/duplicate      201, the copy as a draft, in the shape of GET /posts/:id (no envelope)
 *
 * The seed adds to comms.mjs's posts (kept as they are, first) a post that failed on one network with the network's
 * reason, one published in part, and a second scheduled one, so the list and the calendar have every state to show.
 */
import { one, seed as commsSeed } from './comms.mjs';

const SO = '/marketing/social';
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const ahead = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const target = (id, platform, extra = {}) => ({
  id,
  account_id: platform === 'instagram' ? 11 : 16,
  platform,
  account_handle: 'harborcafe',
  status: 'pending',
  error: null,
  permalink: null,
  ...extra,
});
const post = (id, status, content, extra = {}) => ({
  id,
  product_slug: 'harbor-cafe',
  status,
  content,
  hashtags: ['harborcafe'],
  link_url: null,
  first_comment: null,
  media: [],
  platforms: ['instagram'],
  targets: [target(id * 10, 'instagram')],
  scheduled_at: null,
  published_at: null,
  repeat_every_days: null,
  needs_approval: false,
  approval_status: null,
  created_at: ago(1500),
  error: null,
  ...extra,
});

export const seed = () => ({
  cmPosts: [
    ...commsSeed().cmPosts,
    post(4, 'failed', 'Our winter hours start on Monday: 8 to 17.', {
      platforms: ['instagram', 'facebook'],
      scheduled_at: ago(600),
      targets: [
        target(40, 'instagram', { status: 'failed', error: 'Instagram needs a picture or a video.' }),
        target(41, 'facebook', { status: 'failed', error: 'The login is no longer accepted.' }),
      ],
    }),
    post(5, 'partial', 'Live music on the terrace this Saturday, from six.', {
      platforms: ['instagram', 'facebook'],
      published_at: ago(1400),
      targets: [
        target(50, 'instagram', { status: 'published', permalink: 'https://instagram.test/p/5' }),
        target(51, 'facebook', { status: 'failed', error: 'The page refused the post.' }),
      ],
    }),
    post(6, 'scheduled', 'Pastel de nata, warm, every morning at nine.', {
      platforms: ['facebook'],
      scheduled_at: ahead(3 * 24 * 60 + 30),
      targets: [target(60, 'facebook')],
      needs_approval: true,
      approval_status: 'pending',
    }),
  ],
  // which tags each post carries (tag 1 is "Beans" in comms.mjs)
  cmPostTags: { 1: [1], 6: [1] },
});

export const routes = {
  [`GET ${SO}/post-tags`]: ({ state, query }) => {
    const ids = String(query.post_ids || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const out = {};
    for (const id of ids) if (state.cmPostTags[id]?.length) out[id] = state.cmPostTags[id];
    return { data: out };
  },
  [`POST ${SO}/posts/:row/duplicate`]: ({ state, params }) => {
    const from = one(state.cmPosts, params.row, 'This post');
    const id = Math.max(0, ...state.cmPosts.map((p) => Number(p.id) || 0)) + 1;
    const copy = {
      ...from,
      id,
      status: 'draft',
      scheduled_at: null,
      published_at: null,
      created_at: ago(0),
      targets: [],
      error: null,
    };
    state.cmPosts.unshift(copy);
    return [201, copy];
  },
};
