/**
 * api/brand.mjs — the routes of Brand kit, Social & sharing and the creative pages, in the shapes the real server
 * answers. What the server publishes for everybody (kinds of picture, voices, looks, templates) is in
 * brand-catalogue.json, read from the real routes and cut to a few of each; what belongs to a product is written here,
 * for Harbor Cafe. The studio refuses in its own flat words (`{ error: 'sentence', code }`), so its refusals are
 * answered that way. A piece that was started is finished after it was read twice, so a run sees it being made.
 */
import fs from 'node:fs';
import path from 'node:path';
import { APP } from './core.mjs';
import { file, refuse } from './index.mjs';

const CATALOGUE = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'brand-catalogue.json'), 'utf8'));
const uuid = (n) => `0a1b2c3d-0000-4000-9000-${String(n).padStart(12, '0')}`;
const DAY = '2026-12-20T10:00:00.000Z';

/** A flat picture with a word on it: what stands for a file of the media store, which a run does not have. */
const drawn = (words, ground = '#0b4f6c', ink = '#f4efe6', w = 1200, h = 630) =>
  `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${ground}"/><text x="50%" y="52%" text-anchor="middle" font-family="sans-serif" font-size="${Math.round(h / 8)}" fill="${ink}">${words}</text></svg>`,
  ).toString('base64')}`;

/** The same picture as bytes, for a route that answers the picture itself. */
const bytesOf = (dataUrl) => Buffer.from(dataUrl.split(',')[1], 'base64');

const media = (n, kind, variant, theme, extra = {}) => ({
  id: uuid(100 + n),
  product_slug: 'harbor-cafe',
  kind,
  variant,
  theme,
  subject_type: 'product',
  subject_ref: null,
  title: null,
  key: `tenants/harbor/brand/${variant}-${theme}.svg`,
  url: drawn('Harbor Cafe', theme === 'dark' ? '#102a35' : '#e8dcc6', theme === 'dark' ? '#f4efe6' : '#102a35'),
  width: 1200,
  height: 630,
  bytes: 48120,
  source: 'auto',
  metadata: {},
  alt_text: null,
  stale: false,
  created_at: DAY,
  updated_at: DAY,
  ...extra,
});

const piece = (n, kind, extra = {}) => ({
  id: uuid(200 + n),
  app_id: APP,
  product_slug: 'harbor-cafe',
  kind,
  status: 'succeeded',
  prompt: 'Two coffees on a wooden table by the water, early light',
  brand_aware: true,
  preset: kind === 'video' ? 'landscape' : 'hero',
  quality: kind === 'video' ? 'fast' : 'final',
  variations: 1,
  options: { progress: { stage: 'done' } },
  outputs: [
    {
      index: 0,
      key: `tenants/harbor/creative/${n}.webp`,
      url: drawn('Morning by the water', '#0b4f6c', '#f4efe6', 1600, 900),
      poster_url: kind === 'video' ? drawn('Morning by the water', '#0b4f6c', '#f4efe6', 1280, 720) : undefined,
      width: 1600,
      height: 900,
      bytes: 214000,
      alt_text: 'Two coffees on a table by the water',
      media_asset_id: null,
    },
  ],
  estimate_cents: 13,
  charged_cents: 12,
  debited_cents: 12,
  error_code: null,
  error_message: null,
  created_at: DAY,
  finished_at: DAY,
  ...extra,
});

const card = (n, angle, hook) => ({
  id: uuid(300 + n),
  product_slug: 'harbor-cafe',
  batch_id: uuid(390),
  format_id: CATALOGUE.formats.formats[0].id,
  angle,
  hook,
  cta: 'Come by today',
  script: [
    { index: 0, role: 'hook', seconds: 4, visual: 'A hand puts a cup down by the window', voice: null, on_screen: hook },
    { index: 1, role: 'proof', seconds: 5, visual: 'The water, seen over the cup', voice: null, on_screen: null },
  ],
  scores: { hook: 4, product: 4, proof: 3, cta: 4, brand: 4, total: 19, notes: [] },
  status: 'draft',
  source: 'model',
  generation_id: null,
  created_at: DAY,
});

const node = (id, type, x, y, w, h, extra = {}) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  rotation: 0,
  z: 1,
  name: '',
  locked: false,
  hidden: false,
  ...extra,
});

export const seed = () => ({
  brandKit: {
    name: 'Harbor Cafe',
    tagline: 'Coffee by the water',
    description: 'The website of a cafe by the harbor.',
    logo_url: drawn('Harbor', 'none', '#c0682f', 480, 160),
    logo_mark_url: drawn('H', '#0b4f6c', '#f4efe6', 160, 160),
    favicon_url: drawn('H', '#0b4f6c', '#f4efe6', 64, 64),
    colors: { primary: '#0B4F6C', accent: '#C0682F' },
    font: 'Manrope',
    font_secondary: 'Inter',
    typography: { heading: 'Manrope', body: 'Inter', set: true, source: 'identity', proposed: null },
    ui_framework: 'shadcn',
    icon_library: null,
    ui_stack: { set: false, source: null },
    social_style: 'poster',
  },
  brandLogo: 'uploaded',
  brandLook: structuredClone(CATALOGUE.look),
  brandWorld: { ...CATALOGUE.world.picture_world, set: true, source: 'inferred' },
  brandLayout: 'full-picture',
  brandReferences: [
    {
      id: 7,
      address: 'https://quay-books.example/',
      host: 'quay-books.example',
      in_use: false,
      read_at: DAY,
      description: 'A quiet page: one column, a large serif headline and a lot of room around it.',
      measures: {
        palette: { ground: '#fbf7ef', text: '#22201c', accent: '#8a3b2a' },
        type: {
          sizes: { h1: 64, body: 18 },
          families: { heading: 'Playfair Display', body: 'Lora' },
          weights: { heading: 600, body: 400 },
        },
        first_view: { columns: 1, picture: 'below', align: 'centre' },
        spacing: { word: 'airy', section_y: 120, gap: 32 },
        radius: { word: 'square', px: 0 },
      },
      not_read: [],
    },
  ],
  adsLook: { instructions: '', settings: {}, read: null, saved_at: DAY, steered: false, files: [] },
  brandMedia: [
    media(1, 'og', 'og', 'light', { stale: true }),
    media(2, 'og', 'og', 'dark'),
    media(3, 'social_card', 'x_card', 'light'),
    media(4, 'social_card', 'square', 'light', { width: 1080, height: 1080 }),
    media(5, 'thumbnail', 'favicon', 'light', { width: 512, height: 512 }),
    media(6, 'generated', 'hero', 'light', { subject_type: 'custom', title: 'Two coffees on a table by the water', source: 'manual' }),
  ],
  brandPieces: [
    piece(1, 'image'),
    piece(2, 'image', {
      status: 'failed',
      outputs: [],
      debited_cents: 0,
      charged_cents: 0,
      error_code: 'PROVIDER',
      error_message: 'The studio was busy and did not finish this picture. Nothing was charged.',
    }),
    piece(3, 'video', {
      prompt: 'The day at Harbor Cafe',
      options: {
        shots: [{ prompt: 'The door opens' }, { prompt: 'The first cup is poured' }],
        duration_seconds: 6,
        end_card: true,
        progress: { stage: 'done' },
      },
      outputs: [
        {
          index: 0,
          key: 'tenants/harbor/creative/3.mp4',
          url: '',
          poster_url: drawn('The day at Harbor Cafe', '#0b4f6c', '#f4efe6', 1280, 720),
          width: 1280,
          height: 720,
          bytes: 1457034,
          duration_seconds: 14,
          media_asset_id: uuid(150),
          clips: [
            { index: 0, seconds: 6 },
            { index: 1, seconds: 6 },
          ],
        },
      ],
      debited_cents: 98,
      copy: {
        title: 'A day at Harbor Cafe',
        captions: { instagram: 'The first cup, by the water.', x: 'The first cup, by the water.' },
        hashtags: { instagram: ['#harborcafe', '#coffee'], x: ['#harborcafe'] },
      },
    }),
  ],
  brandCards: [card(1, 'The view is the reason', 'Your desk has no view')],
  brandBoards: [
    {
      id: uuid(400),
      name: 'Summer terrace',
      product_slug: 'harbor-cafe',
      revision: 3,
      doc: {
        nodes: [
          node('f1', 'frame', 0, 0, 480, 480, { z: 0, text: 'Square post', preset: 'square' }),
          node('i1', 'image', 24, 24, 432, 270, {
            key: 'tenants/harbor/creative/terrace.webp',
            url: drawn('Terrace', '#0b4f6c', '#f4efe6', 1600, 1000),
            natural_w: 1600,
            natural_h: 1000,
            name: 'The terrace',
            z: 2,
          }),
          node('t1', 'text', 24, 320, 432, 60, {
            text: 'The terrace is open',
            font_size: 40,
            weight: 'bold',
            align: 'left',
            color: '#c0682f',
            z: 3,
          }),
          node('n1', 'note', 520, 24, 200, 120, { text: 'Try it with evening light', z: 4 }),
        ],
        pending: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      },
      messages: [
        { id: 'a', role: 'user', text: 'Make the headline larger', at: DAY },
        { id: 'b', role: 'assistant', text: 'The headline is larger now.', at: DAY },
      ],
      created_at: DAY,
      updated_at: DAY,
    },
  ],
  brandRuns: [],
  brandCount: 500,
});

const next = (state) => uuid((state.brandCount += 1));
const find = (list, id, words) => {
  const row = list.find((r) => String(r.id) === String(id));
  if (!row) throw refuse(404, 'NOT_FOUND', words);
  return row;
};
const seedOf = (state) => ({
  brand: {
    name: 'Harbor Cafe',
    tagline: state.brandKit.tagline,
    palette: state.brandKit.colors,
    tone: 'warm, plain, unhurried',
    look: '',
    resolvable: true,
  },
  product: {
    name: 'Harbor Cafe',
    tagline: state.brandKit.tagline,
    description: 'A cafe by the harbor with a terrace on the water',
    category: 'cafe',
    audience: 'people who work nearby',
    differentiator: 'Every table sees the water',
    features: ['Order ahead', 'Terrace tables'],
  },
});
const kitOf = (state) => ({
  data: {
    ...state.brandKit,
    social: {
      style: state.brandKit.social_style,
      set: true,
      source: 'product',
      options: CATALOGUE.cardLooks.map((o) => ({ ...o, current: o.key === state.brandKit.social_style })),
    },
  },
});
const deskOf = (state) => {
  const { files, ...saved } = state.adsLook;
  return {
    data: {
      product: { slug: 'harbor-cafe', name: 'Harbor Cafe' },
      ...CATALOGUE.desk,
      fields: { ...CATALOGUE.desk.fields, ...saved.settings },
      saved,
      files,
    },
  };
};
const optionsOf = (kind, state) => ({
  data: { ...CATALOGUE[kind], brand: { name: 'Harbor Cafe', resolvable: true }, idea_seed: seedOf(state) },
});

const listPieces =
  (kind) =>
  ({ query, state }) => {
    const rows = query.product_slug === 'harbor-cafe' ? state.brandPieces.filter((p) => p.kind === kind) : [];
    const [limit, offset] = [Number(query.limit) || 24, Number(query.offset) || 0];
    return { data: rows.slice(offset, offset + limit), meta: { total: rows.length, limit, offset } };
  };
const onePiece = ({ params, state, origin }) => {
  const row = find(state.brandPieces, params.id, 'Generation not found');
  if (row.status === 'queued') row.status = 'running';
  else if (row.status === 'running') {
    const ready = piece(9, row.kind);
    // (a made file has a public address, as on the real store: what "Download" keeps is read from there)
    const key = `made-${row.id}.svg`;
    state.storage = { ...state.storage, [key]: { type: 'image/svg+xml', data: bytesOf(ready.outputs[0].url) } };
    ready.outputs[0].url = `${origin}/storage/${key}`;
    Object.assign(row, { status: 'succeeded', outputs: ready.outputs, debited_cents: row.estimate_cents });
  }
  return { data: row };
};
/** A clip made from the person's own file: what it still lacks is refused, and the files are kept on the piece. */
const TYPES = CATALOGUE.engines.types;
const lacksOf = (body) => {
  const type = TYPES.find((t) => t.id === body.video_type && t.starts_from.transform);
  const has = { first_frame: body.source_image_key, clip: body.source_clip_key, voice_track: body.voice_track_key, script: body.prompt };
  if (!type || body.actor_ad) return null;
  const { needs, needs_one: one } = type.starts_from;
  return [...needs.filter((k) => !has[k]), ...(one.length && !one.some((k) => has[k]) ? one : [])];
};
const KINDS = Object.fromEntries(CATALOGUE.videos.inputs.map((i) => [i.kind, i]));
const WORDS = { first_frame: 'picture', clip: 'video clip', voice_track: 'voice recording' };

const start =
  (kind) =>
  ({ body, state }) => {
    // (the plan's word, as the server says it when the credits do not cover the most a request can cost)
    if (/no credits left/i.test(body.prompt || ''))
      return [402, { error: 'You need 13 credits for this and have 4.', code: 'INSUFFICIENT_CREDITS' }];
    const lacks = lacksOf(body);
    if (lacks?.length) return [400, { error: `This type of video needs ${lacks.join(', ')}.`, code: 'VALIDATION' }];
    const row = {
      ...piece(0, kind),
      id: next(state),
      status: 'queued',
      prompt: body.prompt || body.shots?.[0]?.prompt || '',
      preset: body.preset,
      quality: body.quality,
      variations: body.variations || 1,
      brand_aware: body.brand_aware !== false,
      options: {
        shots: body.shots,
        use_case: body.use_case || null,
        duration_seconds: body.duration_seconds,
        actor_ad: body.actor_ad,
        ...(lacks
          ? {
              transform: true,
              video_type: body.video_type,
              script: body.prompt || null,
              source_image_key: body.source_image_key,
              source_clip_key: body.source_clip_key,
              voice_track_key: body.voice_track_key,
            }
          : {}),
      },
      outputs: [],
      debited_cents: null,
      created_at: new Date().toISOString(),
    };
    state.brandPieces.unshift(row);
    return [202, { data: row }];
  };
const cancel = ({ params, state }) => {
  const row = find(state.brandPieces, params.id, 'Generation not found');
  if (row.status !== 'queued') return [409, { error: 'It has already started, so it cannot be cancelled.', code: 'NOT_CANCELLABLE' }];
  row.status = 'cancelled';
  row.debited_cents = 0;
  return { data: row };
};
const keep = ({ params, body, state }) => {
  const row = find(state.brandPieces, params.id, 'Generation not found');
  row.outputs[body.index].media_asset_id = next(state);
  return { data: { generation: row, asset: { id: row.outputs[body.index].media_asset_id } } };
};

const B = '/customer-apps/:app';
const V = '/creative/videos';
const I = '/creative/images';
const C = '/creative/canvas';

export const routes = {
  // ── the kit ──────────────────────────────────────────────────────────────────────────────────────────────────
  'GET /brand-options': () => ({ data: CATALOGUE.brandOptions }),
  [`GET ${B}/brand`]: ({ state }) => kitOf(state),
  [`PATCH ${B}/brand`]: ({ body, state }) => {
    const kit = state.brandKit;
    if (body.tagline && /^test$/i.test(body.tagline))
      throw refuse(400, 'VALIDATION', 'Write a tagline that says something about your business.');
    if (body.primary_color) kit.colors = { ...kit.colors, primary: body.primary_color };
    if (body.accent_color) kit.colors = { ...kit.colors, accent: body.accent_color };
    for (const key of ['logo_url', 'tagline', 'icon_library', 'social_style', 'font', 'font_secondary'])
      if (key in body) kit[key] = body[key];
    kit.typography = { ...kit.typography, heading: kit.font, body: kit.font_secondary };
    return kitOf(state);
  },
  'POST /brand/logo': ({ body }) => {
    if (!body.app_id || !body.data_base64) throw refuse(400, 'VALIDATION', 'Choose an image file.');
    const url = `data:${body.content_type};base64,${body.data_base64}`;
    return [201, { data: { url, key: `tenants/harbor/${body.file_name}`, size_bytes: 900, content_type: body.content_type } }];
  },
  [`GET ${B}/brand/logo-options`]: ({ state }) => ({
    data: {
      active: state.brandLogo,
      generated: { available: true, preview_url: drawn('Harbor Cafe', 'none', '#0b4f6c', 480, 160), origin: 'orkosi' },
      uploaded: { available: true, preview_url: state.brandKit.logo_url, origin: 'owner' },
    },
  }),
  [`POST ${B}/brand/logo-choice`]: ({ body, state }) => {
    state.brandLogo = body.source;
    return { data: { active: body.source } };
  },
  [`GET ${B}/brand/showcase`]: () => ({
    data: {
      image: { kind: 'image', src: drawn('Harbor Cafe'), poster: null, width: 1200, height: 630, source: 'kit', made_at: DAY },
      video: null,
      converts: null,
      product_slug: 'harbor-cafe',
      product_name: 'Harbor Cafe',
    },
  }),
  [`GET ${B}/brand/kit`]: () => ({
    data: {
      kit: null,
      built_at: DAY,
      references: {
        logo: { url: drawn('H', '#0b4f6c', '#f4efe6', 300, 200) },
        site: [{ url: drawn('Home page', '#e8dcc6', '#102a35', 1280, 800), viewport: 'desktop' }],
      },
    },
  }),

  // ── the look of the site ─────────────────────────────────────────────────────────────────────────────────────
  [`GET ${B}/brand/look`]: ({ state }) => ({ data: state.brandLook }),
  [`POST ${B}/brand/look/estimate`]: ({ body, state }) => {
    const look = state.brandLook.options.find((o) => o.family === body.look);
    return {
      data: {
        changed: !look.current,
        free: ['the logo files', 'the social cards'],
        pictures: 3,
        credits: 120,
        low: 80,
        high: 190,
        typefaces: {
          own: false,
          now: { heading: 'Manrope', body: 'Inter' },
          look: { heading: look.typography.display, body: look.typography.body },
        },
      },
    };
  },
  [`PUT ${B}/brand/look`]: ({ body, state }) => {
    for (const o of state.brandLook.options) o.current = o.family === body.look;
    const o = state.brandLook.options.find((x) => x.current);
    state.brandLook.present = {
      family: o.family,
      name: o.name,
      ground: o.tokens.bg,
      button: o.tokens.primary,
      headline: o.typography.display,
      body: o.typography.body,
      tokens: o.tokens,
    };
    return { data: { look: o.family, task_id: body.redraw ? 4412 : null } };
  },
  [`GET ${B}/brand/picture-world`]: ({ state }) => ({
    data: {
      picture_world: state.brandWorld,
      options: CATALOGUE.world.options.map((o) => ({ ...o, current: o.id === state.brandWorld.key })),
      families: CATALOGUE.world.families,
    },
  }),
  [`POST ${B}/brand/picture-world/estimate`]: () => ({ data: { credits: 140, low: 90, high: 210 } }),
  [`PUT ${B}/brand/picture-world`]: ({ body, state }) => {
    const o = CATALOGUE.world.options.find((x) => x.id === body.world);
    state.brandWorld = { ...o, key: o.id, set: true, source: 'owner' };
    return { data: { picture_world: state.brandWorld, task_id: body.redraw ? 4413 : null } };
  },
  [`GET ${B}/brand/landing-template`]: ({ state }) => {
    const options = [
      ['full-picture', 'Full picture', 'Your headline on one picture that fills the first view, then your offer in plain bands.'],
      ['split-view', 'Split view', 'Your headline on one side, your picture on the other.'],
    ].map(([id, label, description]) => ({ id, label, description, preview: drawn(label, '#e8dcc6', '#102a35') }));
    const now = options.find((o) => o.id === state.brandLayout);
    return {
      data: {
        landing_template: { ...now, set: true, source: 'owner', reason_words: 'You chose it.' },
        options,
        kind: 'site',
        page_built: true,
        page_state: 'built',
      },
    };
  },
  [`POST ${B}/brand/landing-template/estimate`]: () => ({ data: { credits: 210, page_built: true } }),
  [`PUT ${B}/brand/landing-template`]: ({ body, state }) => {
    state.brandLayout = body.template;
    return { data: { landing_template: { id: body.template }, task_id: 4414 } };
  },

  // ── references ───────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${B}/design-references`]: ({ state }) => ({
    data: {
      references: state.brandReferences,
      in_use_id: state.brandReferences.find((r) => r.in_use)?.id || null,
      enabled: true,
      max_per_product: 5,
      keeps: "Only measures are kept. None of the other site's words, pictures, logo or code is stored or used.",
    },
  }),
  [`POST ${B}/design-references`]: ({ body, state }) => {
    const host = new URL(body.url).hostname;
    if (host.startsWith('closed')) throw refuse(422, 'SITE_UNREADABLE', `${host} did not open, so its design could not be read.`);
    const reference = { ...state.brandReferences[0], id: 8, address: body.url, host, in_use: false };
    state.brandReferences.push(reference);
    return [201, { data: { reference } }];
  },
  [`PUT ${B}/design-references/:id/use`]: ({ params, body, state }) => {
    for (const r of state.brandReferences) r.in_use = body.in_use && String(r.id) === params.id;
    return { data: { reference: find(state.brandReferences, params.id, 'Reference not found') } };
  },
  [`DELETE ${B}/design-references/:id`]: ({ params, state }) => {
    state.brandReferences = state.brandReferences.filter((r) => String(r.id) !== params.id);
    return { data: { id: params.id }, meta: { deleted: true } };
  },

  // ── the look of the ads ──────────────────────────────────────────────────────────────────────────────────────
  'GET /marketing/look': ({ state }) => deskOf(state),
  'POST /marketing/look/preview': ({ body }) => ({
    data: {
      previews: ['Square', 'Story', 'Wide'].map((label, i) => ({
        id: label.toLowerCase(),
        label,
        ground: ['light', 'brand', 'dark'][i],
        image: drawn('Harbor Cafe', ['#f4efe6', '#0b4f6c', '#102a35'][i], ['#102a35', '#f4efe6', '#f4efe6'][i]),
      })),
      words: {
        text: body.instructions,
        understood: body.instructions ? [{ said: body.instructions, meant: 'square corners' }] : [],
        not_understood: '',
        read: null,
      },
      fields: { ...CATALOGUE.desk.fields, ...body.settings },
      evidence: CATALOGUE.desk.evidence,
      refusals: [],
    },
  }),
  'PUT /marketing/look': ({ body, state }) => {
    Object.assign(state.adsLook, {
      instructions: body.instructions,
      settings: body.settings,
      steered: true,
      saved_at: new Date().toISOString(),
    });
    return deskOf(state);
  },
  'POST /marketing/look/reset': ({ state }) => {
    Object.assign(state.adsLook, { instructions: '', settings: {}, steered: false, saved_at: new Date().toISOString() });
    return deskOf(state);
  },
  'POST /marketing/look/site': ({ state }) => deskOf(state),
  'POST /marketing/look/files': ({ body, files, state }) => {
    if (!files.length) return [400, { error: 'Choose a file to add.' }];
    state.adsLook.files.push({
      key: `tenants/harbor/look/${files[0].name}`,
      kind: body.kind,
      name: files[0].name,
      type: files[0].type,
      url: drawn('Gull', '#e8dcc6', '#0b4f6c', 400, 300),
    });
    return [201, deskOf(state)];
  },
  'DELETE /marketing/look/files': ({ query, state }) => {
    state.adsLook.files = state.adsLook.files.filter((f) => f.key !== query.key);
    // (as the server: only that it is gone, routes/marketing/look.js `deleted(res, key)`; the desk is read again)
    return { data: { id: query.key }, meta: { deleted: true } };
  },
  'GET /marketing/look/mascot/estimate': () => ({ data: { credits: 6, cents: 6 } }),
  'POST /marketing/look/mascot': ({ body, state }) =>
    start('image')({ body: { ...body, prompt: body.idea || 'A mascot', preset: 'square', quality: 'final' }, state }),
  'POST /marketing/look/mascot/keep': ({ state }) => {
    state.adsLook.files.push({
      key: 'tenants/harbor/look/mascot.png',
      kind: 'mascot',
      name: 'Mascot',
      type: 'image/png',
      url: drawn('Gull'),
    });
    return deskOf(state);
  },

  // ── cards and pictures ───────────────────────────────────────────────────────────────────────────────────────
  'GET /media': ({ query, state }) => {
    const items = query.product_slug === 'harbor-cafe' ? state.brandMedia.filter((m) => !query.kind || m.kind === query.kind) : [];
    return {
      items,
      total: items.length,
      limit: 200,
      offset: 0,
      storage: { configured: true, backend: 's3', writable: true, message: null },
      brand: { version: 'a1', basis: 'identity', resolvable: true, reason: null },
      stale: items.filter((m) => m.stale).length,
      regenerating: null,
    };
  },
  'POST /media/generate': ({ body, state }) => {
    for (const m of state.brandMedia) if (m.theme === body.theme) m.stale = false;
    return [202, { job_id: 'job-1', status: 'processing' }];
  },
  'GET /media/jobs/:id': () => ({ id: 'job-1', status: 'done', last_error: null }),
  'POST /media/upload': ({ body, state }) => {
    const row = state.brandMedia.find((m) => m.variant === body.variant && m.theme === body.theme);
    Object.assign(row, { source: 'upload', url: `data:${body.content_type};base64,${body.data_base64}` });
    return [201, row];
  },
  'POST /media/:id/remake': ({ params, state }) => {
    const row = find(state.brandMedia, params.id, 'Media not found');
    row.stale = false;
    return { item: row, status: 'regenerated' };
  },
  'DELETE /media/:id': ({ params, state }) => {
    state.brandMedia = state.brandMedia.filter((m) => m.id !== params.id);
    return { deleted: true };
  },
  'GET /media/studio/templates': () => ({ data: CATALOGUE.templates }),
  'GET /media/studio/previews': ({ query }) => ({
    data: {
      set: query.set,
      theme: query.theme || 'light',
      items:
        query.set === 'looks'
          ? CATALOGUE.cardLooks.map((o) => ({
              key: o.key,
              variant: 'og',
              look: o.key,
              label: o.label,
              width: 1200,
              height: 630,
              src: drawn(o.label),
            }))
          : CATALOGUE.templates.templates.map((t) => ({
              key: t.variant,
              variant: t.variant,
              look: 'poster',
              label: t.label,
              width: t.width,
              height: t.height,
              src: drawn('Harbor Cafe', '#e8dcc6', '#102a35', t.width, t.height),
            })),
    },
  }),
  'POST /media/studio/background': ({ files }) => [201, { data: { key: `tenants/harbor/uploads/${files[0].name}`, url: drawn('Photo') } }],
  'POST /media/studio/render': ({ body, state }) => {
    state.brandDrawn = body;
    const t = CATALOGUE.templates.templates.find((x) => x.variant === body.variant);
    if (!t) return [400, { error: `Unknown variant '${body.variant}'`, code: 'VALIDATION' }];
    const dark = body.theme === 'dark';
    return file(
      'image/svg+xml',
      null,
      bytesOf(drawn(body.copy?.title || 'Harbor Cafe', dark ? '#102a35' : '#e8dcc6', dark ? '#f4efe6' : '#102a35', t.width, t.height)),
    );
  },
  'POST /media/studio/save': ({ body, state }) => {
    if (/\b(best|cheapest) in the world\b/i.test(body.copy?.title || ''))
      return [422, { error: 'This headline makes a claim that cannot be shown. Say it another way.', code: 'COPY_REFUSED' }];
    const items = body.variants.map((variant) =>
      media((state.brandCount += 1), 'social_card', variant, body.theme, {
        subject_type: 'custom',
        title: body.copy?.title,
        source: 'manual',
        url: drawn(body.copy?.title || 'Harbor Cafe'),
      }),
    );
    state.brandMedia.unshift(...items);
    return [201, { data: { items, generated: items.length, unchanged: 0, kept: 0 } }];
  },

  // ── pictures and clips ───────────────────────────────────────────────────────────────────────────────────────
  [`GET ${I}/options`]: ({ state }) => optionsOf('images', state),
  [`POST ${I}/estimate`]: ({ body }) => ({ data: { credits: 6 * (body.variations || 1) + 1, cents: 6, per_image_credits: 6 } }),
  [`GET ${I}`]: listPieces('image'),
  [`POST ${I}`]: start('image'),
  [`GET ${I}/:id`]: onePiece,
  [`POST ${I}/:id/cancel`]: cancel,
  [`POST ${I}/:id/keep`]: keep,
  [`POST ${I}/:id/reference`]: ({ params }) => ({ data: { id: params.id } }),
  [`POST ${I}/:id/use-on-site`]: ({ body }) => [201, { data: { task_id: 4410, target: body.target, url: '/tasks/4410' } }],
  [`GET ${V}/options`]: ({ state }) => optionsOf('videos', state),
  'GET /creative/video-engines': () => ({ data: CATALOGUE.engines }),
  [`POST ${V}/inputs`]: ({ query, files, state }) => {
    const kind = KINDS[query.kind];
    if (!kind) return [400, { error: 'kind must be one of first_frame, clip, voice_track.', code: 'VALIDATION' }];
    const [sent] = files;
    const ext = sent?.name.split('.').pop().toLowerCase();
    if (sent?.field !== 'body' || !kind.extensions.includes(ext))
      return [400, { error: `This file is not a ${WORDS[query.kind]} we can read. Use ${kind.accepts}.`, code: 'VALIDATION' }];
    return [
      201,
      {
        data: {
          kind: query.kind,
          key: `tenants/harbor/creative/input-${(state.brandCount += 1)}.${ext}`,
          url: drawn('Yours'),
          bytes: sent.size,
          content_type: sent.type,
          seconds: query.kind === 'first_frame' ? null : 12,
          width: null,
          height: null,
          field: kind.field,
        },
      },
    ];
  },
  [`POST ${V}/estimate`]: ({ body }) => {
    const lacks = lacksOf(body);
    if (lacks)
      return { data: { video_type: body.video_type, transform: true, seconds: 12, credits: 48, lacks, gate: { ok: true, blocked: [] } } };
    const blocked =
      body.duration_seconds > 60 ? [{ option: 'duration', label: 'Length', reason: 'Your plan renders clips up to 60 seconds.' }] : [];
    return {
      data: {
        credits: 8 * (body.duration_seconds || 8) * (body.shots || 1),
        cents: 8,
        seconds: 8,
        credits_per_second: 8,
        gate: { ok: !blocked.length, blocked },
      },
    };
  },
  [`GET ${V}`]: listPieces('video'),
  [`POST ${V}`]: start('video'),
  [`GET ${V}/actors`]: () => ({ data: CATALOGUE.actors }),
  [`POST ${V}/actors`]: ({ body }) => {
    CATALOGUE.actors.own.push({
      key: 'tenants/harbor/actors/1.webp',
      name: body.name,
      gender: body.gender,
      source: 'own',
      origin: body.source_image_key ? 'upload' : 'generated',
      url: drawn(body.name),
    });
    return [201, { data: CATALOGUE.actors.own.at(-1) }];
  },
  [`GET ${V}/:id`]: onePiece,
  [`POST ${V}/:id/cancel`]: cancel,
  [`POST ${V}/:id/keep`]: keep,
  [`POST ${V}/:id/shots/:index/regenerate`]: ({ body, state }) =>
    start('video')({ body: { ...body, preset: 'landscape', quality: 'fast', duration_seconds: 6 }, state }),

  // ── angles ───────────────────────────────────────────────────────────────────────────────────────────────────
  'GET /creative/formats': ({ state }) => ({ data: { ...CATALOGUE.formats, idea_seed: seedOf(state) } }),
  'GET /creative/cards': ({ state }) => ({ data: state.brandCards, meta: { total: state.brandCards.length, limit: 48, offset: 0 } }),
  'POST /creative/cards': ({ body, state }) => {
    const batch = next(state);
    state.brandCards.unshift({
      ...card(2, 'The first hour is yours', 'Seven in the morning, no queue'),
      id: next(state),
      batch_id: batch,
      format_id: body.format_id,
    });
    return [202, { data: { batch_id: batch, status: 'writing', cards: [] } }];
  },
  'PATCH /creative/cards/:id': ({ params, body, state }) => ({
    data: Object.assign(find(state.brandCards, params.id, 'Card not found'), { hook: body.hook, cta: body.cta, status: 'edited' }),
  }),
  'GET /creative/cards/:id/estimate': ({ query }) => ({
    data: { credits: query.quality === 'cinematic' ? 352 : 62, cents: 62, seconds: 15, generative_seconds: 8 },
  }),
  'POST /creative/cards/:id/render': ({ params, body, state }) => {
    const it = find(state.brandCards, params.id, 'Card not found');
    const [status, out] = start('video')({
      body: { prompt: it.hook, preset: 'portrait', quality: body.quality, duration_seconds: 15 },
      state,
    });
    it.generation_id = out.data.id;
    return [status, out];
  },

  // ── the canvas ───────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${C}/options`]: () => ({ data: CATALOGUE.canvas }),
  [`GET ${C}/boards`]: ({ query, state }) => {
    const rows = state.brandBoards.filter((b) => b.product_slug === query.product_slug);
    return {
      data: rows.map((b) => ({
        id: b.id,
        name: b.name,
        revision: b.revision,
        items: b.doc.nodes.length,
        cover_url: b.doc.nodes.find((n) => n.type === 'image')?.url || null,
        created_at: b.created_at,
        updated_at: b.updated_at,
      })),
      page: { limit: 100, offset: 0, total: rows.length },
    };
  },
  [`POST ${C}/boards`]: ({ body, state }) => {
    const board = {
      id: next(state),
      name: body.name || 'Untitled canvas',
      product_slug: body.product_slug,
      revision: 0,
      doc: { nodes: [], pending: [], viewport: { x: 0, y: 0, zoom: 1 } },
      messages: [],
      created_at: DAY,
      updated_at: new Date().toISOString(),
    };
    state.brandBoards.unshift(board);
    return [201, { data: board }];
  },
  [`GET ${C}/boards/:id`]: ({ params, state }) => ({ data: find(state.brandBoards, params.id, 'This board does not exist any more.') }),
  [`PUT ${C}/boards/:id`]: ({ params, body, state }) => {
    const board = find(state.brandBoards, params.id, 'This board does not exist any more.');
    if (body.revision !== board.revision)
      return [
        409,
        { error: 'This board was changed in another tab. Reload it to continue.', code: 'STALE_REVISION', current: board.revision },
      ];
    if (body.name) board.name = body.name;
    if (body.doc)
      board.doc = {
        ...body.doc,
        nodes: body.doc.nodes.map((n) => (n.key && !n.url ? { ...n, url: drawn('Terrace', '#e8dcc6', '#102a35') } : n)),
      };
    board.revision += 1;
    return { data: board };
  },
  [`DELETE ${C}/boards/:id`]: ({ params, state }) => {
    state.brandBoards = state.brandBoards.filter((b) => b.id !== params.id);
    return { data: { id: params.id, deleted: true } };
  },
  [`POST ${C}/tools`]: ({ body, state }) => {
    const row = {
      id: next(state),
      tool: body.tool,
      status: 'queued',
      canvas_id: body.canvas_id,
      source_key: body.key,
      outputs: [],
      error_code: null,
      error_message: null,
    };
    state.brandRuns.push(row);
    return [202, { data: row }];
  },
  [`GET ${C}/tools/:id`]: ({ params, state }) => ({
    data: Object.assign(find(state.brandRuns, params.id, 'Run not found'), {
      status: 'succeeded',
      outputs: [{ key: 'tenants/harbor/tools/1.png', width: 1600, height: 1000 }],
    }),
  }),
  [`POST ${C}/assets/upload`]: ({ files, state }) => {
    const [sent] = files;
    if (sent?.field !== 'body' || !/^(image|video)\//.test(sent.type))
      return [400, { error: 'This file is not a picture we can read. Use PNG, JPEG, WebP, GIF or SVG.', code: 'VALIDATION' }];
    const n = (state.brandCount += 1);
    return [
      201,
      {
        data: {
          type: 'image',
          key: `tenants/harbor/upload/${n}.png`,
          url: drawn('Yours'),
          width: 800,
          height: 600,
          bytes: sent.size,
          seconds: 0,
        },
      },
    ];
  },
  [`POST ${C}/assets/import`]: ({ body }) => {
    if (/\.html$/.test(body.url)) return [400, { error: 'This link is not a picture.', code: 'VALIDATION' }];
    return [
      201,
      { data: { type: 'image', key: 'tenants/harbor/import/1.png', url: drawn('Imported'), width: 800, height: 600, seconds: 0 } },
    ];
  },
};
