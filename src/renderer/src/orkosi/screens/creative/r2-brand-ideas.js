/**
 * r2-brand-ideas.js — the ready-made ideas of Create for my brand (round two, branch r2-brand): eight pictures and
 * eight clips written from the brand kit and the product's own words (`idea_seed` of the studios' options), the
 * website's creative-ideas.js word for word, so an idea pressed here starts the same piece it starts there. Pure and
 * deterministic: no clock, no random, no network; a model runs only when the person creates.
 */
import { seedWords } from './_briefs.js';

export const IDEAS_MAX = 8;

/** A title that opens with the product's own words still opens with a capital */
const titled = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** "<phrase> for <name>", unless the phrase already says the name */
const forProduct = (phrase, name) =>
  String(phrase || '')
    .toLowerCase()
    .includes(String(name || '').toLowerCase())
    ? String(phrase || '')
    : `${phrase} for ${name}`;
/** No doubled stop where a customer's own sentence ended with one */
const tidy = (text) =>
  String(text || '')
    .replace(/([!?])\s*\.(?!\.)/g, '$1')
    .replace(/(?<!\.)\.\s*\.(?!\.)/g, '.')
    .replace(/,\s*([,.])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

const hasUseCase = (options, id) => (options?.use_cases || []).some((u) => u && u.id === id);

/** What an idea on a kind of piece costs: the goal's price when the options carry one, else the kind's own estimate */
function creditsOf(options, useCaseId) {
  const goal = (options?.goals || []).find((g) => g && g.use_case === useCaseId);
  const u = (options?.use_cases || []).find((x) => x && x.id === useCaseId);
  const n = Number(goal?.credits ?? u?.estimate_credits ?? u?.credits);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Keeps a kind of piece only when the options list it; otherwise the idea runs as the person's own brief on `preset` */
const finish = (ideas, options) =>
  ideas.slice(0, IDEAS_MAX).map((idea) => {
    const useCase = idea.use_case && hasUseCase(options, idea.use_case) ? idea.use_case : null;
    return { ...idea, prompt: tidy(idea.prompt), use_case: useCase, credits: useCase ? creditsOf(options, useCase) : 0 };
  });

/** The pieces every idea is written from (the briefs' words, with the names the website's templates use) */
const wordsOf = (seed) => {
  const w = seedWords(seed);
  return { ...w, mood: w.tone, paletteWords: w.colours };
};

/** 8 picture ideas: `{ id, title, detail, prompt, use_case, preset, credits }` */
export function imageIdeas(seed, options) {
  const w = wordsOf(seed);
  return finish(
    [
      {
        id: 'hero',
        title: `Homepage hero for ${w.name}`,
        detail: 'The big picture behind your headline, with room for the words.',
        use_case: 'website_hero',
        preset: 'hero',
        prompt: `${w.description}. A wide, ${w.mood} scene that shows the outcome ${w.name} gives ${w.audience}, ${w.paletteWords}, soft natural light, the right third left empty for the headline. No text, no logos.`,
      },
      {
        id: 'mockup',
        title: 'Product on a desk',
        detail: 'A real-looking still of the product in use.',
        use_case: 'product_mockup',
        preset: 'hero',
        prompt: `${w.name} shown on a laptop screen on a tidy desk, ${w.tone} mood, ${w.paletteWords}, shallow depth of field, morning light from the left. No readable text on the screen, no other brands.`,
      },
      {
        id: 'feature',
        title: `Feature visual: ${w.feature}`,
        detail: 'An illustration for a section of your site.',
        use_case: 'section_visual',
        preset: 'hero',
        prompt: `A clean editorial illustration of ${forProduct(`"${w.feature}"`, w.name)}, flat shapes ${w.paletteWords}, generous white space, no text, no borders.`,
      },
      {
        id: 'social-set',
        title: 'Launch post set',
        detail: 'One picture in every social size, same idea.',
        use_case: 'social_set',
        preset: 'square',
        prompt: `${w.name}: ${w.tagline || w.differentiator}. A single bold subject that reads at phone size, ${w.paletteWords}, ${w.mood} mood, centred so it crops well. No text.`,
      },
      {
        id: 'audience',
        title: `Ad aimed at ${w.audience}`,
        detail: 'The moment your customer recognises themselves.',
        use_case: 'ad_set',
        preset: 'ad_portrait',
        prompt: `${w.audience} at the moment ${w.name} helps them most: ${w.differentiator}. Candid, warm, ${w.paletteWords} as accents, one subject, looking towards the camera. No text, no logos.`,
      },
      {
        id: 'og',
        title: 'Link preview card',
        detail: 'What people see when your link is shared.',
        use_case: 'og_thumbnail',
        preset: 'og',
        prompt: `A link preview for ${w.name}: one strong visual of ${w.feature}, ${w.paletteWords}, flat background, the left half empty for the title. No small details.`,
      },
      {
        id: 'email',
        title: 'Newsletter header',
        detail: 'A wide, quiet banner for the top of your e-mails.',
        use_case: 'email_header',
        preset: 'email_header',
        prompt: `A wide header banner for ${w.name} e-mails: ${w.feature2}, abstract and light, ${w.paletteWords}, nothing touching the edges, no text.`,
      },
      {
        id: 'differentiator',
        title: `Why ${w.name}`,
        detail: 'Your difference as one picture.',
        use_case: 'section_visual',
        preset: 'hero',
        prompt: `A metaphor for "${w.differentiator}": one object or scene that says it without words, ${w.paletteWords}, ${w.mood} mood, plain background. No text, no people's faces.`,
      },
    ],
    options,
  );
}

/** 8 clip ideas: `{ id, title, detail, prompt, use_case, preset, mode, credits }` */
export function videoIdeas(seed, options) {
  const w = wordsOf(seed);
  return finish(
    [
      {
        id: 'demo',
        title: titled(`${w.name} in use`),
        detail: 'One short clip of the product doing its main job.',
        use_case: 'app_demo',
        preset: 'landscape',
        mode: 'single',
        prompt: `${w.name} in use: ${w.feature}, from the first tap to the result. Made for ${w.audience}; the one thing to remember: ${w.differentiator}. One continuous take, ${w.paletteWords}.`,
      },
      {
        id: 'social',
        title: 'Vertical social clip',
        detail: 'Eight seconds for Reels, TikTok and Shorts.',
        use_case: 'social_clip',
        preset: 'portrait',
        mode: 'single',
        prompt: `A slow push-in on ${forProduct(w.feature, w.name)}, ${w.paletteWords}, ${w.mood} mood, soft ambient sound, one movement only, nothing touching the edges.`,
      },
      {
        id: 'explainer',
        title: 'Explainer with voice',
        detail: 'What it does, for whom, and why, narrated.',
        use_case: 'saas_explainer',
        preset: 'landscape',
        mode: 'storyboard',
        prompt: `${w.name} explained to ${w.audience}: the problem, ${w.feature}, ${w.feature2}, and ${w.differentiator}. ${w.tone} tone.`,
      },
      {
        id: 'walkthrough',
        title: 'Walk through the live site',
        detail: 'Screen-recorded, with a narrated line per page.',
        use_case: 'app_walkthrough',
        preset: 'landscape',
        mode: 'storyboard',
        prompt: `Walk through ${w.name}: the promise on the home page, ${w.feature}, what it costs, and the call to action.`,
      },
      {
        id: 'outcome',
        title: 'The outcome, no product',
        detail: 'People living the result; the product appears once.',
        use_case: null,
        preset: 'portrait',
        mode: 'single',
        prompt: `${w.audience} enjoying the outcome ${w.name} makes possible: ${w.differentiator}. Handheld feel, golden hour, ${w.paletteWords} as accents, no text, no logos.`,
      },
      {
        id: 'before-after',
        title: 'Before and after',
        detail: 'The mess, a hard cut, the calm.',
        use_case: null,
        preset: 'portrait',
        mode: 'single',
        prompt: `The mess before ${w.name}, cluttered and dim, then a hard cut to the calm after: tidy, bright, ${w.paletteWords}. One camera position, no text.`,
      },
      {
        id: 'hero-loop',
        title: 'Homepage hero loop',
        detail: 'A quiet six-second loop behind your headline.',
        use_case: null,
        preset: 'landscape',
        mode: 'single',
        prompt: `A slow loop of abstract shapes that repeats without a cut ${w.paletteWords}, ${w.mood} mood, soft light, the right third empty for a headline. No text.`,
      },
      {
        id: 'feature-motion',
        title: titled(`${w.feature2} in motion`),
        detail: 'One feature, one movement.',
        use_case: null,
        preset: 'square',
        mode: 'single',
        prompt: `${forProduct(w.feature2, w.name)} as a single satisfying motion: an object turning, opening or settling, ${w.paletteWords}, plain background, no text.`,
      },
    ],
    options,
  );
}

/** The ideas of a studio, from its options */
export const ideasFor = (kind, options) =>
  kind === 'video' ? videoIdeas(options?.idea_seed, options) : imageIdeas(options?.idea_seed, options);

/** What the studio is opened with when an idea is pressed: the kind of piece, the brief and the shape */
export const openingOf = (idea) => ({
  ...(idea.use_case ? { use_case: idea.use_case } : {}),
  brief: idea.prompt,
  preset: idea.preset,
});
