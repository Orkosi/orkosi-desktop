/**
 * api/social-compose.mjs — the routes the Social composer asks beyond the posts themselves (api/comms.mjs has
 * GET/POST /posts, the signatures, the account sets and the tags; api/product.mjs the accounts and the catalogue),
 * in the shapes of the real server's routes/marketing/social-planning.js, social-network-options.js, social-links.js,
 * social-plugs.js and social.js:
 *
 *   GET  /capabilities        ITEM { platforms: { id: { comment, repost, thread, part_max_chars, part_max_media } }, max_parts, max_repeat_days, max_delay_minutes }
 *   POST /queue/next-slot     ITEM { scheduled_at, timezone }; 400 NO_POSTING_TIMES when the product has none
 *   GET  /network-options     ITEM { networks: [{ platform, label, options: [{ key, label, help, type, choices?, max?, default?, requires? }] }], account_id }
 *   POST /links/shorten       ITEM { text, links: [{ code, short_url, original_url }], skipped: [{ url, reason }] } (201 when a link was made)
 *   GET  /plugs/options       ITEM { networks: [{ platform, label, comment, repost, metrics, *_reason, comment_max_chars }], metrics: [{ id, label }], max_window_hours }
 *   POST /plugs               201 ITEM Plug
 *   POST /media               201 RAW { type, url, key, size_bytes, sha256, content_type, filename } (a form with the file)
 *   POST /posts/generate      201 RAW { items: [{ platform, caption, hashtags }], cost }
 */
import { refuse } from './index.mjs';

const SO = '/marketing/social';
const CAP = (thread, max) => ({
  comment: thread !== 'none',
  repost: thread === 'reply',
  thread,
  part_max_chars: thread === 'none' ? null : max,
  part_max_media: thread === 'none' ? 0 : 1,
});

export const seed = () => ({
  scPlugs: [],
  scLinks: 0,
});

