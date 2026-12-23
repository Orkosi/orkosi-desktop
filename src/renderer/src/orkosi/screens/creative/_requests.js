/**
 * _requests.js — what the two studios are asked with: a form for the person's choices, and from it the body of the
 * request and of its price. Pure, so Image generation, Video generation and Creative that converts ask for the same
 * piece in the same words. What a goal, a kind of piece and a plan carry is the server's (`GET …/options`).
 */
import { briefFor, formatOf, lookOf, lookSkipped, withLook } from './_briefs.js';

export const caseOf = (options, id) => (options?.use_cases || []).find((u) => u.id === id) || null;
export const goalOf = (options, id) => (options?.goals || []).find((g) => g.id === id) || null;
/** A product with no brand kit yet is asked for without it: the studio refuses a branded piece it cannot brand. */
export const kitReady = (options) => options?.brand?.resolvable !== false && options?.idea_seed?.brand?.resolvable !== false;

/** Which goal makes a kind of piece; one no goal stands for rides on Custom with its own brief. */
export function goalForUseCase(options, useCaseId) {
  const goals = options?.goals || [];
  return goals.find((g) => g.use_case === useCaseId) || goals.find((g) => g.id === 'custom') || goals[0] || null;
}

/** The formats a piece can be asked in; a video built from the live site is cut the way its template decides. */
export function formatsFor(options, useCase) {
  if (lookSkipped(useCase) === 'site' && useCase.presets?.length) return { fixed: true, list: useCase.presets.map((id) => formatOf(id)) };
  return { fixed: false, list: (options?.presets || []).map((p) => formatOf(p.id, p.label)) };
}

const musicOf = (goal, options) => {
  if (goal && 'music' in goal) return goal.music || '';
  const tracks = options?.music_tracks || [];
  return goal?.music_mood ? (tracks.find((t) => t.mood === goal.music_mood) || tracks[0])?.id || '' : '';
};

/**
 * The form after a goal is picked: everything already chosen, so the next press can be Generate.
 * @param {'image'|'video'} kind @param {any} options the studio's options
 * @param {{ goal: any, useCase?: any, look?: string|null }} pick
 */
export function formFor(kind, options, { goal, useCase = caseOf(options, goal?.use_case), look = 'clean' }) {
  const owns = Boolean(useCase) && useCase.id === goal?.use_case;
  const base = {
    goal: goal?.id || null,
    use_case: useCase?.id || null,
    look,
    brief: briefFor(kind, goal, useCase, options?.idea_seed),
    brand: kitReady(options),
    logo: false,
  };
  if (kind === 'image')
    return {
      ...base,
      formats: useCase?.presets?.length ? useCase.presets : ['hero'],
      quality: useCase?.quality || 'final',
      variations: Number(useCase?.variations) || 2,
    };
  const story = useCase?.mode === 'storyboard';
  const reel = /social|reel/.test(useCase?.id || '');
  const from = owns ? goal : null;
  return {
    ...base,
    formats: [useCase?.presets?.[0] || 'landscape'],
    quality: useCase?.quality || 'fast',
    seconds: Number(from?.duration_seconds) || Number(useCase?.duration_seconds) || Number(options?.default_duration) || 8,
    beats: story ? Number(useCase.shots) || 1 : 1,
    shots: null, // a list once the person writes their own shots
    voiceover: from ? from.voiceover === true : story || reel,
    captions: from ? from.captions !== false : true,
    music: from ? musicOf(from, options) : reel ? options?.default_music_track || '' : '',
    motion: from?.motion && from.motion !== 'none' ? from.motion : '',
    sound: '',
    voice: '',
    language: '',
    end_card: useCase?.end_card !== false,
    first_frame: null,
    video_type: from?.video_type || null,
  };
}

const shotsOf = (form) => (form.shots || []).map((s) => s.trim()).filter(Boolean);
/** Is there enough to send? The brief, or every shot, says at least a few letters. */
export function isReady(form) {
  if (form.shots) return shotsOf(form).length > 1 && shotsOf(form).every((s) => s.length >= 3);
  return String(form.brief || '').trim().length >= 3;
}

