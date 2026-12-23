/**
 * api/social-acct.mjs — the routes the Accounts tab, the page of one post and the autopilot strip of Social ask for
 * beyond what comms.mjs and product.mjs answer, in the shapes of the real server (backend/routes/marketing/
 * social-channels.js, social.js, social-planning.js, social-links.js, social-plugs.js, social-network-options.js,
 * social-tags.js, social-youtube.js, social-autopilot.js). The accounts, networks and posts themselves live in
 * product.mjs (`pdSocial`) and comms.mjs (`cmPosts`, `cmTags`, `cmPilot`).
 */
import { refuse } from './index.mjs';
import { one, nextId, pilotState } from './comms.mjs';

const SO = '/marketing/social';
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const ahead = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();

/** The settings an account of a network has (services/marketing/social-adapters: adapter.settings). */
const SETTINGS = {
  youtube: [
    {
      key: 'privacy_status',
      label: 'Privacy of uploads',
      type: 'select',
      options: ['public', 'unlisted', 'private'].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) })),
    },
    { key: 'playlist_id', label: 'Playlist', type: 'select', options: [{ id: 'PL1', label: 'Harbor Cafe clips' }] },
  ],
  pinterest: [{ key: 'board_id', label: 'Board Pins go to', type: 'select', options: [{ id: 'b1', label: 'Coffee' }] }],
  google_business: [{ key: 'language', label: 'Language of posts', type: 'text', options: [] }],
};

export const seed = () => ({
  saPending: {
    7: {
      id: 7,
      platform: 'facebook',
      product_slug: 'harbor-cafe',
      expires_at: ahead(15),
      choices: [
        {
          id: '101',
          kind: 'page',
          name: 'Harbor Cafe',
          username: 'harborcafe',
          avatar_url: null,
          followers_count: 340,
          has_own_token: true,
        },
        {
          id: '102',
          kind: 'page',
          name: 'Harbor Events',
          username: 'harborevents',
          avatar_url: null,
          followers_count: 88,
          has_own_token: true,
        },
      ],
    },
  },
  saPlugs: [
    {
      id: 1,
      product_slug: 'harbor-cafe',
      name: 'Thank the regulars',
      platform: 'instagram',
      metric: 'likes',
      threshold: 50,
      window_hours: 24,
      action: 'comment',
      comment_text: 'Thank you all, see you at the harbour.',
      post_id: 2,
      account_id: null,
      repost_account_id: null,
      repost_account_handle: null,
      repost_account_name: null,
      status: 'active',
      fired_count: 1,
      failed_count: 0,
      last_fired_at: ago(600),
      created_at: ago(2800),
    },
  ],
  saRuns: [
    {
      id: 1,
      plug_id: 1,
      post_id: 2,
      platform: 'instagram',
      action: 'comment',
      metric: 'likes',
      metric_value: 96,
      threshold: 50,
      status: 'done',
      detail: null,
      permalink: 'https://instagram.test/p/2/c/1',
      attempts: 1,
      next_attempt_at: null,
      created_at: ago(600),
      updated_at: ago(600),
      plug_name: 'Thank the regulars',
      post_excerpt: 'The terrace is open again',
      post_permalink: 'https://instagram.test/p/2',
      will_retry: false,
    },
  ],
  saPostTags: { 1: [1] },
  saLinks: [],
  saYouTube: {},
});

const accountOf = (state, id) => one(state.pdSocial, id, 'This account');

