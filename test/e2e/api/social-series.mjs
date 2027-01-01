/**
 * api/social-series.mjs — the routes the Series tab of Social asks for, in the shapes of the real server
 * (backend/routes/marketing/social-series.js, services/marketing/social-series-settings.js): the state of a product
 * (its series, the forms, the accounts with what each takes, the options), the estimate of a draft, the subjects
 * suggested for the product, a series created off, changed, switched on (refused with everything that is missing,
 * in the flat body the marketing routes refuse with) and removed, its pieces, and the words of its next piece.
 * The prices are the stand-in's own round numbers: the app writes none of them.
 */
import { refuse } from './index.mjs';
import { one, page } from './comms.mjs';

/** A picture a piece made, held in the page itself: a small square of one colour. */
const THUMB =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#8a5a3c"/></svg>');

const SO = '/marketing/social';
const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
const ahead = (hours) => new Date(Date.now() + hours * 3600000).toISOString();

const form = (id, label, summary, media, more = {}) => ({
  id,
  label,
  summary,
  needs_source: false,
  source_dated: false,
  needs_owner_material: false,
  media,
  default_medium: media[0],
  ...more,
});
const ALL = ['video', 'presenter', 'image', 'story'];
const FORMS = [
  form('spoken_explainer', 'Spoken explainer', 'A presenter explains one thing your customers ask about, to the camera.', [
    'presenter',
    'video',
  ]),
  form('trade_tip', 'Tip of the trade', 'One practical tip from your field that someone can use the same day.', ALL),
  form(
    'history',
    'History of a person or a business',
    'The story of someone or something that shaped your field, told from a source.',
    ALL,
    {
      needs_source: true,
    },
  ),
  form(
    'historical_fact',
    'Historical fact',
    'One fact from the past of your field, with where it comes from.',
    ['image', 'video', 'presenter', 'story'],
    {
      needs_source: true,
    },
  ),
  form('market_news', 'News of the market', 'What happened in your market, from a dated source, said in a few sentences.', ALL, {
    needs_source: true,
    source_dated: true,
  }),
  form('before_after', 'Before and after', 'How something stands before and after what you offer, from your own facts.', [
    'image',
    'video',
    'story',
  ]),
  form('question_answered', 'A question answered', 'One question your customers have, and the answer.', ALL),
  form('product_moment', 'Product moment', 'One moment of your product or service at work.', ['image', 'video', 'story']),
  form('customer_story', 'Customer story', 'A story of one of your customers, told only from what you gave.', ALL, {
    needs_owner_material: true,
  }),
  form('owner_quote', 'A quote of yours', 'A sentence from your own material, set as a picture or spoken.', ['image', 'story', 'video'], {
    needs_owner_material: true,
  }),
];
const MEDIA = [
  { id: 'image', label: 'Picture', filmed: false },
  { id: 'video', label: 'Narrated video', filmed: true },
  { id: 'presenter', label: 'Presenter video', filmed: true },
  { id: 'story', label: 'Story', filmed: false },
];
const PRICE = { image: 12, story: 12, presenter: 90 };

/** What a draft costs: a picture 12, a presenter video 90, a narrated video a picture for every six seconds and its voice. */
function estimateOf(s) {
  const days = Array.isArray(s.weekdays) && s.weekdays.length ? s.weekdays.length : 7;
  const perWeek = Number((days / Math.max(1, Number(s.every_days) || 1)).toFixed(1));
  const seconds = Number(s.length_seconds) || 15;
  const per = (s.media || []).map((medium) => {
    const filmed = MEDIA.find((m) => m.id === medium)?.filmed;
    const credits = medium === 'video' ? Math.ceil(seconds / 6) * 12 + (s.voice === false ? 0 : 4) : PRICE[medium];
    return { medium, seconds: filmed ? seconds : null, credits, blocked: null, parts: [] };
  });
  const piece = per.length ? Math.round(per.reduce((sum, p) => sum + p.credits, 0) / per.length) : null;
  const week = piece == null ? null : Math.round(piece * perWeek);
  return {
    per_piece: per,
    pieces_per_week: perWeek,
    credits_per_piece: piece,
    dearest_piece_credits: per.length ? Math.max(...per.map((p) => p.credits)) : null,
    credits_per_week: week,
    suggested_ceiling_credits: week == null ? null : Math.ceil(week * 1.25),
    unpriced: false,
  };
}

