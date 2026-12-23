/**
 * _key-words.js — what an API key is, in words: made by a person, by Orkosi for a product, or by this app when a
 * computer was connected; and the permissions a new one may carry (the website's own groups, its lib/api-catalogue.js).
 */
import { fmt } from '../../kit.jsx';

/** The key a computer with this app builds with: named by the approval ("CLI (Orkosi Desktop on Ana's Mac)"). */
export const isAppKey = (key) => /^CLI \(Orkosi Desktop\b/.test(String(key?.name || ''));

const MANAGED_NAME = /^platform-ai-([a-z][a-z0-9]*)(?:-\d+)?$/;
/** The mark of a key Orkosi made for a product, or null. */
export function managedOf(key) {
  if (key?.managed && typeof key.managed === 'object') return key.managed;
  const env = MANAGED_NAME.exec(String(key?.name || ''))?.[1];
  return env ? { env, product_name: null } : null;
}
export function managedTitle(key) {
  const mark = managedOf(key);
  const where = { dev: 'test site', prod: 'live site' }[mark?.env];
  return [mark?.product_name || 'One of your products', where].filter(Boolean).join(', ');
}

/** What a key may do as a list, or null when the answer does not say. */
export function scopesOf(key) {
  if (Array.isArray(key.scopes)) return key.scopes;
  try {
    const list = JSON.parse(key.scopes);
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

/** What its creative work cost this month, next to its limit; '' with neither. */
export function spendWords(key) {
  const cap = key.monthly_spend_cap_cents;
  const spent = Number(key.month_spend_cents) || 0;
  if (cap === null || cap === undefined) return spent ? `${fmt.num(spent)} credits spent on creative work this month` : '';
  return `${fmt.num(spent)} of ${fmt.num(cap)} credits spent on creative work this month`;
}

const GROUPS = {
  tasks: 'Tasks',
  products: 'Products',
  workspace: 'Workspace',
  social: 'Social publishing',
  connect: 'Connect links',
  ads: 'Ads',
  radar: 'Brand radar',
  bookings: 'Bookings',
  agents: 'Agents',
  protocols: 'Protocols',
  monitoring: 'Monitoring',
  knowledge: 'Knowledge',
  automations: 'Automations',
  data: 'Data',
  discovery: 'Discovery',
  teams: 'Teams',
  billing: 'Billing',
  ai: 'AI generation',
  email: 'Transactional e-mail',
};
const VERBS = { read: 'Read', write: 'Change', generate: 'Generate', send: 'Send' };

/** The permissions the server names, by area: `[{ area, label, scopes: [{ id, label }] }]`. */
export function scopeGroups(scopes) {
  const groups = new Map();
  for (const id of scopes) {
    const [area, verb] = String(id).split(':');
    if (!groups.has(area)) groups.set(area, { area, label: GROUPS[area] || area, scopes: [] });
    groups.get(area).scopes.push({ id, label: VERBS[verb] || verb });
  }
  const order = Object.keys(GROUPS);
  const at = (g) => order.indexOf(g.area) + 1 || order.length + 1;
  return [...groups.values()].sort((a, b) => at(a) - at(b));
}
