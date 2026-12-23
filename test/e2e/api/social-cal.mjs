/**
 * api/social-cal.mjs — what the Social calendar and the Posts list need from the stand-in beyond comms.mjs (the
 * posts themselves, GET /posts, /calendar, publish, cancel and reschedule are there; a post's tags and its copy are
 * answered by social-acct.mjs): more posts.
 *
 * The seed adds to comms.mjs's posts (kept as they are, first) a post that failed on one network with the network's
 * reason, one published in part, and a second scheduled one, so the list and the calendar have every state to show.
 */
import { seed as commsSeed } from './comms.mjs';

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
});

export const routes = {};
