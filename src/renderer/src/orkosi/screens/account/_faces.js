/**
 * _faces.js — an agent's face: Orkosi's mascot in twelve colours, twelve shapes and twelve faces. The same drawing as
 * the website and Telegram (the website's lib/agent-avatar.js): the same id or key gives the same face everywhere.
 * Colours are part of the picture, like a photo's, so they are not the app's own variables.
 */
const BODY = [
  '................',
  '................',
  '.....bbbbbb.....',
  '...lbbbbbbbbb...',
  '..lbbbbbbbbbbb..',
  '.lbbbbbbbbbbbbb.',
  '.lbbbbbbbbbbbbb.',
  'lbbbbbbbbbbbbbbb',
  'lbbbbbbbbbbbbbbb',
  'lbbbbbbbbbbbbbbd',
  '.lbbbbbbbbbbbbd.',
  '.lbbbbbbbbbbb...',
  '..ldbbbbbbbbbdd.',
  '...dddbbbbbbdd..',
  '....dddddddd....',
  '................',
];
const P = {
  eyes: { x: 4, y: 5, rows: ['www', 'wlk', 'wkk'], mirror: 9 },
  eyesRight: { x: 4, y: 5, rows: ['wlk', 'wkk', 'www'], mirror: 9 },
  eyesBlink: { x: 4, y: 7, rows: ['kkk'], mirror: 9 },
  eyesHappy: { x: 4, y: 5, rows: ['.k.', 'k.k'], mirror: 9 },
  eyesX: { x: 4, y: 5, rows: ['k.k', '.k.', 'k.k'], mirror: 9 },
  mouthClosed: { x: 5, y: 9, rows: ['k...k', '.kkk.'] },
  mouthOpen: { x: 5, y: 9, rows: ['k...k', 'kwwwk', '.kkk.'] },
  mouthWide: { x: 5, y: 8, rows: ['kkkkk', 'kwwwk', 'kwwwk', '.kkk.'] },
  mouthSmile: { x: 5, y: 8, rows: ['k...k', 'k...k', '.kkk.'] },
  mouthWobble: { x: 5, y: 10, rows: ['.k.k.', 'k.k.k'] },
  mouthSmall: { x: 6, y: 10, rows: ['k.k', '.k.'] },
  cheeks: { x: 2, y: 8, rows: ['l'], mirror: 13 },
  glint: { x: 0, y: 2, rows: ['.w.', 'www', '.w.'] },
  dot1: { x: 14, y: 6, rows: ['l'] },
  dot2: { x: 14, y: 3, rows: ['ll', 'll'] },
  dot3: { x: 13, y: 0, rows: ['.l.', 'lll', '.l.'] },
  sparkleL: { x: 0, y: 5, rows: ['.w.', 'www', '.w.'] },
  sparkleR: { x: 13, y: 11, rows: ['.w.', 'www', '.w.'] },
  sweat: { x: 13, y: 4, rows: ['.l', 'll'] },
  sweatLow: { x: 13, y: 6, rows: ['.l', 'll'] },
};

const GRID = 16;
const PICK_COUNT = 12;
const FACE_KEY_PREFIX = 'mascot';
const FACE_KEY_RE = /^mascot-(\d|1[01])-(\d|1[01])-(\d|1[01])$/;

/** The twelve brand-fit colours: Signal Blue first, then its sea and sunset neighbours. */
export const COLOURS = Object.freeze(
  /** @type {ReadonlyArray<readonly [string, string, number, number, number]>} */ ([
    ['signal', 'Signal blue', 221, 100, 50],
    ['sky', 'Sky', 205, 90, 58],
    ['lagoon', 'Lagoon', 188, 80, 42],
    ['kelp', 'Kelp green', 160, 60, 40],
    ['lime', 'Sea lime', 95, 55, 45],
    ['sand', 'Sand', 42, 85, 55],
    ['coral', 'Coral', 14, 85, 58],
    ['rose', 'Rose', 345, 75, 58],
    ['plum', 'Plum', 300, 45, 48],
    ['violet', 'Violet', 262, 70, 58],
    ['indigo', 'Indigo', 236, 65, 45],
    ['slate', 'Slate', 215, 20, 45],
  ]).map(
    /** @param {readonly [string, string, number, number, number]} row */
    ([id, name, h, s, l]) => Object.freeze({ id, name, h, s, l }),
  ),
);

