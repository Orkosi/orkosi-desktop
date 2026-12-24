/**
 * _words.js — a widget's state in the website's own words: one pill, one action and the reason per state, the two ways
 * it gets onto a website, and what a pasted setting is read as. The website's `lib/widget-state.js` and
 * `lib/widget-delivery.js` say the same, so a widget reads alike in both.
 */

const LIKENESS = {
  messenger: 'Works like Intercom.',
  blog: 'Works like Ghost.',
  contact: 'Works like Formspree.',
  analytics: 'Works like Plausible.',
  legal: 'Works like Iubenda.',
  email: 'Works like Postmark templates.',
  seo: 'Works like Yoast.',
  'cookie-consent': 'Works like CookieYes.',
  'offer-popup': 'Works like Privy.',
  'auth-ui': 'Works like Clerk sign-up.',
};
const ICONS = {
  messenger: 'message-square-text',
  blog: 'rss',
  contact: 'clipboard-list',
  analytics: 'chart-column',
  bookings: 'calendar-check',
  legal: 'scale',
  email: 'mail',
  seo: 'search',
  'cookie-consent': 'cookie',
  'offer-popup': 'ticket',
  'auth-ui': 'door-open',
};
export const iconOf = (id) => ICONS[id] || 'blocks';
export const describe = (w) => [w.description, LIKENESS[w.id]].filter(Boolean).join(' ');

/**
 * The widgets that have a page of their own on the website (`widget-<id>` in its bar), in its order, with what only
 * that page has: `part` is its element in the embed answer, for one placed on a page; `openLabel` the words of the
 * button to where its content is managed. The app shows each inside the Widgets page, at the tab of its id.
 */
export const OWN_PAGES = {
  messenger: { openLabel: 'Open Chats' },
  blog: { part: 'blog', openLabel: 'Open the articles' },
  contact: { part: 'contact', openLabel: 'Open Leads' },
  bookings: { openLabel: 'Open Bookings' },
  legal: {},
  'cookie-consent': {},
  'auth-ui': {},
  'offer-popup': {},
};

const PERMISSIONS = { db: 'database', email: 'e-mail', network: 'the network', 'platform-ai': 'platform AI', storage: 'file storage' };
export const usesLine = (list) =>
  list?.length ? `Uses: ${list.map((p) => PERMISSIONS[p] || p).join(', ')}` : 'Uses: nothing outside the template';

/** The section of the website a widget's content is managed in: its editor, or null for one with nothing to manage. */
export const surfaceOf = (w) => w.surface || null;

const isOwnService = (w) => w.shipping === 'platform';

/** 'coming_soon' | 'unavailable' | 'available' | 'installing' | 'failed' | 'installed' */
function stateOf(w) {
  const install = String(w.install_status || '').toLowerCase();
  if (install === 'installing' || w.pending) return 'installing';
  if (install === 'failed') return 'failed';
  if (w.installed) return 'installed';
  if (w.shipping === 'planned') return 'coming_soon';
  if (w.template_behind === true || (w.available === false && w.shipping === undefined)) return 'unavailable';
  return 'available';
}

const FAILS_THERE =
  'If Environments shows a template update, install it and deploy. If there is none, or it still fails, report a problem.';
const notWorking = (w) =>
  w.id === 'contact'
    ? `A visitor who sends a message gets an error right now, so nothing reaches Leads. ${FAILS_THERE}`
    : `It is on your site and fails for visitors right now. ${FAILS_THERE}`;

/** Why a widget that is on and set up is not on the site yet. */
function notOnSite(w, site) {
  if (site.online === false) return 'Its page is switched off. Switch it on in its settings and it works on your site.';
  if (!isOwnService(w)) return 'It shows as live once your site is live with this page.';
  if (site.needs_setup) return 'Your site has no button for it yet. Open it and copy the button for your site.';
  if (w.id === 'cookie-consent' && w.settings?.cookiescript_id)
    return 'It shows as live once a visitor has opened a page of your site and CookieScript loaded your banner. If it stays like this, check the banner ID in Settings.';
  return 'It shows as live once a visitor has opened a page of your site that has it.';
}

const BACK_ON = {
  'cookie-consent': 'Switch it on and your banner is back on your site within a few minutes.',
  'offer-popup': 'Switch it on and the offer opens on your site after the delay you set.',
  bookings: 'Switch it on and it works on your site again within a few minutes.',
};

/** An installed widget: "Live on your site" is said only for one that is on, set up AND really there. */
function installed(w, base) {
  if (w.required)
    return { ...base, canSwitch: false, pill: ['Always on', 'ok'], reason: 'Part of every site. There is nothing to switch on or set up.' };
  const site = w.site && typeof w.site.set_up === 'boolean' ? w.site : null;
  if (!w.enabled)
    return {
      ...base,
      pill: ['Off', 'muted'],
      reason: isOwnService(w) ? BACK_ON[w.id] || 'Switch it on and the bubble is back on your site within a few minutes.' : null,
    };
  if (site?.needs_setup && !site.set_up)
    return { ...base, pill: ['Not set up yet', 'warn'], action: 'set_up', reason: 'Nothing is on your site yet. Set it up first.' };
  const on = { ...base, action: w.id === 'messenger' && isOwnService(w) ? 'test' : null };
  if (site?.on_site === false) return { ...on, pill: ['Set up, not on your site yet', 'warn'], reason: notOnSite(w, site) };
  if (site?.on_site === true && site.works === false) return { ...on, pill: ['Not working on your site', 'bad'], reason: notWorking(w) };
  return { ...on, pill: [site?.on_site === true ? 'Live on your site' : 'On', 'ok'] };
}

