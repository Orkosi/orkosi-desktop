/**
 * api/social-auto.mjs — the stand-in of the Social routes the Analytics, Mentions, Automations and Settings tabs ask
 * beyond comms.mjs: the best times to post, a read of the numbers, a scan for mentions, the plugs (a comment or a
 * repost that happens by itself when a post does well) with what each network allows and their run log, and a
 * feed's test read, manual read and history. Shapes read from routes/marketing/social.js, social-plugs.js and
 * social-feeds.js: RAW answers where the route writes `res.json(...)`, `{ data }` where it uses item() and list().
 */
import { refuse } from './index.mjs';
import { one, nextId, page } from './comms.mjs';

const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const SO = '/marketing/social';

const network = (platform, label, over = {}) => ({
  platform,
  label,
  comment: true,
  repost: true,
  metrics: true,
  comment_reason: null,
  repost_reason: null,
  metrics_reason: null,
  comment_max_chars: 2200,
  ...over,
});
const NETWORKS = [
  network('facebook', 'Facebook Page', {
    repost: false,
    repost_reason: 'Facebook Page has no repost an app can make.',
    comment_max_chars: 8000,
  }),
  network('instagram', 'Instagram', { repost: false, repost_reason: 'Instagram has no repost an app can make.' }),
  network('x', 'X', { comment_max_chars: 280 }),
  network('linkedin', 'LinkedIn', { repost: false, repost_reason: 'LinkedIn has no repost an app can make.', comment_max_chars: 1250 }),
  network('tiktok', 'TikTok', {
    comment: false,
    repost: false,
    comment_reason: 'TikTok does not let an app write comments under a post.',
    repost_reason: 'TikTok has no repost an app can make.',
  }),
  network('pinterest', 'Pinterest', {
    comment: false,
    repost: false,
    metrics: false,
    comment_reason: 'Pinterest does not let an app write comments under a post.',
    repost_reason: 'Pinterest has no repost an app can make.',
    metrics_reason: 'Pinterest reports no numbers for a post, so a plug could never trigger.',
  }),
  network('youtube', 'YouTube', {
    comment: false,
    repost: false,
    comment_reason: 'Nothing is written on YouTube without your approval.',
    repost_reason: 'YouTube has no repost an app can make.',
    comment_max_chars: 10000,
  }),
];
const METRICS = ['likes', 'comments', 'shares', 'video_views', 'impressions'].map((id) => ({ id, label: id.replace('_', ' ') }));

const plug = (id, over = {}) => ({
  id,
  name: 'Link in the comments',
  product_slug: 'harbor-cafe',
  platform: 'facebook',
  scope: 'account',
  post_id: null,
  account_id: 16,
  account_handle: 'harborcafe',
  account_name: 'Harbor Cafe',
  metric: 'likes',
  threshold: 100,
  window_hours: 24,
  action: 'comment',
  comment_text: 'The full menu is here: https://harbor-cafe.orkosi.app/menu',
  repost_account_id: null,
  repost_account_handle: null,
  repost_account_name: null,
  status: 'active',
  fired_count: 2,
  failed_count: 0,
  last_fired_at: ago(2000),
  created_at: ago(20000),
  ...over,
});
const run = (id, over = {}) => ({
  id,
  plug_id: 1,
  post_id: 2,
  platform: 'facebook',
  action: 'comment',
  metric: 'likes',
  metric_value: 132,
  threshold: 100,
  status: 'done',
  detail: null,
  permalink: 'https://facebook.test/p/2#comment-9',
  attempts: 1,
  next_attempt_at: null,
  created_at: ago(2000),
  updated_at: ago(2000),
  plug_name: 'Link in the comments',
  post_excerpt: 'The terrace is open again',
  post_permalink: 'https://facebook.test/p/2',
  will_retry: false,
  ...over,
});
const FEED_ITEMS = [
  {
    title: 'Our autumn menu',
    link: 'https://harbor-cafe.orkosi.app/blog/autumn',
    published_at: ago(900),
    summary: 'Pumpkin, chestnuts and the first oranges.',
    image: null,
  },
  {
    title: 'The terrace is open again',
    link: 'https://harbor-cafe.orkosi.app/blog/terrace',
    published_at: ago(4300),
    summary: '',
    image: null,
  },
  { title: 'New beans from Huila', link: 'https://harbor-cafe.orkosi.app/blog/huila', published_at: ago(9000), summary: '', image: null },
];

