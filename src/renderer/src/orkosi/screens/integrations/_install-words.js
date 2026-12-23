/**
 * _install-words.js — what a person reads on "Install on your website", per site builder: the website's own words
 * (its lib/embed-install.js). A builder the server names before this file knows it reads as "Another website".
 */

const ANYWHERE = Object.freeze({
  label: 'Another website',
  steps: Object.freeze([
    'Open the HTML of your site, or the layout every page shares.',
    'Paste the tag just before the closing </head> tag.',
    'Publish the site, then open any page of it once.',
  ]),
});

/** Builder id → its name and the steps that put the tag on every page. */
export const PLATFORM_GUIDES = Object.freeze({
  wordpress: {
    label: 'WordPress',
    steps: [
      'Install a header and footer code plugin (WPCode is a common one) from Plugins › Add new.',
      'Open the plugin’s Header & Footer page and paste the tag in the Header box.',
      'Save, then open any page of your site once.',
    ],
  },
  shopify: {
    label: 'Shopify',
    steps: [
      'Open Online Store › Themes, then Edit code on your live theme.',
      'Open layout/theme.liquid and paste the tag just before the closing </head> tag.',
      'Save, then open your shop once.',
    ],
  },
  webflow: {
    label: 'Webflow',
    steps: [
      'Open Site settings › Custom code.',
      'Paste the tag in Head code and save.',
      'Publish the site, then open any page of it once.',
    ],
  },
  wix: {
    label: 'Wix',
    steps: [
      'Open Settings › Custom code and choose Add custom code. Wix allows this on a site with a connected domain.',
      'Paste the tag, apply it to All pages and place it in Head.',
      'Apply, publish, then open any page of your site once.',
    ],
  },
  squarespace: {
    label: 'Squarespace',
    steps: [
      'Open Code injection (under Settings › Advanced, or Website tools on newer sites). It needs a plan with custom code.',
      'Paste the tag in the Header box and save.',
      'Open any page of your site once.',
    ],
  },
  framer: {
    label: 'Framer',
    steps: [
      'Open Site settings › General and find Custom code.',
      'Paste the tag in "Start of <head> tag" and save.',
      'Publish the site, then open any page of it once.',
    ],
  },
  tag_manager: {
    label: 'Google Tag Manager',
    steps: [
      'Create a tag of type Custom HTML and paste the tag in it.',
      'Use the All Pages trigger.',
      'Submit the container to publish it, then open any page of your site once.',
    ],
  },
  other: ANYWHERE,
});

/** @param {string|null|undefined} platform @returns {{ label: string, steps: readonly string[] }} */
export function guideFor(platform) {
  return (platform && Object.prototype.hasOwnProperty.call(PLATFORM_GUIDES, platform) && PLATFORM_GUIDES[platform]) || ANYWHERE;
}

/**
 * The builders as options of the picker, in the backend's order.
 * @param {readonly string[]|null|undefined} platforms
 * @returns {{ value: string, label: string }[]}
 */
export function platformOptions(platforms) {
  const ids = Array.isArray(platforms) && platforms.length ? platforms : Object.keys(PLATFORM_GUIDES);
  return ids.map((value) => ({ value, label: guideFor(value).label }));
}

/**
 * What a connected website's row says: the tag was seen on a page of it, or it is still waited for.
 * @param {{ installed?: boolean, last_seen_at?: string|null }|null|undefined} site
 * @returns {{ state: 'installed'|'waiting', label: string, tone: 'ok'|'muted' }}
 */
export function siteState(site) {
  return site && site.installed
    ? { state: 'installed', label: 'Installed', tone: 'ok' }
    : { state: 'waiting', label: 'Waiting for the tag', tone: 'muted' };
}

/** "2 of 5 websites" and whether one more fits. @param {number} count @param {number} limit */
export function sitesRoom(count, limit) {
  const max = Number(limit) > 0 ? Number(limit) : 0;
  return { text: max ? `${count} of ${max} websites` : `${count} websites`, full: max > 0 && count >= max };
}

/** How the cookie notice behaves, as the picker shows it (backend lib/embed/embed-settings.js CONSENT_MODES). */
export const CONSENT_OPTIONS = Object.freeze([
  {
    value: 'off',
    label: 'No notice',
    hint: 'Nothing is shown. For a site that does not need to ask its visitors.',
  },
  {
    value: 'own',
    label: 'My site already asks',
    hint: 'Your own cookie banner decides. Have it call window.orkosi.consent(true) or window.orkosi.consent(false) with the visitor’s answer.',
  },
  {
    value: 'notice',
    label: 'Show a notice',
    hint: 'The tag shows a small notice with Accept and Decline, in your words.',
  },
]);

/** The server-side line that signs a user's id, for the identity card. @param {string} secret */
export function identityExample(secret) {
  const key = secret || 'YOUR_SECRET';
  return [
    '// on your server (Node.js): sign the id of the signed-in user',
    "const crypto = require('crypto');",
    `const signature = crypto.createHmac('sha256', '${key}').update(String(user.id)).digest('hex');`,
    '',
    '// in the page: tell the tag who this is',
    'window.orkosi.identify(user.id, { name: user.name, email: user.email }, signature);',
    '',
    '// when the user signs out: the next person on this browser starts with an empty chat',
    'if (window.orkosi.messenger) window.orkosi.messenger.reset();',
  ].join('\n');
}
