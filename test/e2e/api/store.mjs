/**
 * api/store.mjs — the online store of Harbor Cafe: its shop, three products and three orders. Shapes read from
 * backend/routes/customer-apps/{store,store-orders}.js, backend/lib/schemas/routes/customer-apps/store.js and
 * backend/services/store-checkout/order-admin.js. The platform switch `store_catalog.enabled` is `state.stOn`:
 * off, GET /store answers `available: false` and every other route is refused 409 STORE_UNAVAILABLE.
 */
import { refuse } from './index.mjs';
import { PIXEL, nextId, page } from './comms.mjs';

const B = '/customer-apps/:id/store';
const ago = (days, hours = 0) => new Date(Date.now() - days * 86400000 - hours * 3600000).toISOString();
const slugOf = (name) =>
  String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const product = (id, name, price_cents, stock, status, more = {}) => ({
  id,
  name,
  slug: slugOf(name),
  description: null,
  images: [],
  price_cents,
  stock,
  status,
  sort_order: 0,
  created_at: ago(30),
  updated_at: ago(2),
  ...more,
});
const line = (name, quantity, unit_price_cents, image_url = null) => ({
  name,
  image_url,
  quantity,
  unit_price_cents,
  total_cents: quantity * unit_price_cents,
});
const order = (id, number, buyer_name, buyer_email, lines, more = {}) => {
  const subtotal_cents = lines.reduce((n, l) => n + l.total_cents, 0);
  const shipping_cents = 490;
  const tax_cents = Math.round((subtotal_cents + shipping_cents) * 0.23);
  return {
    id,
    number,
    status: 'paid',
    payment_status: 'paid',
    fulfilment_status: 'unfulfilled',
    buyer_email,
    buyer_name,
    shipping_address: { line1: 'Rua do Cais 12', line2: null, postal_code: '1200-109', city: 'Lisboa', state: null, country: 'PT' },
    currency: 'EUR',
    subtotal_cents,
    shipping_cents,
    tax_cents,
    total_cents: subtotal_cents + shipping_cents + tax_cents,
    refunded_cents: 0,
    tracking: null,
    notes: null,
    placed_at: ago(number === 12 ? 0 : 20 - number, 3),
    fulfilled_at: null,
    refunded_at: null,
    cancelled_at: null,
    confirmation_status: 'sent',
    updated_at: ago(0, 1),
    lines,
    ...more,
  };
};

export const seed = () => ({
  stOn: true,
  stShop: {
    id: 'sh-1',
    enabled: true,
    name: 'Harbor Cafe',
    currency: 'EUR',
    tax_percent: 23,
    shipping_cents: 490,
    created_at: ago(40),
    updated_at: ago(2),
  },
  stProducts: [
    product('pr-1', 'Mug', 1250, 3, 'active', {
      description: 'Blue ceramic, 300 ml',
      images: [{ url: '/storage/store-mug.png', alt: null }],
    }),
    product('pr-2', 'Harbor blend coffee 250 g', 890, null, 'active'),
    product('pr-3', 'Tote bag', 1800, 0, 'hidden'),
  ],
  stOrders: [
    order('o-12', 12, 'Ana Silva', 'ana@silva.test', [line('Mug', 2, 1250), line('Harbor blend coffee 250 g', 1, 890)]),
    order('o-11', 11, 'Tom Hale', 'tom@hale.test', [line('Tote bag', 1, 1800)], {
      status: 'fulfilled',
      fulfilment_status: 'sent',
      fulfilled_at: ago(8),
      tracking: { carrier: 'CTT', number: 'RR123456789PT', url: 'https://www.ctt.pt/track?RR123456789PT' },
    }),
    order('o-10', 10, null, 'rui@quay.test', [line('Mug', 1, 1250)], {
      status: 'refunded',
      payment_status: 'refunded',
      fulfilment_status: 'cancelled',
      refunded_cents: 1250 + 490 + Math.round((1250 + 490) * 0.23),
      refunded_at: ago(14),
      cancelled_at: ago(14),
      confirmation_status: 'failed',
    }),
  ],
});

