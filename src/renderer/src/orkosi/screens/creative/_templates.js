/**
 * _templates.js — the twenty templates of Creative that converts, as the website lists them (its
 * config/creative-templates.json and the words beside it): a kind of piece the studios already make, in one look, with
 * the formats a person may pick. The website serves the list inside its own pages and has no route for it, so it is kept
 * here; what each one costs, and whether this product and this plan can make it, is asked of the server every time.
 * `example` is the finished piece Orkosi made for itself with that kind and look.
 */
import { formFor, goalForUseCase, caseOf } from './_requests.js';
import { lookSkipped } from './_briefs.js';

// prettier-ignore
export const TEMPLATES = [
  { id: 'hero-bold', kind: 'image', use_case: 'website_hero', look: 'bold', formats: ['hero', 'square', 'ad_portrait', 'story'], example: 'look-website_hero-bold', label: 'Bold homepage hero', short: 'The big picture behind your headline, on your brand colour from edge to edge.' },
  { id: 'reel-bold', kind: 'video', use_case: 'social_clip', look: 'bold', formats: ['portrait', 'square', 'landscape'], example: 'look-social_clip-bold', label: 'Bold reel', short: 'A short vertical clip with one movement, made to stop the scroll.' },
  { id: 'ad-bold', kind: 'image', use_case: 'ad_set', look: 'bold', formats: ['ad_landscape', 'square', 'ad_portrait', 'story'], example: 'look-ad_set-bold', label: 'Bold ad', short: 'One strong ad picture on your colour, ready for your headline.' },
  { id: 'product-showcase', kind: 'video', use_case: 'product_showcase', look: null, formats: ['landscape'], example: 'product_showcase-landscape', label: 'Product showcase', short: 'Your live site in one video: the promise, three features, the call to action.' },
  { id: 'post-playful', kind: 'image', use_case: 'social_set', look: 'playful', formats: ['square', 'ad_portrait', 'story', 'hero'], example: 'look-social_set-playful', label: 'Playful social post', short: 'A friendly picture for your feed, on a soft tint of your colour.' },
  { id: 'mockup-clean', kind: 'image', use_case: 'product_mockup', look: 'clean', formats: ['hero', 'square', 'ad_portrait', 'story'], example: 'look-product_mockup-clean', label: 'Clean product mockup', short: 'Your product on a laptop, on a light background with room to breathe.' },
  { id: 'explainer-clean', kind: 'video', use_case: 'saas_explainer', look: 'clean', formats: ['landscape', 'square', 'portrait'], example: 'look-saas_explainer-clean', label: 'Clean explainer', short: 'The problem, your answer, two benefits and the result, told in bright, calm shots.' },
  { id: 'hero-cinematic', kind: 'image', use_case: 'website_hero', look: 'cinematic', formats: ['hero', 'square', 'ad_portrait', 'story'], example: 'look-website_hero-cinematic', label: 'Cinematic homepage hero', short: 'A dark, premium scene behind your headline, lit like a film still.' },
  { id: 'feature-ad', kind: 'video', use_case: 'feature_ad', look: null, formats: ['portrait'], example: 'feature_ad-portrait', label: 'Feature ad', short: 'One feature of your live site as a vertical ad.' },
  { id: 'illustration-bold', kind: 'image', use_case: 'section_visual', look: 'bold', formats: ['hero', 'square'], example: 'look-section_visual-bold', label: 'Bold illustration', short: 'A drawing that explains one part of your product, for a page section.' },
  { id: 'post-bold', kind: 'image', use_case: 'social_set', look: 'bold', formats: ['square', 'ad_portrait', 'story', 'hero'], example: 'look-social_set-bold', label: 'Bold social post', short: 'A loud, simple picture for your feed, on your brand colour.' },
  { id: 'reel-cinematic', kind: 'video', use_case: 'social_clip', look: 'cinematic', formats: ['portrait', 'square', 'landscape'], example: 'look-social_clip-cinematic', label: 'Cinematic reel', short: 'A short vertical clip in low light, slow and premium.' },
  { id: 'link-preview', kind: 'image', use_case: 'og_thumbnail', look: null, formats: ['og'], example: 'og_thumbnail-og', label: 'Link preview card', short: 'The card people see when your link is shared: your name, your tagline, one visual.' },
  { id: 'ad-playful', kind: 'image', use_case: 'ad_set', look: 'playful', formats: ['ad_landscape', 'square', 'ad_portrait', 'story'], example: 'look-ad_set-playful', label: 'Playful ad', short: 'A light-hearted ad picture with round shapes and bright details.' },
  { id: 'app-demo', kind: 'video', use_case: 'app_demo', look: null, formats: ['landscape'], example: 'app_demo-landscape', label: 'Product demo', short: 'A short clip of your product in use, on its own screen.' },
  { id: 'hero-clean', kind: 'image', use_case: 'website_hero', look: 'clean', formats: ['hero', 'square', 'ad_portrait', 'story'], example: 'look-website_hero-clean', label: 'Clean homepage hero', short: 'A calm, light scene behind your headline, with one accent of your colour.' },
  { id: 'explainer-cinematic', kind: 'video', use_case: 'saas_explainer', look: 'cinematic', formats: ['landscape', 'square', 'portrait'], example: 'look-saas_explainer-cinematic', label: 'Cinematic explainer', short: 'Your product explained shot by shot, in a dark room with soft light.' },
  { id: 'mockup-cinematic', kind: 'image', use_case: 'product_mockup', look: 'cinematic', formats: ['hero', 'square', 'ad_portrait', 'story'], example: 'look-product_mockup-cinematic', label: 'Cinematic product mockup', short: 'Your product on a laptop in a dim room, lit from the side.' },
  { id: 'email-header', kind: 'image', use_case: 'email_header', look: null, formats: ['email_header'], example: 'email_header-email_header', label: 'Email header', short: 'A wide, quiet banner for the top of your newsletter.' },
  { id: 'walkthrough', kind: 'video', use_case: 'app_walkthrough', look: null, formats: ['landscape'], example: 'app_walkthrough-landscape', label: 'Site walkthrough', short: 'A screen recording of your live site, page by page, with a narrated line for each.' },
];
export const templateOf = (id) => TEMPLATES.find((t) => t.id === id) || null;
export const exampleOf = (template) => `/creative-examples/${template.example}.webp`;
export const clipOf = (template) => (template.kind === 'video' ? `/creative-examples/${template.example}.mp4` : '');

/** The form a template stands for, in one format; null when this product cannot be made that kind of piece. */
export function formOfTemplate(template, format, options) {
  const useCase = caseOf(options, template.use_case);
  const goal = goalForUseCase(options, template.use_case);
  if (!useCase || !goal) return null;
  const look = lookSkipped(useCase) ? null : template.look;
  return { ...formFor(template.kind, options, { goal, useCase, look }), formats: [format] };
}