/** Everything a series still lacks before it may be switched on, each in the owner's words. */
function missingOf(s, state) {
  const lacks = [];
  const est = estimateOf(s);
  if (!String(s.subject || '').trim()) lacks.push({ code: 'SERIES_SUBJECT', message: 'Say what the series is about.' });
  const formOf = FORMS.find((f) => f.id === s.form_id);
  if (formOf?.needs_owner_material && !String(s.owner_material || '').trim())
    lacks.push({ code: 'SERIES_MATERIAL', message: 'This form says only what you give it. Add your own material.' });
  const chosen = state.ssAccounts.filter((a) => (s.account_ids || []).includes(a.id));
  if (!chosen.length) lacks.push({ code: 'SERIES_ACCOUNTS', message: 'Choose at least one account for the series to post to.' });
  else if (!chosen.some((a) => a.usable && a.takes.some((m) => s.media.includes(m))))
    lacks.push({ code: 'SERIES_ACCOUNT_MEDIUM', message: 'None of the chosen accounts takes what this series makes.' });
  if (s.weekly_ceiling_credits == null)
    lacks.push({ code: 'SERIES_CEILING', message: 'Set a weekly ceiling: a series spends credits without a click.' });
  else if (est.dearest_piece_credits != null && s.weekly_ceiling_credits < est.dearest_piece_credits)
    lacks.push({
      code: 'SERIES_CEILING_LOW',
      message: `One piece is expected to cost about ${est.dearest_piece_credits} credits. The ceiling is below that.`,
    });
  return lacks;
}

const shown = (s, state) => ({
  ...s,
  form: FORMS.find((f) => f.id === s.form_id),
  estimate: estimateOf(s),
  missing: missingOf(s, state),
  spent_this_week: {
    credits: state.ssPieces.filter((p) => p.series_id === s.id).reduce((sum, p) => sum + p.credits, 0),
    pieces: state.ssPieces.filter((p) => p.series_id === s.id && p.status === 'made').length,
  },
  paused: null,
});

const boardOf = (state) => ({
  platform_enabled: true,
  forms: FORMS,
  series: state.ssSeries.map((s) => shown(s, state)),
  accounts: state.ssAccounts,
  options: {
    media: MEDIA,
    lengths_seconds: [10, 15, 30, 45, 60],
    // the plan of this workspace renders a video of 15 seconds at most; the longer ones are another plan's
    lengths: [10, 15, 30, 45, 60].map((seconds) =>
      seconds <= 15
        ? { seconds, blocked: null, plan: null }
        : { seconds, blocked: 'Your plan makes videos of up to 15 seconds.', plan: 'Enterprise' },
    ),
    languages: [
      { code: 'en', label: 'English' },
      { code: 'pt', label: 'Portuguese' },
    ],
    music: [
      { id: 'lyria', label: 'Made for your brand', description: '', credits: 8, composed: true },
      { id: 'calm-piano', label: 'Calm piano', description: '', credits: 0, composed: false },
    ],
    modes: ['approve', 'publish'],
    every_days: { min: 1, max: 30 },
  },
  limits: { max_series: 10, max_waiting_pieces: 3 },
  plan: { tier: 'pro', tier_name: 'Pro', included: true },
});

const FIELDS = [
  'name',
  'subject',
  'context',
  'owner_material',
  'media',
  'every_days',
  'weekdays',
  'length_seconds',
  'captions',
  'voice',
  'brand_logo',
  'end_card',
  'picture_headline',
  'music',
  'language',
  'picture_style',
  'account_ids',
  'mode',
  'weekly_ceiling_credits',
];
const taken = (body) => Object.fromEntries(FIELDS.filter((k) => k in body).map((k) => [k, body[k]]));

export const seed = () => ({
  ssAccounts: [
    {
      id: 21,
      network: 'instagram',
      name: 'Harbor Cafe',
      handle: 'harborcafe',
      takes: ['image', 'video', 'presenter', 'story'],
      usable: true,
      reason: null,
    },
    { id: 22, network: 'tiktok', name: 'Harbor Cafe', handle: 'harborcafe', takes: ['video', 'presenter'], usable: true, reason: null },
    {
      id: 16,
      network: 'facebook',
      name: 'Harbor Cafe',
      handle: 'harborcafe',
      takes: ['image', 'video'],
      usable: false,
      reason: 'its sign-in ended',
    },
  ],
  ssSeries: [
    {
      id: 31,
      form_id: 'historical_fact',
      name: 'Coffee, a fact a day',
      subject: 'One fact from the history of coffee and of the harbor it came through',
      context: '',
      owner_material: '',
      media: ['image'],
      every_days: 1,
      weekdays: [1, 3, 5],
      length_seconds: null,
      captions: true,
      voice: true,
      brand_logo: false,
      end_card: true,
      voice_id: null,
      presenter_id: null,
      language: null,
      picture_style: null,
      account_ids: [21],
      mode: 'approve',
      weekly_ceiling_credits: 45,
      enabled: true,
      next_due_at: ahead(20),
      last_piece_at: ago(28),
    },
  ],
  ssPieces: [
    {
      // a piece posted to two networks: each post is read on its own, and the picture it made stands beside it
      id: 72,
      series_id: 31,
      medium: 'image',
      status: 'made',
      subject: 'Why espresso is served with water',
      due_at: ago(4),
      credits: 12,
      reason: null,
      sources: [],
      post: {
        id: 502,
        network: 'instagram',
        status: 'published',
        waiting_for_approval: false,
        scheduled_at: null,
        published_at: ago(3),
        media: [{ url: THUMB, type: 'image' }],
      },
      posts: [
        { id: 502, network: 'instagram', status: 'published', waiting_for_approval: false, scheduled_at: null, published_at: ago(3) },
        { id: 503, network: 'tiktok', status: 'scheduled', waiting_for_approval: false, scheduled_at: ahead(2), published_at: null },
      ],
    },
    {
      id: 71,
      series_id: 31,
      medium: 'image',
      status: 'made',
      subject: 'The first coffee house of the harbor opened in 1652',
      due_at: ago(28),
      credits: 12,
      reason: null,
      sources: [
        { title: 'Coffee houses of the old port', url: 'https://museum.example/coffee', site: 'museum.example', published_at: null },
      ],
      figures: [{ figure: '1652', sources: [{ site: 'museum.example', published_at: null }] }],
      post: { id: 501, status: 'scheduled', waiting_for_approval: true, scheduled_at: ahead(5), published_at: null },
    },
    {
      id: 70,
      series_id: 31,
      medium: 'image',
      status: 'no_source',
      subject: 'How sailors brewed coffee at sea',
      due_at: ago(76),
      credits: 0,
      reason: 'No page that can be named supports it. Also tried: Coffee rations of the navy; The galley stove.',
      sources: [],
      post: null,
    },
  ],
  ssNext: 32,
});