const off = (state) => {
  if (!state.stOn) throw refuse(409, 'STORE_UNAVAILABLE', 'Online stores are not available yet.');
};
const admin = () => {}; // (the e2e runs sign in as an owner: every write is theirs)
const one = (rows, id, what) => {
  const found = rows.find((r) => String(r.id) === String(id));
  if (!found) throw refuse(404, 'NOT_FOUND', `${what} not found`);
  return found;
};
const soldOut = (p) => p.stock !== null && p.stock <= 0;
const counts = (rows) => ({
  active: rows.filter((p) => p.status === 'active' && !soldOut(p)).length,
  hidden: rows.filter((p) => p.status === 'hidden').length,
  sold_out: rows.filter(soldOut).length,
});
/** The mug's picture lives in the stand-in's storage, where the screen reads it from (no session is sent there). */
const keepPicture = (state, key) => {
  state.storage = state.storage || {};
  state.storage[key] = state.storage[key] || { type: 'image/png', size: PIXEL.length, data: PIXEL };
};
const listed = (o) => {
  const { lines, ...rest } = o;
  return { ...rest, items: lines.reduce((n, l) => n + l.quantity, 0) };
};

export const routes = {
  [`GET ${B}`]: ({ state }) => {
    if (!state.stOn) return { data: { available: false, shop: null, counts: null, role: 'admin' } };
    keepPicture(state, 'store-mug.png');
    return {
      data: {
        available: true,
        shop: state.stShop,
        counts: state.stShop ? counts(state.stProducts) : null,
        role: 'admin',
        product_name: 'Harbor Cafe',
      },
    };
  },
  [`PUT ${B}/shop`]: ({ state, body }) => {
    off(state);
    admin();
    const now = new Date().toISOString();
    if (!state.stShop) {
      state.stShop = {
        id: 'sh-1',
        enabled: false,
        name: body.name || null,
        currency: body.currency || 'EUR',
        tax_percent: 0,
        shipping_cents: 0,
        created_at: now,
        updated_at: now,
      };
      return { data: state.stShop };
    }
    if (body.currency && body.currency !== state.stShop.currency && state.stProducts.length)
      throw refuse(
        409,
        'STORE_HAS_PRODUCTS',
        'The currency cannot change while the store has products: every price is in it. Remove the products first.',
      );
    for (const key of ['enabled', 'name', 'currency', 'tax_percent', 'shipping_cents'])
      if (body[key] !== undefined) state.stShop[key] = body[key];
    state.stShop.updated_at = now;
    return { data: state.stShop };
  },
  [`GET ${B}/products`]: ({ state, query }) => {
    off(state);
    const q = String(query.q || '').toLowerCase();
    const rows = state.stProducts.filter((p) => (!query.status || p.status === query.status) && (!q || p.name.toLowerCase().includes(q)));
    return page(rows, {}, query);
  },
  [`POST ${B}/products`]: ({ state, body }) => {
    off(state);
    admin();
    if (!body.name) throw refuse(400, 'VALIDATION_ERROR', 'A product needs a name.');
    const made = product(`pr-${nextId()}`, body.name, body.price_cents, body.stock ?? null, body.status || 'hidden', {
      description: body.description ?? null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    state.stProducts.push(made);
    return [201, { data: made }];
  },
  [`GET ${B}/products/:row`]: ({ state, params }) => {
    off(state);
    return { data: one(state.stProducts, params.row, 'Product') };
  },
  [`PATCH ${B}/products/:row`]: ({ state, params, body }) => {
    off(state);
    admin();
    const p = one(state.stProducts, params.row, 'Product');
    if (body.images && body.images.some((img) => !p.images.some((had) => had.url === img.url)))
      throw refuse(400, 'VALIDATION_ERROR', 'A picture can only be reordered or removed here; upload a new one with its own call.');
    Object.assign(p, body, { updated_at: new Date().toISOString() });
    if (body.name) p.slug = slugOf(body.name);
    return { data: p };
  },
  [`DELETE ${B}/products/:row`]: ({ state, params }) => {
    off(state);
    admin();
    const p = one(state.stProducts, params.row, 'Product');
    state.stProducts = state.stProducts.filter((row) => row !== p);
    return { data: { id: p.id }, meta: { deleted: true } };
  },
  [`POST ${B}/products/:row/images`]: ({ state, params, body }) => {
    off(state);
    admin();
    const p = one(state.stProducts, params.row, 'Product');
    if (!body.data_base64) throw refuse(415, 'UNSUPPORTED_IMAGE', 'Use a PNG, JPEG or WebP picture.');
    if (p.images.length >= 12) throw refuse(409, 'TOO_MANY_IMAGES', 'A product shows 12 pictures at most. Remove one first.');
    const key = `store-${p.id}-${p.images.length + 1}.png`;
    keepPicture(state, key);
    p.images = [...p.images, { url: `/storage/${key}`, alt: body.alt ?? null }];
    p.updated_at = new Date().toISOString();
    return [201, { data: p }];
  },
  [`GET ${B}/orders`]: ({ state, query }) => {
    off(state);
    const rows = state.stOrders
      .filter((o) => o.status !== 'unpaid' && (!query.status || o.status === query.status))
      .sort((a, b) => b.placed_at.localeCompare(a.placed_at));
    return page(rows.map(listed), {}, query);
  },
  [`GET ${B}/orders/:row`]: ({ state, params }) => {
    off(state);
    return { data: one(state.stOrders, params.row, 'Order') };
  },
  [`POST ${B}/orders/:row/fulfil`]: ({ state, params, body }) => {
    off(state);
    admin();
    const o = one(state.stOrders, params.row, 'Order');
    if (o.status !== 'paid')
      throw refuse(409, 'ORDER_NOT_OPEN', 'Only a paid order that was not sent, refunded in full or cancelled can be marked fulfilled.');
    const now = new Date().toISOString();
    Object.assign(o, {
      status: 'fulfilled',
      fulfilment_status: 'sent',
      fulfilled_at: now,
      updated_at: now,
      tracking: body.tracking
        ? { carrier: body.tracking.carrier ?? null, number: body.tracking.number ?? null, url: body.tracking.url ?? null }
        : null,
      notes: body.note ?? null,
    });
    return { data: o };
  },
  [`POST ${B}/orders/:row/refund`]: ({ state, params, body }) => {
    off(state);
    admin();
    const o = one(state.stOrders, params.row, 'Order');
    const left = o.total_cents - o.refunded_cents;
    if (!['paid', 'partially_refunded'].includes(o.payment_status) || left <= 0)
      throw refuse(409, 'ORDER_NOT_REFUNDABLE', 'This order has nothing left to refund.');
    const amount = body.amount_cents ?? left;
    if (amount > left)
      throw refuse(409, 'REFUND_TOO_LARGE', `Only ${left} of this order is left to refund.`, [{ left_cents: left, currency: o.currency }]);
    const now = new Date().toISOString();
    o.refunded_cents += amount;
    o.refunded_at = now;
    o.updated_at = now;
    const whole = o.refunded_cents >= o.total_cents;
    o.payment_status = whole ? 'refunded' : 'partially_refunded';
    if (whole) {
      o.status = 'refunded';
      if (o.fulfilment_status === 'unfulfilled') {
        o.status = 'cancelled';
        o.fulfilment_status = 'cancelled';
        o.cancelled_at = now;
      }
    }
    const words = `${(amount / 100).toFixed(2)} ${o.currency} goes back to ${o.buyer_name || o.buyer_email} from the Stripe balance of Harbor Cafe. Banks take 5 to 10 days to show it.`;
    return { data: { order: o, refund: { amount_cents: amount, currency: o.currency, words } } };
  },
};