const CHANGING = { on: 'Turning on', off: 'Turning off', settings: 'Saving settings' };

/**
 * How a widget is shown: `pill` is [words, tone]; `action` is what it still needs ('install', 'retry', 'update',
 * 'change', 'set_up', 'test' or null); `canSwitch` is false while its switch would do nothing.
 */
export function viewOf(w) {
  const state = stateOf(w);
  const base = { state, canSwitch: state === 'installed' || state === 'failed', action: null, reason: null };
  if (state === 'installed') return installed(w, base);
  if (state === 'coming_soon') return { ...base, pill: ['Coming soon', 'muted'] };
  if (state === 'unavailable') return { ...base, pill: ['Not on this template', 'muted'], action: 'update' };
  if (state === 'available') return { ...base, pill: ['Not installed', 'muted'], action: 'install' };
  if (state === 'installing')
    return {
      ...base,
      pill: [w.pending ? 'Waiting for checks' : 'Installing', 'info'],
      action: w.pending || w.install_pr_url ? 'change' : null,
      reason: w.pending
        ? `${CHANGING[w.pending.change] || 'Saving'}: this is change ${w.pending.number}; it lands in a few minutes once its checks are green.`
        : null,
    };
  return {
    ...base,
    canSwitch: Boolean(w.installed),
    pill: [w.installed ? 'Last change failed' : 'Install failed', 'bad'],
    action: w.installed && (w.pending || w.install_pr_url) ? 'change' : 'retry',
    reason: w.install_error || 'The install did not finish.',
  };
}

const statusOf = (active) => (active === true ? 'on' : active === false ? 'off' : 'unknown');
const EXTERNAL = {
  tag: ['Paste one tag on your website (WordPress, Shopify, Webflow or anywhere else).', 'Install the tag'],
  connection: ['Or connect the blog your website already has, and articles are sent to it.', 'Connect your blog'],
  key: ['Your own server sends through the API with a key.', 'Open API keys'],
};

/** The two ways onto a website: `[{ id, title, words, status, note, actions: [{ label, path }] }]`, or none. */
export function waysOf(delivery) {
  if (!delivery?.hosted) return [];
  const { hosted, external } = delivery;
  const here = {
    id: 'hosted',
    title: 'On a site hosted here',
    words:
      hosted.active === false
        ? 'You have no site hosted here. If you add one, this comes with it.'
        : hosted.how === 'tag'
          ? 'Your site loads it on its own. There is nothing to install.'
          : 'It comes with your template. There is nothing to install.',
    status: statusOf(hosted.active),
    actions: [],
  };
  const there = { id: 'external', title: 'On your own website', actions: [] };
  if (!external)
    return [here, { ...there, status: 'none', words: 'Not available on a website hosted somewhere else yet.', note: delivery.gap }];
  const how = (external.how || []).filter((way) => EXTERNAL[way]);
  return [
    here,
    {
      ...there,
      status: statusOf(external.active),
      words: how.map((way) => EXTERNAL[way][0]).join(' '),
      note: external.note,
      actions: how
        .map((way) => ({ label: EXTERNAL[way][1], path: way === 'tag' ? external.install : external.connect }))
        .filter((a) => a.path),
    },
  ];
}

/** One sentence for the list: where it runs for this product, and the other way when there is one. */
export function runsLine(delivery) {
  if (!delivery?.hosted) return '';
  const here = delivery.hosted.active;
  const there = delivery.external ? statusOf(delivery.external.active) : 'none';
  if (here === true) {
    if (there === 'on') return 'Runs on your site here and on your own website.';
    return there === 'none'
      ? 'Runs on your site here. Not available on a website hosted somewhere else yet.'
      : 'Runs on your site here. It can also go on a website hosted somewhere else.';
  }
  if (here !== false) return '';
  if (there === 'on') return 'Runs on your own website.';
  return there === 'none'
    ? 'Needs a site hosted here. Not available on your own website yet.'
    : 'Not on your website yet. Set it up to put it there.';
}

/**
 * What a typed or pasted setting saves. A field with a `pattern` takes the part of a pasted snippet that matches it
 * (the whole CookieScript tag works as well as its ID). `ok` is false when nothing in it does.
 */
export function settingOf(raw, field) {
  const text = String(raw ?? '').trim();
  if (field.type === 'number') return text !== '' && Number.isFinite(Number(text)) ? { value: Number(text), ok: true } : { ok: false };
  if (!field.pattern || text === '') return { value: text, ok: true };
  const whole = new RegExp(field.pattern);
  if (whole.test(text)) return { value: text, ok: true };
  const inner = new RegExp(field.pattern.replace(/^\^/, '').replace(/\$$/, ''), 'i');
  const found = text.match(inner)?.[0].toLowerCase() || '';
  return found && whole.test(found) ? { value: found, ok: true } : { ok: false };
}

/** The settings as they are now: what was saved over what each field comes with. */
export const settingsOf = (w) =>
  Object.fromEntries(Object.entries(w.settings_schema || {}).map(([name, field]) => [name, w.settings?.[name] ?? field.default]));

/** The list is the last one known: the code host is busy. */
export function staleLine(stale) {
  const at = stale?.retry_at ? new Date(stale.retry_at) : null;
  const when =
    at && !Number.isNaN(at.getTime())
      ? `Live again at ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
      : 'Live again in a few minutes.';
  return `Showing the last known state: the code host is busy right now. ${when} Changes still go through.`;
}