/** The pictures of one press: one request for each format, as the studio makes a set. */
export function imageBodies(form, options, { slug, appId }) {
  const uc = caseOf(options, form.use_case);
  return form.formats.map((preset) => ({
    product_slug: slug,
    ...(appId ? { app_id: appId } : {}),
    prompt: withLook('image', form.brief, form.look),
    preset,
    quality: form.quality,
    variations: Math.max(1, Math.min(4, Number(form.variations) || 1)),
    brand_aware: form.brand,
    ...(form.brand && form.logo ? { logo: 'on' } : {}),
    // `write_scene`: the brief names the goal; what the picture shows is written from the product's own facts
    ...(uc ? { use_case: uc.id, write_scene: true } : {}),
  }));
}
export const imagePrices = (form, slug) =>
  form.formats.map((preset) => ({
    product_slug: slug,
    preset,
    quality: form.quality,
    variations: Number(form.variations) || 1,
    ...(form.use_case ? { use_case: form.use_case } : {}),
  }));

const extrasOf = (form, useCase) => {
  const look = lookSkipped(useCase) ? null : lookOf(form.look);
  const motion = form.motion || look?.motion;
  return {
    voiceover: form.voiceover,
    captions: form.voiceover && form.captions,
    ...(form.music ? { music: form.music } : {}),
    ...(motion && motion !== 'none' ? { motion } : {}),
    ...(form.sound ? { sound_effects: form.sound } : {}),
  };
};

export function videoBody(form, options, { slug, appId }) {
  const uc = caseOf(options, form.use_case);
  const skipped = lookSkipped(uc);
  const own = shotsOf(form);
  return {
    product_slug: slug,
    ...(appId ? { app_id: appId } : {}),
    preset: form.formats[0],
    quality: form.quality,
    duration_seconds: Number(form.seconds) || 8,
    brand_aware: form.brand,
    end_card: form.brand && form.end_card,
    ...(form.shots ? { shots: own.map((prompt) => ({ prompt })) } : { prompt: withLook('video', form.brief, skipped ? null : form.look) }),
    ...(form.first_frame ? { source_image_key: form.first_frame.key } : {}),
    ...(uc && !form.shots ? { use_case: uc.id } : {}),
    ...(form.voice ? { voice_id: form.voice } : {}),
    ...(form.language ? { language: form.language } : {}),
    ...extrasOf(form, uc),
    ...(form.brand && form.logo && skipped !== 'site' ? { logo: 'on' } : {}),
    ...(form.video_type ? { video_type: form.video_type } : {}),
  };
}
export function videoPrice(form, options, slug) {
  const uc = caseOf(options, form.use_case);
  return {
    product_slug: slug,
    preset: form.formats[0],
    quality: form.quality,
    duration_seconds: Number(form.seconds) || 8,
    shots: form.shots ? Math.max(1, shotsOf(form).length) : form.beats,
    ...extrasOf(form, uc),
    ...(uc && !form.shots ? { use_case: uc.id } : {}),
    ...(form.video_type ? { video_type: form.video_type } : {}),
    ...(form.first_frame ? { has_first_frame: true } : {}),
  };
}

const given = (from, keys) => Object.fromEntries(keys.filter((k) => from[k]).map((k) => [k, from[k]]));

