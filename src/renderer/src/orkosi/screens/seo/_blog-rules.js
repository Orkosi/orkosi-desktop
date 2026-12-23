/**
 * _blog-rules.js — the plain rules of where an article goes, without React: where published articles appear (the
 * line above the list), how an article stands on the product's own blog, how a delivery and a publishing
 * connection read. The website's BlogWhere.jsx and publishing/publishing.js (frontend/src/pages/Marketing/blog),
 * ported; tested in test/blog-rules.test.js.
 */

/**
 * @param {{ blog_url?: string|null, external?: boolean, publishing_connections?: number|null, blog_on_site?: boolean }|null|undefined} settings
 * @returns {'address'|'missing'|'external'|'nowhere'|'none'} `missing`: hosted here and the site has no blog yet;
 *   `external`: a connection takes the articles; `nowhere`: nothing does
 */
export function blogWhereState(settings) {
  if (settings?.blog_on_site === false && !settings?.external) return 'missing';
  if (settings?.blog_url) return 'address';
  if (!settings?.external) return 'none';
  return Number(settings.publishing_connections) > 0 ? 'external' : 'nowhere';
}

/** Nothing puts an article on the owner's website yet: publishing keeps it on Orkosi. */
export const blogNowhere = (settings) => blogWhereState(settings) === 'nowhere';

/** What the owner reads when the site did not say why it has no blog. */
export const MISSING_NOTE = 'The site of this product has no blog yet, so an article you publish stays here until it has one.';

/** What the owner reads where he is about to publish with nothing connected. */
export const NOWHERE_NOTE =
  'Your website is not hosted here, so an article needs a way to reach it: a publishing connection (WordPress, Ghost, Webflow and others), or the blog element on a page of your website. Neither is set up yet, so an article you publish stays here until one is.';

export const EXTERNAL_NOTE =
  'Articles you publish are sent to your publishing connections, and read as published once a connection has taken them. To show them on a page of your website as well, put the blog element on it and name that page under Settings.';

export const NONE_NOTE = 'This product has no public address yet. Articles you publish appear on its site once it is live.';

/** The sentence that follows wherever an article is said to be on the live site of a product with a test copy. */
export const TEST_COPY_NOTE = 'The test copy keeps its own articles.';

export const testCopySeparate = (settings) => settings?.test_copy_separate === true;

/**
 * How a connection reads in the list.
 * @returns {{ key: string, label: string, hint: string|null }} `key` picks the badge
 */
export function connectionStatus(destination) {
  if (!destination.is_active) return { key: 'paused', label: 'Switched off', hint: 'Articles are not sent here until you switch it on.' };
  if (destination.status === 'connected') return { key: 'connected', label: 'Connected', hint: null };
  if (destination.status === 'error')
    return { key: 'error', label: 'Needs attention', hint: destination.last_error || 'The last check failed.' };
  return {
    key: 'pending',
    label: 'Waiting for your site',
    hint: destination.last_error || 'Finish the setup on your side, then press Test.',
  };
}

const DELIVERY_LABELS = Object.freeze({ pending: 'Sending', delivered: 'Published', removed: 'Removed', failed: 'Failed' });
const DELIVERY_BADGE = Object.freeze({ pending: 'queued', delivered: 'published', removed: 'archived', failed: 'failed' });

/** @returns {{ key: string, label: string }} */
export function deliveryStatus(delivery) {
  if (delivery.status === 'pending' && Number(delivery.attempts) > 0) return { key: 'warning', label: 'Trying again' };
  return { key: DELIVERY_BADGE[delivery.status] || 'pending', label: DELIVERY_LABELS[delivery.status] || delivery.status };
}

/** What a delivery did: "Published", "Changed", "Taken down". */
export const ACTION_WORDS = Object.freeze({ publish: 'Published', update: 'Changed', remove: 'Taken down' });

/**
 * Where one article stands on the product's own blog (the row every article of the product goes to first).
 * @returns {{ key: string, label: string, live: boolean, problem: string|null }}
 */
export function ownBlogStatus(post) {
  if (post?.status === 'scheduled') return { key: 'scheduled', label: 'Scheduled', live: false, problem: null };
  if (post?.status !== 'published') return { key: 'draft', label: 'Not published', live: false, problem: null };
  if (post.on_site) return { key: 'published', label: 'Published', live: true, problem: null };
  return {
    key: 'warning',
    label: 'Not on your site yet',
    live: false,
    problem: post.site?.message || 'Your site has not taken it yet. It is tried again on its own for a day.',
  };
}

/** "3 of 5 connections", and whether one more fits. */
export function roomLine(count, limit) {
  return { text: `${count} of ${limit} connection${limit === 1 ? '' : 's'}`, full: count >= limit };
}

/** Display order of the catalogue's groups, with the heading each one gets. */
export const GROUPS = Object.freeze([
  { id: 'cms', label: 'Content systems' },
  { id: 'store', label: 'Online stores' },
  { id: 'builder', label: 'Sites built with an AI builder' },
  { id: 'automation', label: 'Automation' },
  { id: 'webhook', label: 'Any other site' },
]);

/** The catalogue by group, only the groups with entries; a service with no group stands under "Other". */
export function groupCatalogue(catalogue = []) {
  const known = GROUPS.map((g) => ({ ...g, items: catalogue.filter((d) => d.group === g.id) }));
  const rest = catalogue.filter((d) => !GROUPS.some((g) => g.id === d.group));
  return [...known, { id: 'other', label: 'Other places', items: rest }].filter((g) => g.items.length);
}
