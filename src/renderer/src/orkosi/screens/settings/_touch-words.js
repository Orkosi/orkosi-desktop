/** _touch-words.js — what deleting a product removes, in the owner's words. Which kinds, and every number, are the server's. */
import { count } from './_parts.jsx';

const names = (list) => (Array.isArray(list) ? list.filter(Boolean).slice(0, 4).join(', ') : '');

/** One kind the deletion touches: `[title, detail]`. A kind not known here shows the server's own label. */
export function touchWords(item) {
  const f = item.facts || {};
  switch (item.kind) {
    case 'deploys':
      return [
        `Environments${f.environments ? ` (${count(f.environments)})` : ''}`,
        f.queued > 0
          ? `${count(f.queued)} waiting ${f.queued === 1 ? 'release is' : 'releases are'} cancelled now.`
          : f.environments > 0
            ? 'Every copy of your site stops answering.'
            : '',
      ];
    case 'domains':
      return ['Your own domains', names(f.domains ?? item.items) || 'None connected.'];
    case 'product_line':
      return ['The plan of this product', f.plans?.length ? 'It ends and its charge stops.' : 'No paid plan on this product.'];
    case 'cloud_infra':
      return ['Hosting', f.sites > 0 ? 'The site goes offline and its hosting is removed.' : 'Nothing is hosted.'];
    case 'cloud_resources':
      return [
        'Servers, database and storage of the site',
        f.own > 0 ? "Removed with the hosting, the data in the product's database included." : 'Nothing to remove.',
      ];
    case 'repository': {
      const repos = names(f.repositories ?? item.items);
      return ['Code repository', repos ? `Archived, never deleted: ${repos}` : 'None.'];
    }
    case 'tasks':
      return [
        'Tasks and what they made',
        f.open > 0
          ? `${count(f.open)} still open: paused now, cancelled on the day of the deletion. The history stays.`
          : 'The history stays.',
      ];
    case 'chat_rooms':
      return ['Conversations with the assistant and your agents', ''];
    case 'media':
      return ['Uploaded and generated files', ''];
    case 'analytics':
      return ['Visitor statistics and uptime history', ''];
    case 'billing':
      return ['Invoices, payments and credit history', 'Your accounts need them, so they stay.'];
    case 'product_record':
      return ['The product itself', 'It leaves your list of products.'];
    default:
      return [item.label, ''];
  }
}

/** What it means for the owner's own clients: `[{ title, detail, keep }]`. */
export function clientWords(owner) {
  const o = owner || {};
  const known = Number(o.clients?.known || 0);
  return [
    o.site?.address && { title: 'The address of your site', detail: `${o.site.address} stops working.` },
    {
      title: "Your clients' accounts and data",
      detail: `The accounts of your clients${known ? ` (${count(known)} signed up so far)` : ''} and everything they saved on the site are deleted.`,
    },
    o.payments?.connected !== false && {
      title: 'Payments from your clients',
      detail:
        'Your Stripe account stays yours. Subscriptions your clients pay are not cancelled: Stripe keeps charging them until you cancel them there.',
      keep: true,
    },
    { title: 'Your e-mail lists', detail: 'Your lists and contacts stay in your account.', keep: true },
  ].filter(Boolean);
}