export const seed = () => ({
  // (the feeds and their accounts are the shape routes/marketing/social-feeds.js shape() writes)
  cmFeeds: [
    {
      id: 31,
      product_slug: 'harbor-cafe',
      name: 'Harbor Cafe blog',
      url: 'https://harbor-cafe.orkosi.app/blog/feed.xml',
      account_ids: [16],
      accounts: [{ id: 16, platform: 'facebook', handle: 'harborcafe', display_name: 'Harbor Cafe', status: 'active' }],
      template: 'New on the blog: {title} {link}',
      mode: 'draft',
      include_image: true,
      shorten_links: false,
      import_latest: 0,
      status: 'active',
      last_checked_at: ago(50),
      next_check_at: new Date(Date.now() + 40 * 60000).toISOString(),
      last_item_at: ago(900),
      last_item_title: 'Our autumn menu',
      last_error: null,
      created_at: ago(30000),
    },
  ],
  saPlugs: [
    plug(1),
    plug(2, {
      id: 2,
      name: 'Boost on X',
      platform: 'x',
      account_id: 17,
      account_handle: '@harborcafe',
      account_name: 'Harbor on X',
      action: 'repost',
      repost_account_id: 18,
      repost_account_handle: 'harborteam',
      repost_account_name: 'Harbor team',
      comment_text: null,
      metric: 'shares',
      threshold: 20,
      window_hours: 6,
      status: 'paused',
      fired_count: 0,
      last_fired_at: null,
      failed_count: 1,
    }),
  ],
  saRuns: [
    run(1),
    run(2, {
      id: 2,
      plug_id: 2,
      platform: 'x',
      action: 'repost',
      metric: 'shares',
      metric_value: 4,
      threshold: 20,
      status: 'skipped',
      detail: 'The time ran out before the number was reached.',
      permalink: null,
      created_at: ago(5000),
      plug_name: 'Boost on X',
      post_excerpt: 'Quiet mornings',
    }),
  ],
  saFeedItems: [
    {
      id: 1,
      title: 'Our autumn menu',
      link: FEED_ITEMS[0].link,
      published_at: ago(900),
      status: 'posted',
      post_ids: [3],
      detail: null,
      created_at: ago(50),
    },
    {
      id: 2,
      title: 'A note from the kitchen',
      link: 'https://harbor-cafe.orkosi.app/blog/kitchen',
      published_at: ago(40000),
      status: 'skipped',
      post_ids: [],
      detail: 'Older than the feed: only items published after it was added count.',
      created_at: ago(30000),
    },
  ],
});

// (every plug and every run: the ones of Automations, and the ones api/social-acct.mjs seeds on one post)
const plugsOf = (state) => [...state.saPlugs, ...(state.acPlugs || [])];
const runsOf = (state) => [...state.saRuns, ...(state.acRuns || [])];

