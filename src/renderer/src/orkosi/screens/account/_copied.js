/** _copied.js — the words of a copied website: what the counts mean, and where each page's task stands. */
export const PAGE_STATES = {
  waiting_setup: ['Waits for the setup', 'muted'],
  waiting_credits: ['Waits for credits', 'warn'],
  building: ['Being built', 'info'],
  built: ['On your site', 'ok'],
  closed: ['Ended without a page', 'bad'],
  listed: ['Kept as a list', 'muted'],
};
const IMPORT_WORDS = {
  queued: ['Waiting to start', 'warn'],
  crawling: ['Reading your site', 'info'],
  extracting: ['Reading your brand', 'info'],
  converting: ['Preparing the pages', 'info'],
  ready: ['Ready', 'ok'],
  applying: ['Being put on your product', 'info'],
  applied: ['Copied', 'ok'],
  failed: ['Did not finish', 'bad'],
  cancelled: ['Cancelled', 'bad'],
};
export const importState = (status) => IMPORT_WORDS[status] || ['Being read', 'info'];
export const inFlight = (status) => ['queued', 'crawling', 'extracting', 'converting'].includes(status);

/** The headline numbers, each with what it means; the ones that are zero are left out (but never the first). */
export function figuresOf(site) {
  const plan = site.money_plan || {};
  const pages = site.page_states || {};
  const waiting = (pages.waiting_setup || 0) + (pages.waiting_credits || 0) + (pages.building || 0);
  return [
    { label: 'Copied', value: site.pages_cloned || 0, hint: 'On your site now', always: true },
    { label: 'Waiting as page tasks', value: waiting, hint: 'Built one at a time' },
    { label: 'Kept as a list', value: pages.listed || 0, hint: 'Nothing starts them' },
    { label: 'Ended without a page', value: pages.closed || 0, hint: 'Retry is on the task' },
    { label: 'Not copied yet', value: plan.to_import || 0, hint: 'Copied when you ask' },
    { label: 'Past your plan', value: plan.past_plan || 0, hint: 'More than your plan holds' },
    { label: 'Left out', value: plan.skipped || 0, hint: 'Never charged' },
  ]
    .filter((f) => f.always || f.value > 0)
    .map(({ always, ...f }) => ({ ...f, tone: always && f.value ? 'ok' : undefined }));
}
const FILES = {
  og: ['link preview', 'link previews'],
  font: ['font', 'fonts'],
  icon: ['icon', 'icons'],
  favicon: ['browser icon', 'browser icons'],
  logo: ['logo', 'logos'],
  hero: ['main picture', 'main pictures'],
  team: ['team photo', 'team photos'],
  video: ['video', 'videos'],
  image: ['picture', 'pictures'],
  images: ['picture', 'pictures'],
  'css-image': ['background picture', 'background pictures'],
};
/** `{ font: { count: 6 } }` → "6 fonts, 1 icon" */
export const filesOf = (summary) =>
  Object.entries(summary?.byCategory || {})
    .filter(([, v]) => v?.count > 0)
    .map(([key, v]) => `${v.count} ${(FILES[key] || ['other file', 'other files'])[v.count === 1 ? 0 : 1]}`)
    .join(', ');