export const routes = {
  // ── accounts ──
  [`GET ${SO}/accounts/:id/options`]: ({ state, params }) => {
    const a = accountOf(state, params.id);
    const settings = SETTINGS[a.platform];
    if (!settings) throw refuse(400, 'NO_SETTINGS', `${a.platform} accounts have no settings`);
    return { account_id: a.id, platform: a.platform, settings: settings.map((s) => ({ ...s, value: a.metadata?.[s.key] ?? null })) };
  },
  [`PATCH ${SO}/accounts/:id/settings`]: ({ state, params, body }) => {
    const a = accountOf(state, params.id);
    a.metadata = { ...(a.metadata || {}), ...(body.settings || {}) };
    return a;
  },
  [`GET ${SO}/accounts/connect/pending/:id`]: ({ state, params }) => state.saPending[params.id] || refuseGone(),
  [`POST ${SO}/accounts/connect/pending/:id`]: ({ state, params, body }) => {
    const row = state.saPending[params.id] || refuseGone();
    const wanted = (body.choice_ids || []).map(String);
    if (!wanted.length) throw refuse(400, 'VALIDATION', 'choice_ids[] is required');
    const chosen = row.choices.filter((c) => wanted.includes(String(c.id)));
    if (chosen.length !== wanted.length) throw refuse(400, 'VALIDATION', 'Unknown choice id');
    const items = chosen.map((c) => ({
      id: nextId(),
      platform: row.platform,
      handle: c.username,
      display_name: c.name,
      avatar_url: c.avatar_url,
      status: 'active',
      last_error: null,
      product_slug: row.product_slug,
      followers_count: c.followers_count,
      metadata: { kind: c.kind },
    }));
    state.pdSocial.push(...items);
    delete state.saPending[params.id];
    return [201, { items, platform: row.platform }];
  },

  // ── one post ──
  [`POST ${SO}/posts/:row/metrics/sync`]: ({ state, params }) => {
    const p = one(state.cmPosts, params.row, 'This post');
    for (const t of p.targets) if (t.metrics) t.metrics = { ...t.metrics, fetched_at: ago(0), impressions: t.metrics.impressions + 12 };
    return {
      post_id: p.id,
      status: p.status,
      targets: p.targets.map((t) => ({
        target_id: t.id,
        platform: t.platform,
        status: t.status,
        latest: t.metrics || null,
        unsupported: t.metrics_unsupported || null,
      })),
      totals: {},
    };
  },
  [`POST ${SO}/posts/:row/targets/:target/followups/retry`]: ({ state, params }) => {
    const p = one(state.cmPosts, params.row, 'This post');
    const t = one(p.targets, params.target, 'This target');
    const stateNow = {
      ...t.followup_state,
      first_comment: { ...t.followup_state.first_comment, status: 'pending', error: null, due_at: ahead(1) },
    };
    Object.assign(t, { followup_status: 'waiting', followup_state: stateNow, followup_next_attempt_at: null });
    return { data: { target_id: t.id, followup_status: 'waiting', followup_state: stateNow, followup_next_attempt_at: null } };
  },
  [`POST ${SO}/posts/:row/duplicate`]: ({ state, params }) => {
    const p = one(state.cmPosts, params.row, 'This post');
    const copy = { ...p, id: nextId(), status: 'draft', scheduled_at: null, published_at: null, created_at: ago(0), targets: [] };
    state.cmPosts.unshift(copy);
    return [201, copy];
  },
  [`POST ${SO}/posts/:row/repeat/cancel`]: ({ state, params }) => {
    const p = one(state.cmPosts, params.row, 'This post');
    p.repeat_every_days = null;
    return { data: { id: p.id, cancelled: true } };
  },
  [`POST ${SO}/posts/:row/approval`]: ({ state, params, body }) => {
    const p = one(state.cmPosts, params.row, 'This post');
    p.approval_status = body.decision;
    return { data: { post_id: p.id, state: body.decision, decided_at: ago(0) } };
  },
  [`POST ${SO}/posts/:row/approval-links`]: ({ state, params }) => {
    const link = {
      id: nextId(),
      post_id: Number(params.row),
      state: 'active',
      view_count: 0,
      created_at: ago(0),
      expires_at: ahead(7 * 24 * 60),
    };
    state.saLinks.push(link);
    return [201, { data: { ...link, url: `https://orkosi.test/review/${link.id}/k9s2` } }];
  },
  [`DELETE ${SO}/posts/:row/approval-links/:link`]: ({ state, params }) => {
    const link = one(state.saLinks, params.link, 'This link');
    link.state = 'revoked';
    return { data: link };
  },
  [`GET ${SO}/post-tags`]: ({ state, query }) => {
    const ids = String(query.post_ids || '')
      .split(',')
      .map(Number);
    return { data: Object.fromEntries(ids.filter((id) => state.saPostTags[id]).map((id) => [id, state.saPostTags[id]])) };
  },
  [`PUT ${SO}/posts/:row/tags`]: ({ state, params, body }) => {
    state.saPostTags[Number(params.row)] = body.tag_ids;
    return { data: { post_id: Number(params.row), tag_ids: body.tag_ids } };
  },
  [`GET ${SO}/links/clicks`]: () => ({ data: [], page: { total: 0 } }),
  [`GET ${SO}/network-options`]: () => ({
    data: {
      networks: [
        {
          platform: 'youtube',
          label: 'YouTube',
          options: [
            { key: 'title', label: 'Title', type: 'text', max: 100 },
            {
              key: 'privacy_status',
              label: 'Privacy',
              type: 'select',
              choices: ['public', 'unlisted', 'private'].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) })),
            },
          ],
        },
      ],
      account_id: null,
    },
  }),
  [`GET ${SO}/posts/:row/youtube/approval`]: ({ params }) => ({ post_id: Number(params.row), waiting: false, targets: [] }),
  [`POST ${SO}/posts/:row/youtube/approve`]: ({ params }) => ({ post_id: Number(params.row), approved: 0, uploaded_now: 0 }),

  // ── plugs on a post ──
  [`GET ${SO}/plugs/options`]: () => ({
    data: {
      networks: [
        {
          platform: 'instagram',
          label: 'Instagram',
          metrics: true,
          comment: true,
          repost: false,
          comment_reason: null,
          repost_reason: 'Instagram has no repost an app can make.',
          metrics_reason: null,
          comment_max_chars: 2200,
        },
      ],
      metrics: [
        { id: 'likes', label: 'likes' },
        { id: 'comments', label: 'comments' },
        { id: 'impressions', label: 'views' },
      ],
      max_window_hours: 168,
    },
  }),
  [`GET ${SO}/plugs`]: ({ state, query }) => {
    const rows = state.saPlugs.filter((p) => !query.post_id || p.post_id === Number(query.post_id));
    return { data: rows, page: { total: rows.length, limit: 50, offset: 0 } };
  },
  [`GET ${SO}/plugs/runs`]: ({ state, query }) => {
    const rows = state.saRuns.filter((r) => !query.post_id || r.post_id === Number(query.post_id));
    return { data: rows, page: { total: rows.length, limit: 25, offset: 0 } };
  },
  [`DELETE ${SO}/plugs/:id`]: ({ state, params }) => {
    one(state.saPlugs, params.id, 'This plug');
    state.saPlugs = state.saPlugs.filter((p) => String(p.id) !== params.id);
    return { data: { deleted: true } };
  },

  // ── the autopilot's press ──
  [`POST ${SO}/autopilot/run-now`]: ({ state }) => {
    const s = state.cmPilot;
    if (!s.enabled)
      return {
        data: {
          result: { product_slug: 'harbor-cafe', created: false, skipped: 'disabled', message: 'The autopilot is off.' },
          autopilot: pilotState(state),
        },
      };
    const made = {
      product_slug: 'harbor-cafe',
      created: true,
      post_id: nextId(),
      account_id: 11,
      network: 'instagram',
      scheduled_at: ahead(900),
      needs_approval: s.mode !== 'publish',
    };
    return {
      data: {
        result: made,
        autopilot: { ...pilotState(state), usage: { ...pilotState(state).usage, today: 1, waiting: made.needs_approval ? 1 : 0 } },
      },
    };
  },
};

function refuseGone() {
  throw refuse(404, 'NOT_FOUND', 'This login is no longer waiting: start again from the network.');
}