/** The request of a piece that failed, read from the piece itself: nothing typed again and nothing switched off. */
export function retryBody(row, { slug, appId }) {
  const o = row.options || {};
  const base = {
    product_slug: slug,
    ...(appId ? { app_id: appId } : {}),
    preset: row.preset,
    quality: row.quality,
    ...given(o, ['logo', 'logo_position', 'use_case']),
  };
  if (row.kind !== 'video')
    return {
      ...base,
      prompt: row.prompt,
      variations: row.variations || 1,
      brand_aware: row.brand_aware !== false,
      ...given(o, ['write_scene']),
    };
  if (o.actor_ad)
    return {
      ...base,
      video_type: 'talking_avatar',
      prompt: String(o.script || row.prompt || '').trim(),
      ...given(o, ['language', 'voice_id', 'voice_engine']),
      actor_ad: {
        scene: o.actor_ad.scene,
        captions: o.actor_ad.captions !== false,
        ...given(o.actor_ad, ['actor_key', 'product_image_key', 'script_language']),
        ...(o.actor_ad.actor_key ? {} : given(o.actor_ad, ['actor_id'])),
      },
    };
  // (a clip made from the person's own file: the files are on the piece)
  if (o.transform)
    return {
      ...base,
      video_type: o.video_type,
      ...(o.script ? { prompt: o.script } : {}),
      ...given(o, ['source_image_key', 'source_clip_key', 'voice_track_key']),
      ...(row.brand_aware === false ? { brand_aware: false } : {}),
    };
  const shots = (o.shots || []).map((s) => String(s?.prompt || '').trim()).filter(Boolean);
  return {
    ...base,
    duration_seconds: Number(o.duration_seconds) || 8,
    brand_aware: row.brand_aware !== false,
    end_card: o.end_card !== false,
    ...(shots.length > 1 && !o.source_prompt
      ? { shots: shots.map((prompt) => ({ prompt })) }
      : { prompt: String(o.source_prompt || row.prompt || shots[0] || '').trim() }),
    ...given(o, ['source_image_key', 'video_type', 'voice_id', 'language', 'voice_engine', 'music', 'sound_effects']),
    ...(typeof o.voiceover === 'boolean' ? { voiceover: o.voiceover } : {}),
    ...(typeof o.captions === 'boolean' ? { captions: o.captions } : {}),
    ...(o.motion && o.motion !== 'none' ? { motion: o.motion } : {}),
  };
}

// ── a piece in words ──────────────────────────────────────────────────────────────────────────────────────────────

export const isActive = (row) => row?.status === 'queued' || row?.status === 'running';
const STATUS = { queued: 'Waiting', running: 'Generating', succeeded: 'Ready', failed: 'Failed', cancelled: 'Cancelled' };
export const statusWords = (status) => STATUS[status] || 'Ready';
export const statusTone = (status) => ({ queued: 'warn', running: 'info', succeeded: 'ok', failed: 'bad' })[status] || 'muted';

const STAGES = {
  stitching: ['Assembling the clips and your end card', 80],
  saving: ['Saving to your media library', 92],
  capturing: ['Taking fresh screenshots of your live site', 20],
  composing: ['Writing the scenes from your brand kit', 40],
  rendering: ['Rendering the wide and vertical cuts', 60],
  recording: ['Recording your live site', 15],
  voiceover: ['Recording the voice', 25],
  still: ["Putting your product in the presenter's hand", 35],
};
/** Where a piece being made is: a sentence and a share of the way. */
export function progressOf(row) {
  const p = row.options?.progress || {};
  if (row.status === 'queued') return { words: 'Waiting for a free slot', part: 5 };
  if (STAGES[p.stage]) return { words: STAGES[p.stage][0], part: Math.max(8, Number(p.percent) || STAGES[p.stage][1]) };
  if (p.stage === 'generating') {
    const total = p.shots_total || 1;
    const done = p.shots_done || 0;
    return {
      words:
        total > 1
          ? `Generating shot ${Math.min(total, done + 1)} of ${total}`
          : row.kind === 'video'
            ? 'Generating your clip'
            : 'Generating your picture',
      part: 10 + Math.round((done / total) * 60),
    };
  }
  return { words: 'Starting', part: 8 };
}

/** The shots of a finished story that can be made again one by one: only when every clip was kept apart. */
export function redoableShots(row) {
  const shots = row.options?.shots || [];
  if (row.kind !== 'video' || row.status !== 'succeeded' || shots.length < 2) return [];
  const kept = new Set(((row.outputs || []).find((o) => o.index === 0)?.clips || []).map((c) => c?.index));
  return shots.every((_, i) => kept.has(i)) ? shots.map((s, index) => ({ index, prompt: String(s?.prompt || '') })) : [];
}

export const credits = (n) => `${Math.round(Number(n)).toLocaleString()} ${Math.round(Number(n)) === 1 ? 'credit' : 'credits'}`;
/** The price before: the most it can cost. Nothing when the server named none. */
export const upTo = (n) => (Number(n) > 0 ? `up to ${credits(n)}` : '');
/** The price after, as the workspace was charged. */
export function chargedWords(row) {
  if (isActive(row)) return Number(row.estimate_cents) > 0 ? `Up to ${credits(row.estimate_cents)}` : '';
  const n = Number(row.debited_cents ?? row.charged_cents);
  return n > 0 ? `${credits(n)} charged` : 'No credits charged';
}
