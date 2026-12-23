/** _library.js — the words of the agents' library and of the reviews, as the website says them. */
import { fmt } from '../../kit.jsx';

const DOORS = {
  agent: 'Orkosi assistant',
  orkosi_agent: 'Orkosi assistant',
  assistant: 'Orkosi assistant',
  outside_agent: 'Outside agent',
  owner: 'You or your team',
  web: 'Read from the web',
  platform: 'Orkosi',
};
const named = (name, source) => (name ? `${name}${source === 'outside_agent' ? ' (outside agent)' : ''}` : DOORS[source] || 'Unknown');
export const writerOf = (row) => named(row.written_by || row.agent, row.source);
export const askerOf = (r) => (r.source === 'publish_gate' ? 'Before publishing' : named(r.requested_by_name, r.source));

/** A path as the library keeps it ("research/pricing.md"), or '' when it cannot be one. */
export function cleanPath(raw) {
  const path = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/\s+/g, '-');
  return /^[a-z][a-z0-9_]{1,29}(\/[a-z0-9][a-z0-9._-]{0,79}){1,4}$/.test(path) && !path.includes('..') ? path : '';
}

/** What is typed in the log's search: a type such as `work.finished` narrows by type, anything else is searched. */
export const typeOf = (words) => (/^[a-z][a-z0-9_]*\.[a-z0-9_.]+$/.test(words) ? words : '');

export const KINDS = {
  copy: ['Written copy', 'Judged as a piece of copy: a page section, an e-mail, a post, a product description.'],
  ad_creative: ['Ad creative', 'Judged as the words of an advertisement: headline, primary text, description, button.'],
  market_plan: ['Market plan', 'Judged as a go-to-market or marketing plan.'],
  brand_voice: ['Brand voice', 'Judged as a text, against the brand voice of this product.'],
  media: ['Picture or clip', ''],
};
export const kindOf = (kind) => KINDS[kind]?.[0] || fmt.words(kind) || 'Review';

export function verdictOf(r) {
  if (r.verdict === 'pass') return { label: 'Passed', tone: 'ok' };
  if (r.verdict === 'needs_work') return { label: 'Needs work', tone: 'warn' };
  if (r.approved || r.approved_at) return { label: 'Approved by a person', tone: 'info' };
  if (r.verdict === 'fail') return { label: 'Failed', tone: 'bad' };
  return { label: 'Not judged', tone: 'warn' };
}
/** A picture or clip that did not pass and that nobody has decided on. */
export const waitsForPerson = (r) => r.kind === 'media' && !['pass', 'needs_work'].includes(r.verdict) && !(r.approved || r.approved_at);

export const SEVERITY = { blocker: ['Must be fixed', 'bad'], high: ['Should be fixed', 'warn'] };
export const MODES = {
  off: ['No review', 'Generated pictures and clips are published without a review.'],
  advise: [
    'Review and tell me',
    'Every generated picture or clip is reviewed before it is published and the review is kept here. Nothing is held.',
  ],
  required: [
    'Review and hold what fails',
    'Every generated picture or clip is reviewed before it is published. One that fails, or that could not be reviewed, is held until a person decides.',
  ],
};