/** The body tones of one colour as CSS hsl() strings (b body · l light edge · d dark base · w paper · k ink). */
function palette(colour) {
  const c = COLOURS[index(colour)];
  const hsl = (l) => `hsl(${c.h} ${c.s}% ${Math.max(8, Math.min(92, l))}%)`;
  return { b: hsl(c.l), l: hsl(c.l + 16), d: hsl(c.l - 16), w: 'hsl(0 0% 98%)', k: 'hsl(240 5% 7.5%)' };
}

// ---- shapes: twelve silhouettes of the same pebble, each a small edit of the mascot body ------------------------

const rows = (grid) => grid.map((r) => r.split(''));
const join = (grid) => grid.map((r) => r.join(''));
const blank = '.'.repeat(GRID);

function flipH(body) {
  return body.map((r) => r.split('').reverse().join(''));
}
/** Remove row `drop`, insert a blank row at the top: a squatter pebble. */
function squat(body) {
  const b = body.filter((_, i) => i !== 7);
  return [blank, ...b];
}
/** Duplicate row `dup`, drop the blank top row: a taller pebble. */
function tall(body) {
  const b = [...body.slice(0, 9), body[8], ...body.slice(9)];
  return b.slice(1);
}
/** Rows above the middle slide right, rows below slide left: a pebble leaning into the wave. */
function lean(body) {
  return body.map((r, i) => (i < 8 ? `.${r.slice(0, GRID - 1)}` : i > 9 ? `${r.slice(1)}.` : r));
}
/** Paint `tone` over columns from..to (inclusive) of one row. */
function paint(body, y, from, to, tone) {
  const g = rows(body);
  for (let x = from; x <= to; x += 1) g[y][x] = tone;
  return join(g);
}
const smooth = (b) => paint(paint(b, 11, 13, 14, 'b'), 11, 15, 15, '.');
const tuft = (b) => paint(paint(b, 1, 7, 8, 'l'), 0, 8, 8, 'l');
const crest = (b) => paint(paint(b, 1, 3, 5, 'l'), 2, 3, 4, 'l');
const flat = (b) => paint(paint(b, 2, 3, 12, 'b'), 2, 3, 3, 'l');
const drop = (b) => paint(paint(paint(b, 14, 4, 11, '.'), 14, 6, 9, 'd'), 15, 7, 8, 'd');
const deep = (b) => paint(paint(b, 10, 12, 14, '.'), 12, 13, 14, '.');
const block = (b) =>
  b.map((r, i) =>
    i >= 3 && i <= 13
      ? `.l${'b'.repeat(12)}${i === 13 ? 'd' : 'b'}.`
      : i === 14
        ? `..${'d'.repeat(12)}..`
        : i === 2
          ? `..${'b'.repeat(12)}..`
          : r,
  );

/** @type {ReadonlyArray<{ id: string, name: string, make: (body: string[]) => string[] }>} */
export const SHAPES = Object.freeze([
  { id: 'pebble', name: 'Pebble', make: (b) => b },
  { id: 'mirror', name: 'Mirror', make: flipH },
  { id: 'squat', name: 'Squat', make: squat },
  { id: 'tall', name: 'Tall', make: tall },
  { id: 'lean', name: 'Lean', make: lean },
  { id: 'smooth', name: 'Smooth', make: smooth },
  { id: 'tuft', name: 'Tuft', make: tuft },
  { id: 'crest', name: 'Crest', make: crest },
  { id: 'flat', name: 'Flat top', make: flat },
  { id: 'drop', name: 'Drop', make: drop },
  { id: 'deep', name: 'Deep bite', make: deep },
  { id: 'block', name: 'Block', make: block },
]);

// ---- faces: twelve eye + mouth sets from the mascot's happy parts plus a few of their own -----------------------

const eyesWink = { x: 4, y: 5, rows: ['www', 'wlk', 'wkk'], other: { x: 9, y: 7, rows: ['kkk'] } };
const eyesSleepy = { x: 4, y: 6, rows: ['kkk', '..k'], mirror: 9 };
const eyesRound = { x: 4, y: 5, rows: ['kkk', 'kwk', 'kkk'], mirror: 9 };
const eyesShades = { x: 4, y: 5, rows: ['kkkkkkkk', 'kkk..kkk'] };
const mouthO = { x: 6, y: 9, rows: ['kkk', 'kwk', 'kkk'] };
/** The mascot's sparkle, top-left of the body, on every avatar (the reference image). */
const SPARKLE = P.glint;

