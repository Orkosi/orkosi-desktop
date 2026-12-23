/**
 * _kit-copy.js: the words and the request examples of E-mail › Transactional kit, as the website says them
 * (views/email-kit/kit-copy.js). A key is never shown: YOUR_API_KEY stands in its place.
 */
const APP_NAME = 'Orkosi';
export const API_KEY_PLACEHOLDER = 'YOUR_API_KEY';
const EXAMPLE_RECIPIENT = 'customer@example.com';

/** The five languages the kit's fixed sentences are written in (backend kit-words.js LANGUAGES). */
export const KIT_LANGUAGES = Object.freeze([
  { code: 'en', name: 'English' },
  { code: 'pt', name: 'Português' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
]);

/** The language a preview opens in: the workspace's when the kit writes it, else English. */
export function startLanguage(code) {
  return KIT_LANGUAGES.some((l) => l.code === code) ? code : KIT_LANGUAGES[0].code;
}

const TYPE_WORDS = Object.freeze({
  string: 'Text',
  url: 'Link (https)',
  money: 'Amount with currency',
  date: 'Date',
  number: 'Number',
  items: 'List of line items',
});

/** A variable's type in words, with its length limit when it has one. */
export function typeLabel(variable) {
  const word = TYPE_WORDS[variable?.type] || String(variable?.type || 'Text');
  const max = Number(variable?.max_length);
  return variable?.type === 'string' && max > 0 ? `${word}, up to ${max} characters` : word;
}

/** An example value as one line of text (an amount or a list is shown as its JSON). */
export function exampleText(value) {
  if (value === undefined || value === null || value === '') return '';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The body an app posts to send this template by name. */
export function requestBody(template, slug) {
  return {
    ...(slug ? { app_slug: slug } : {}),
    to: EXAMPLE_RECIPIENT,
    template: template.key,
    data: template.example?.data || {},
  };
}

/** A single-quoted shell word: the JSON survives a paste into a terminal whatever it holds. */
const shellQuote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

/** @param {{ origin: string, path: string, slug: string, template: object }} p */
export function curlExample({ origin, path, slug, template }) {
  return [
    `curl -X POST ${origin}${path} \\`,
    `  -H "Authorization: Bearer ${API_KEY_PLACEHOLDER}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d ${shellQuote(JSON.stringify(requestBody(template, slug), null, 2))}`,
  ].join('\n');
}

/** @param {{ origin: string, path: string, slug: string, template: object }} p */
export function fetchExample({ origin, path, slug, template }) {
  const body = JSON.stringify(requestBody(template, slug), null, 2)
    .split('\n')
    .map((line, i) => (i === 0 ? line : `  ${line}`))
    .join('\n');
  return [
    `// On your server only: the key must never reach the browser.`,
    `const res = await fetch("${origin}${path}", {`,
    `  method: "POST",`,
    `  headers: {`,
    `    Authorization: \`Bearer \${process.env.ORKOSI_API_KEY}\`, // ${API_KEY_PLACEHOLDER}`,
    `    "Content-Type": "application/json",`,
    `  },`,
    `  body: JSON.stringify(${body}),`,
    `});`,
    `if (!res.ok) throw new Error((await res.json()).error?.message || "The e-mail was not sent");`,
  ].join('\n');
}

/**
 * The same e-mail from an app built on an Orkosi template: the kit's e-mail widget is already wired and the hosted
 * app carries its key, so there is nothing to set.
 * @param {{ template: object }} p
 */
export function templateAppExample({ template }) {
  const data = JSON.stringify(template.example?.data || {}, null, 2)
    .split('\n')
    .map((line, i) => (i === 0 ? line : `  ${line}`))
    .join('\n');
  return [
    `// An app built on one of the ${APP_NAME} templates, in its server code.`,
    `// No key to set: the hosted app already carries it.`,
    `const email = require("./lib/@system/Email/adapters/orkosi"); // from server/src`,
    ``,
    `await email.sendTemplate({`,
    `  to: "${EXAMPLE_RECIPIENT}",`,
    `  template: "${template.key}",`,
    `  data: ${data},`,
    `});`,
  ].join('\n');
}

/** The three ways the request is shown, in the order of the tabs. */
export const REQUEST_TABS = Object.freeze([
  { id: 'curl', label: 'curl', copy: 'curl request' },
  { id: 'js', label: 'JavaScript', copy: 'JavaScript request' },
  { id: 'kit', label: `${APP_NAME} template`, copy: `call for an app built on one of the ${APP_NAME} templates` },
]);

const KEY_WORDS = Object.freeze({
  live: { label: 'Key accepted', tone: 'ok' },
  refused: { label: 'Key refused', tone: 'bad' },
  missing: { label: 'No key yet', tone: 'warn' },
  unknown: { label: 'Key not checked', tone: 'muted' },
});

/** The badge of one hosted environment's key. */
export function keyWords(key) {
  return KEY_WORDS[key] || KEY_WORDS.unknown;
}

const WIDGET_WORDS = Object.freeze({
  installed: { label: 'Sends by itself', tone: 'ok' },
  behind: { label: 'Template update needed', tone: 'warn' },
});

/**
 * Does the product's template carry the e-mail module (connection.kit_widget)? Null when it is not known: the page
 * then says nothing rather than guess. `checking`: the app's template is being read right now, so the card says
 * that and asks again (KitConnection).
 * @param {{ state?: string, version?: string|null, checking?: boolean }|null|undefined} widget
 * @returns {{ label: string, tone: string, detail: string }|null}
 */
export function widgetWords(widget) {
  const words = WIDGET_WORDS[widget?.state];
  if (!words) {
    return widget?.checking ? { label: 'Checking the template', tone: 'muted', detail: "Reading your app's template" } : null;
  }
  const detail =
    widget.state === 'installed' ? `E-mail module ${widget.version || ''}`.trim() : 'The template is from before the e-mail module';
  return { ...words, detail };
}

const ENV_NAMES = Object.freeze({ prod: 'Live', production: 'Live', staging: 'Test copy', dev: 'Development' });

/** A hosted environment in the hub's words. */
export function environmentName(env) {
  return ENV_NAMES[env] || String(env || 'Environment');
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * What the connection card leads with: is this product's app sending through Orkosi?
 * @param {{ state?: string, activity?: { sent_7d?: number, ready_made_7d?: number } }} connection
 * @returns {{ tone: 'ok'|'info'|'warning'|'destructive'|'default', title: string, detail: string }}
 */
export function connectionWords(connection) {
  const sent = Number(connection?.activity?.sent_7d || 0);
  const readyMade = Number(connection?.activity?.ready_made_7d || 0);
  switch (connection?.state) {
    case 'sending':
      return {
        tone: 'ok',
        title: `Your app is sending through ${APP_NAME}`,
        detail: `${plural(sent, 'e-mail', 'e-mails')} in the last 7 days, ${readyMade} of them ready-made.`,
      };
    case 'ready':
      return {
        tone: 'info',
        title: 'Your app is connected and has not sent yet',
        detail: 'The hosted app carries its key. The first sign-up or password reset shows up here.',
      };
    case 'template_behind':
      return {
        tone: 'warn',
        title: `Your app's template does not send through ${APP_NAME} yet`,
        detail:
          'This product is on a template from before the e-mail module. Unless the app has a mail provider of its own, its sign-up and password reset e-mails are not sent. Update the template: the app then sends by itself from its next deploy.',
      };
    case 'key_refused':
      return {
        tone: 'bad',
        title: 'The key your hosted app carries is refused',
        detail: 'E-mails from that app are not going out. Deploy the app again: the deploy gives it a working key.',
      };
    default:
      return {
        tone: 'info',
        title: 'No app is connected yet',
        detail: `An app hosted on ${APP_NAME} connects by itself at its first deploy. An app you host elsewhere connects with a key.`,
      };
  }
}

/** Does this template carry anything of the owner's (a text or the off switch)? */
export function isCustomised(template) {
  const c = template?.customisation || {};
  return Boolean(c.subject_override || c.intro_override || c.enabled === false);
}