export const routes = {
  [`GET ${SO}/best-times`]: ({ query }) => {
    const all = {
      instagram: { mon: ['11:00', '14:00'], wed: ['11:00'], fri: ['10:00', '13:00'] },
      x: { mon: ['09:00', '12:00'], tue: ['09:00'], thu: ['12:00', '17:00'] },
      facebook: { tue: ['09:00', '13:00'], thu: ['09:00'], sat: ['12:00'] },
      linkedin: { tue: ['08:00', '10:00'], wed: ['12:00'] },
      tiktok: { mon: ['12:00', '18:00', '22:00'], sun: ['19:00'] },
    };
    if (query.platform && !all[query.platform]) throw refuse(400, 'VALIDATION', `platform must be one of ${Object.keys(all).join(', ')}`);
    const pick = query.platform ? { [query.platform]: all[query.platform] } : all;
    return {
      source: 'heuristic',
      note: "Static industry-aggregate windows in the audience's local time. Not derived from this account's metrics.",
      timezone: 'audience-local',
      platforms: Object.entries(pick).map(([platform, days]) => ({
        platform,
        slots: Object.entries(days).map(([weekday, times]) => ({ weekday, times })),
      })),
    };
  },
  [`POST ${SO}/analytics/sync`]: () => ({
    synced: 1,
    results: [
      { ok: true, account_id: 16, platform: 'facebook' },
      { ok: false, account_id: 17, platform: 'x', unsupported: true, error: 'X gives an app no numbers for an account on this plan.' },
    ],
  }),
  [`POST ${SO}/mentions/scan`]: ({ state }) => {
    state.cmMentions.unshift({
      id: nextId(),
      platform: 'facebook',
      author: 'Rita Sousa',
      author_name: 'Rita Sousa',
      author_handle: null,
      text: 'Sunday brunch at Harbor Cafe, again. Worth the queue.',
      url: 'https://facebook.test/posts/77',
      sentiment: 'positive',
      matched_term: 'Harbor Cafe',
      status: 'new',
      is_read: false,
      published_at: ago(30),
      created_at: ago(1),
    });
    return { scanned: 1, found: 1, accounts: [{ account_id: 16, platform: 'facebook', found: 1 }], cost: { cents: 5 } };
  },

  // plugs (routes/marketing/social-plugs.js)
  [`GET ${SO}/plugs/options`]: () => ({ data: { networks: NETWORKS, metrics: METRICS, max_window_hours: 720 } }),
  [`GET ${SO}/plugs/runs`]: ({ state, query }) =>
    page(
      runsOf(state).filter(
        (r) =>
          (!query.plug_id || String(r.plug_id) === String(query.plug_id)) &&
          (!query.post_id || String(r.post_id) === String(query.post_id)),
      ),
      {},
      query,
    ),
  [`GET ${SO}/plugs`]: ({ state, query }) =>
    page(
      plugsOf(state).filter((p) => !query.post_id || String(p.post_id) === String(query.post_id)),
      {},
      query,
    ),
  [`POST ${SO}/plugs`]: ({ state, body }) => {
    const option = NETWORKS.find((n) => n.platform === body.platform);
    if (!option || !option.metrics)
      throw refuse(400, 'UNSUPPORTED_NETWORK', option?.metrics_reason || 'This network is not available for plugs.');
    if (body.action === 'comment' && !option.comment) throw refuse(400, 'UNSUPPORTED_ACTION', option.comment_reason);
    if (body.action === 'repost' && !option.repost) throw refuse(400, 'UNSUPPORTED_ACTION', option.repost_reason);
    const account = (state.pdSocial || []).find((a) => a.id === Number(body.account_id)) || null;
    const made = plug(nextId(), {
      name: body.name || `${body.threshold} ${body.metric.replace('_', ' ')} on ${option.label}: ${body.action}`,
      platform: body.platform,
      scope: body.post_id ? 'post' : 'account',
      post_id: body.post_id ? Number(body.post_id) : null,
      account_id: account?.id || null,
      account_handle: account?.handle || null,
      account_name: account?.display_name || null,
      metric: body.metric,
      threshold: Number(body.threshold),
      window_hours: Number(body.window_hours),
      action: body.action,
      comment_text: body.comment_text || null,
      repost_account_id: body.repost_account_id || null,
      fired_count: 0,
      failed_count: 0,
      last_fired_at: null,
      created_at: ago(0),
    });
    state.saPlugs.unshift(made);
    return [201, { data: made }];
  },
  [`PATCH ${SO}/plugs/:row`]: ({ state, params, body }) => {
    const row = one(plugsOf(state), params.row, 'This plug');
    const { name, metric, threshold, window_hours, action, comment_text, repost_account_id, status } = body;
    const next = Object.fromEntries(
      Object.entries({ name, metric, threshold, window_hours, action, comment_text, repost_account_id, status }).filter(
        ([, v]) => v !== undefined,
      ),
    );
    return { data: Object.assign(row, next) };
  },
  [`DELETE ${SO}/plugs/:row`]: ({ state, params }) => {
    one(plugsOf(state), params.row, 'This plug');
    state.saPlugs = state.saPlugs.filter((p) => String(p.id) !== params.row);
    state.acPlugs = (state.acPlugs || []).filter((p) => String(p.id) !== params.row);
    return { data: { deleted: true, id: Number(params.row) } };
  },

  // feeds beyond the list (routes/marketing/social-feeds.js)
  [`POST ${SO}/feeds/preview`]: ({ body }) => {
    if (!/^https?:\/\/[^/]+\.[^/]+/.test(String(body.url || ''))) throw refuse(400, 'VALIDATION', 'url must be a full address');
    if (/nofeed/.test(body.url))
      throw refuse(422, 'FEED_UNREADABLE', 'That address is a web page, not a feed. Look for its /feed or /rss address.');
    return {
      data: {
        title: 'Harbor Cafe blog',
        link: 'https://harbor-cafe.orkosi.app/blog',
        format: 'rss',
        item_count: FEED_ITEMS.length,
        items: FEED_ITEMS,
      },
    };
  },
  [`POST ${SO}/feeds/:row/check`]: ({ state, params }) => {
    const feed = one(state.cmFeeds, params.row, 'This feed');
    if (feed.status !== 'active') throw refuse(409, 'FEED_PAUSED', 'This feed is paused. Resume it to read it.');
    Object.assign(feed, { last_checked_at: ago(0), last_error: null });
    return { data: { result: { status: 'ok', posted: 1, skipped: 0, waiting: 0 }, feed } };
  },
  [`GET ${SO}/feeds/:row/items`]: ({ state, params, query }) => {
    one(state.cmFeeds, params.row, 'This feed');
    return page(state.saFeedItems, {}, query);
  },
};
