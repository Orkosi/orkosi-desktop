/**
 * app-links.js — the window's side of a link that opens the app on a place (main/app-links.js reads the address):
 * the link a "Copy link" writes, which workspace a link is for, and what a link leads to once checked against what
 * the signed-in person can see. Pure; AppLink.jsx asks Orkosi and moves the app.
 */
import { HOME, MERGED, maySee, pageOf, placeOf } from './orkosi/nav.js';

export const SCHEME = 'orkosi';

/** The workspace a link is written for: its slug when it has one, else its id. */
export function workspaceWord(me) {
  const id = me?.active_tenant_id || me?.tenant_id || null;
  const company = (Array.isArray(me?.companies) ? me.companies : []).find((c) => c.id === id) || null;
  return company?.slug || id || null;
}

/**
 * The address of a place in the app.
 * @param {{ kind: 'task', id: string|number } | { kind: 'product', slug: string, page?: string|null } |
 *   { kind: 'conversation', id: string } | { kind: 'page', page: string }} target
 * @param {string|null} [workspace] the slug or the id of the workspace it is for
 */
export function linkTo(target, workspace = null) {
  const part = (s) => encodeURIComponent(String(s));
  let path;
  if (target.kind === 'task') path = `task/${part(target.id)}`;
  else if (target.kind === 'product')
    path = `product/${part(target.slug)}${target.page && target.page !== HOME ? `/${part(target.page)}` : ''}`;
  else if (target.kind === 'conversation') path = `conversation/${part(target.id)}`;
  else path = `page/${part(target.page)}`;
  return `${SCHEME}://${path}${workspace ? `?workspace=${part(workspace)}` : ''}`;
}

/**
 * The id a link names for the page in front: a page shown inside another one (at a tab) is named by its own id,
 * so the link leads back to that tab.
 */
export function pageIdFor(page, params) {
  const merged = MERGED.find((m) => m.into === page.id && m.tab && m.tab === params?.tab);
  return merged ? merged.id : page.id;
}

/**
 * Which workspace a link is for, against the person's. `same`: this one (or none named); `company`: another the
 * person is in, to ask about; `none`: one the person is not in.
 */
export function workspaceOf(target, me) {
  const want = target.workspace;
  if (!want) return { same: true };
  const companies = Array.isArray(me?.companies) ? me.companies : [];
  const active = me?.active_tenant_id || me?.tenant_id || null;
  const match = (c) => c.id === want || (c.slug && c.slug === want);
  const current = companies.find((c) => c.id === active);
  if ((current && match(current)) || want === active) return { same: true };
  const company = companies.find(match);
  return company ? { company } : { none: true };
}

/**
 * Where a link leads, among the pages of the bar: `{ page, params, product? }`, or `{ refuse }` with the words
 * for the person. A task or a conversation is checked with Orkosi by the caller: `aimOf` says which route.
 * @param {ReturnType<typeof import('../../main/app-links.js').readAppLink>} target
 * @param {{ products: any[], role: string|null }} have
 */
export function aimOf(target, { products, role }) {
  const pageAim = (asked, params = {}) => {
    const { page: id, params: given } = placeOf(asked, params);
    const page = pageOf(id);
    if (!page) return { refuse: 'This link leads to a page the app does not have.' };
    if (!maySee(page, role)) return { refuse: 'This link leads to a page your role in this workspace cannot open.' };
    return { page: id, params: given };
  };
  if (target.kind === 'page') return pageAim(target.page);
  if (target.kind === 'product') {
    const product = (products || []).find((p) => p.slug === target.slug);
    if (!product) return { refuse: 'This link leads to a product that is not in this workspace.' };
    const aim = pageAim(target.page || HOME);
    return aim.refuse ? aim : { ...aim, product: product.slug };
  }
  if (target.kind === 'task') return { ask: `/tasks/${encodeURIComponent(target.id)}`, page: 'tasks', params: { task: Number(target.id) } };
  if (target.kind === 'conversation')
    return {
      ask: `/messaging/conversations/${encodeURIComponent(target.id)}`,
      page: 'assistant',
      params: { conversation: target.id },
    };
  return { refuse: 'This link leads nowhere in the app.' };
}

/** What Orkosi's answer to a task or conversation link says: the product to put in front, or a refusal. */
export function arrivedAt(target, body, { products }) {
  if (target.kind === 'task') {
    const task = body?.task || body?.data || null;
    if (!task || String(task.id) !== String(target.id)) return { refuse: taskRefusal(target) };
    const product = (products || []).find((p) => p.slug === task.product_slug);
    return { product: product?.slug || null };
  }
  const conversation = body?.data?.conversation || body?.conversation || null;
  if (!conversation) return { refuse: 'This link leads to a conversation you cannot see in this workspace.' };
  return { product: null };
}

export const taskRefusal = (target) => `This link leads to task #${target.id}, which is not one you can see in this workspace.`;