export const routes = {
  [`GET ${SO}/capabilities`]: () => ({
    data: {
      platforms: {
        facebook: CAP('comment', 8000),
        instagram: CAP('comment', 2200),
        x: CAP('reply', 280),
        threads: CAP('reply', 500),
        bluesky: CAP('reply', 300),
        mastodon: CAP('reply', 500),
        linkedin: CAP('comment', 1250),
        youtube: CAP('none'),
        tiktok: CAP('none'),
        pinterest: CAP('none'),
      },
      max_parts: 25,
      max_repeat_days: 365,
      max_delay_minutes: 1440,
    },
  }),
  [`POST ${SO}/queue/next-slot`]: ({ state }) => {
    if (!state.cmTimes?.slots?.length) throw refuse(400, 'NO_POSTING_TIMES', 'This product has no posting times yet');
    const [slot] = state.cmTimes.slots;
    const at = new Date();
    at.setDate(at.getDate() + ((slot.weekday - at.getDay() + 7) % 7 || 7));
    const [h, m] = slot.time.split(':').map(Number);
    at.setHours(h, m, 0, 0);
    return { data: { scheduled_at: at.toISOString(), timezone: state.cmTimes.timezone } };
  },
  [`GET ${SO}/network-options`]: ({ query }) => ({
    data: {
      account_id: query.account_id ? Number(query.account_id) : null,
      networks: [
        {
          platform: 'x',
          label: 'X',
          options: [
            {
              key: 'reply_settings',
              label: 'Who can reply',
              help: 'Everyone, the accounts you follow, or only the accounts you mention.',
              type: 'select',
              default: 'everyone',
              choices: [
                { id: 'everyone', label: 'Everyone' },
                { id: 'following', label: 'Accounts you follow' },
                { id: 'mentionedUsers', label: 'Only accounts you mention' },
              ],
            },
          ],
        },
        {
          platform: 'facebook',
          label: 'Facebook Page',
          options: [
            {
              key: 'published',
              label: 'Visible on the Page',
              help: 'Off, the post is kept unpublished on the Page.',
              type: 'boolean',
              default: true,
            },
            { key: 'link_title', label: 'Link title', help: 'The words shown over the link card.', type: 'text', max: 100 },
          ],
        },
      ],
    },
  }),
  [`POST ${SO}/links/shorten`]: ({ body, state, origin }) => {
    const links = [];
    const text = String(body.text || '').replace(/https?:\/\/[^\s<>"'`]+/g, (url) => {
      if (/\/l\/[A-Za-z0-9]{6,}/.test(url)) return url;
      state.scLinks += 1;
      const code = `s${String(state.scLinks).padStart(5, '0')}`;
      const short = `${origin}/l/${code}`;
      links.push({ code, short_url: short, original_url: url });
      return short;
    });
    return [links.length ? 201 : 200, { data: { text, links, skipped: [] } }];
  },
  [`GET ${SO}/plugs/options`]: () => ({
    data: {
      networks: [
        {
          platform: 'facebook',
          label: 'Facebook Page',
          comment: true,
          repost: false,
          metrics: true,
          comment_reason: null,
          repost_reason: 'Facebook Page has no repost an app can make.',
          metrics_reason: null,
          comment_max_chars: 8000,
        },
        {
          platform: 'x',
          label: 'X',
          comment: true,
          repost: true,
          metrics: true,
          comment_reason: null,
          repost_reason: null,
          metrics_reason: null,
          comment_max_chars: 280,
        },
        {
          platform: 'youtube',
          label: 'YouTube',
          comment: false,
          repost: false,
          metrics: true,
          comment_reason: 'Nothing is written on YouTube without a person.',
          repost_reason: 'YouTube has no repost an app can make.',
          metrics_reason: null,
          comment_max_chars: null,
        },
      ],
      metrics: [
        { id: 'likes', label: 'likes' },
        { id: 'comments', label: 'comments' },
        { id: 'shares', label: 'shares' },
        { id: 'video_views', label: 'video views' },
        { id: 'impressions', label: 'impressions' },
      ],
      max_window_hours: 720,
    },
  }),
  [`POST ${SO}/plugs`]: ({ body, state }) => {
    if (!body.post_id && !body.account_id) throw refuse(400, 'INVALID_PLUG', 'Name the post or the account the plug watches.');
    const made = {
      id: 900 + state.scPlugs.length + 1,
      product_slug: 'harbor-cafe',
      name: body.name || `${body.threshold} ${body.metric} on ${body.platform}: ${body.action}`,
      platform: body.platform,
      account_id: body.account_id || null,
      post_id: body.post_id || null,
      metric: body.metric,
      threshold: body.threshold,
      window_hours: body.window_hours,
      action: body.action,
      comment_text: body.comment_text || null,
      repost_account_id: body.repost_account_id || null,
      status: 'active',
      fired_count: 0,
      failed_count: 0,
      last_fired_at: null,
      created_at: new Date().toISOString(),
    };
    state.scPlugs.push(made);
    return [201, { data: made }];
  },
  [`POST ${SO}/media`]: ({ files, origin }) => {
    const file = files.find((f) => f.field === 'file');
    if (!file) throw refuse(400, 'VALIDATION', 'file is required (multipart field "file")');
    const type = /^video\//.test(file.type) ? 'video' : 'image';
    return [
      201,
      {
        type,
        url: `${origin}/api/media/logos/harbor.png`,
        key: `social/${file.name}`,
        size_bytes: file.size,
        sha256: null,
        content_type: file.type,
        filename: file.name,
      },
    ];
  },
  [`POST ${SO}/posts/generate`]: ({ body }) => {
    if (!String(body.topic || '').trim()) throw refuse(400, 'VALIDATION', 'topic is required');
    const platforms = body.platforms?.length ? body.platforms : ['facebook'];
    return [
      201,
      {
        items: platforms.slice(0, Number(body.count) || 3).map((platform) => ({
          platform,
          caption: `${body.topic.trim()}: the first cup is on us this Saturday at the harbor.`,
          hashtags: ['harborcafe', 'coffee'],
          within_limit: true,
        })),
        cost: { cents: 2 },
      },
    ];
  },
};