export const routes = {
  [`GET ${SO}/series`]: ({ state }) => ({ data: boardOf(state) }),
  [`POST ${SO}/series/estimate`]: ({ body }) => ({ data: estimateOf(body) }),
  [`POST ${SO}/series/suggestions`]: () => ({
    data: {
      suggestions: [
        { subject: 'How the morning queue at a small cafe is kept short', why: 'Your product says it serves the harbor before work.' },
        { subject: 'What makes a flat white different from a latte', why: 'It is the drink your menu names first.' },
        { subject: 'Keeping beans fresh at home', why: 'Your shop sells beans by the bag.' },
      ],
    },
  }),
  [`POST ${SO}/series`]: ({ state, body }) => {
    const made = {
      voice_id: null,
      presenter_id: null,
      ...taken(body),
      id: (state.ssNext += 1) - 1,
      form_id: body.form_id,
      enabled: false, // a new series is always saved off
      next_due_at: null,
      last_piece_at: null,
    };
    state.ssSeries.push(made);
    return [201, { data: shown(made, state) }];
  },
  [`PATCH ${SO}/series/:row`]: ({ state, params, body }) => {
    const s = one(state.ssSeries, params.row, 'This series');
    const next = { ...s, ...taken(body), ...('enabled' in body ? { enabled: body.enabled === true } : {}) };
    if (next.enabled) {
      const lacks = missingOf(next, state);
      if (lacks.length)
        throw Object.assign(new Error(lacks[0].message), {
          status: 400,
          body: { error: lacks[0].message, code: lacks[0].code, missing: lacks },
        });
    }
    Object.assign(s, next, { next_due_at: next.enabled ? s.next_due_at || ahead(1) : null });
    return { data: shown(s, state) };
  },
  [`DELETE ${SO}/series/:row`]: ({ state, params }) => {
    const s = one(state.ssSeries, params.row, 'This series');
    state.ssSeries = state.ssSeries.filter((x) => x !== s);
    return { data: { id: s.id, removed: true } };
  },
  [`GET ${SO}/series/:row/pieces`]: ({ state, params, query }) => {
    one(state.ssSeries, params.row, 'This series');
    return page(
      state.ssPieces.filter((p) => String(p.series_id) === String(params.row)),
      {},
      query,
    );
  },
  [`POST ${SO}/series/:row/next-piece`]: ({ state, params, body }) => {
    const s = one(state.ssSeries, params.row, 'This series');
    if (!s.media.includes(body.medium)) throw refuse(400, 'SERIES_MEDIA', 'This series does not make that.');
    if (FORMS.find((f) => f.id === s.form_id)?.source_dated)
      return {
        data: {
          outcome: 'no_source',
          subject: 'Coffee prices this week',
          reason: 'no_recent_source',
          message: 'No source dated inside the rhythm of the series names it.',
        },
      };
    return {
      data: {
        outcome: 'written',
        subject: 'How the morning queue at a small cafe is kept short',
        medium: body.medium,
        seconds: body.medium === 'image' ? null : 15,
        language: 'en',
        script: {
          lines:
            body.medium === 'image'
              ? []
              : [
                  'The queue is longest at ten to nine.',
                  'Take the order at the door, not at the till.',
                  'The cup is ready when the card is.',
                ],
          headline: body.medium === 'image' ? 'Order at the door, pay at the till' : '',
          subline: body.medium === 'image' ? 'The cup is ready when the card is' : '',
          scenes: ['A small cafe counter in morning light, a row of cups ready'],
        },
        captions: {
          instagram: 'Ten to nine is the longest queue of the day. Here is how we keep it short.',
          tiktok: 'The queue trick every small cafe can use.',
        },
        hashtags: ['coffee', 'smallbusiness'],
        sources: [],
        // a number of the business's own record: no source carried it
        figures: [{ figure: '9', sources: [] }],
      },
    };
  },
};