export const FACES = Object.freeze([
  {
    id: 'sunny',
    name: 'Sunny',
    parts: [P.eyes, P.mouthClosed, P.cheeks],
  },
  { id: 'beam', name: 'Beam', parts: [P.eyes, P.mouthOpen, P.cheeks] },
  { id: 'cheer', name: 'Cheer', parts: [P.eyesHappy, P.mouthWide, P.cheeks] },
  { id: 'grin', name: 'Grin', parts: [P.eyesHappy, P.mouthSmile] },
  {
    id: 'wink',
    name: 'Wink',
    parts: [eyesWink, eyesWink.other, P.mouthClosed, P.cheeks],
  },
  { id: 'sleepy', name: 'Sleepy', parts: [eyesSleepy, P.mouthSmall] },
  { id: 'focus', name: 'Focus', parts: [P.eyesRight, P.mouthClosed] },
  { id: 'wow', name: 'Wow', parts: [eyesRound, mouthO] },
  { id: 'cool', name: 'Cool', parts: [eyesShades, P.mouthSmile] },
  { id: 'giggle', name: 'Giggle', parts: [P.eyesHappy, P.mouthOpen, P.cheeks] },
  { id: 'pout', name: 'Pout', parts: [P.eyes, P.mouthWobble] },
  { id: 'dizzy', name: 'Dizzy', parts: [P.eyesX, P.mouthSmall] },
]);

// ---- picks, keys and the seed -----------------------------------------------------------------------------------

/** An index clamped into 0..11 (strings and out-of-range numbers fold back in). */
function index(v) {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? ((n % PICK_COUNT) + PICK_COUNT) % PICK_COUNT : 0;
}

/** FNV-1a 32-bit of a string: the hash the server and the website seed a face with. */
function hashId(id) {
  let hash = 0x811c9dc5;
  const words = String(id || '');
  for (let i = 0; i < words.length; i += 1) hash = Math.imul(hash ^ words.charCodeAt(i), 0x01000193) >>> 0;
  return hash;
}

/** The default picks of an agent: its id hashed, one byte per picker. */
export function seedPicks(agentId) {
  const h = hashId(agentId);
  return { colour: h % PICK_COUNT, shape: (h >>> 8) % PICK_COUNT, face: (h >>> 16) % PICK_COUNT };
}

/** `mascot-<colour>-<shape>-<face>`. */
export function faceKeyOf(picks) {
  return `${FACE_KEY_PREFIX}-${index(picks.colour)}-${index(picks.shape)}-${index(picks.face)}`;
}

/** The picks a key names, or null for anything else (the legacy face-NN keys included). */
export function parseFaceKey(key) {
  const m = FACE_KEY_RE.exec(String(key || ''));
  return m ? { colour: Number(m[1]), shape: Number(m[2]), face: Number(m[3]) } : null;
}

/** The picks of an agent row: its stored key when it is a mascot key, else the seed of its id. */
export function picksOf(agent) {
  return parseFaceKey(agent?.face_key) || seedPicks(agent?.id);
}

// ---- composition --------------------------------------------------------------------------------------------------

function stamp(grid, part, atX) {
  part.rows.forEach((row, r) => {
    const y = part.y + r;
    if (y < 0 || y >= GRID) return;
    for (let c = 0; c < row.length; c += 1) {
      const x = atX + c;
      if (row[c] !== '.' && x >= 0 && x < GRID) grid[y][x] = row[c];
    }
  });
}

/**
 * The 16 by 16 tone grid (rows of `b l d w k .`) of one set of picks: the shaped body, the face, the sparkle.
 */
function composeGrid(picks) {
  const face = FACES[index(picks.face)];
  const { parts } = face;
  const body = SHAPES[index(picks.shape)].make(BODY);
  const grid = rows(body);
  for (const part of [...parts, SPARKLE]) {
    stamp(grid, part, part.x);
    if (typeof part.mirror === 'number') stamp(grid, part, part.mirror);
  }
  return join(grid);
}

/** Horizontal runs of one tone → `{ x, y, w, h, tone, fill }`, the fill from the colour pick. */
export function avatarRects(picks) {
  const fills = palette(picks.colour);
  const rects = [];
  composeGrid(picks).forEach((row, y) => {
    let run = null;
    for (let x = 0; x <= row.length; x += 1) {
      const tone = row[x];
      if (run && run.tone === tone) {
        run.w += 1;
        continue;
      }
      if (run && run.tone !== '.') rects.push({ ...run, fill: fills[run.tone] });
      run = tone === undefined ? null : { x, y, w: 1, h: 1, tone };
    }
  });
  return rects;
}
