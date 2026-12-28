/**
 * api/core.mjs — what every screen leans on: the person, their workspace and its products. The shapes are the real
 * server's (GET /api/products answers `{ products, page, meta }`; a product carries far more columns than a screen
 * reads, the ones kept here are the ones the app uses).
 */
export const ORG = '6d6962ba-0000-4000-8000-00000000e2e0';

export const ME = {
  id: '77',
  username: 'ana',
  email: 'ana@harbor.test',
  display_name: 'Ana',
  name: null,
  avatar_url: null,
  email_verified: true,
  locale: 'en',
  onboarding_completed: true,
  tenant_id: ORG,
  home_tenant_id: ORG,
  active_tenant_id: ORG,
  tenant_role: 'owner',
  effective_role: 'owner',
  companies: [
    { id: ORG, slug: 'harbor', name: 'Harbor', role: 'owner' },
    { id: '6d6962ba-0000-4000-8000-00000000e2e1', slug: 'quay', name: 'Quay Street', role: 'member' },
  ],
};

const product = (id, slug, name, extra = {}) => ({
  id,
  slug,
  name,
  description: '',
  tagline: '',
  status: 'active',
  type: 'customer',
  lifecycle_stage: 'live',
  brand_color: '#0052FF',
  accent_color: '#10B981',
  logo_path: null,
  favicon_path: null,
  landing_url: `https://${slug}.orkosi.app`,
  custom_domain: '',
  health_status: 'healthy',
  created_at: '2026-10-01T10:00:00.000Z',
  updated_at: '2026-12-20T10:00:00.000Z',
  ...extra,
});

export const seed = () => ({
  products: [
    product('101', 'harbor-cafe', 'Harbor Cafe', { tagline: 'Coffee by the water', description: 'The website of a cafe by the harbor.' }),
    product('102', 'quay-books', 'Quay Books', { tagline: 'A bookshop on the quay' }),
  ],
});

/** The app (hosting) of Harbor Cafe; Quay Books has none yet. A product made during a run has one, named from its id. */
export const APP = '0a1b2c3d-0000-4000-8000-000000000101';
const appIdOf = (p) => (p.slug === 'harbor-cafe' ? APP : `0a1b2c3d-0000-4000-8000-${String(p.id).padStart(12, '0')}`);

export const routes = {
  // the hosting of each product ("app"): the pages under /customer-apps/:id name it by this id, found by the slug
  'GET /apps': ({ state }) => ({
    data: state.products
      .filter((p) => p.slug !== 'quay-books')
      .map((p) => ({
        id: appIdOf(p),
        customer_app_id: p.customer_app_id,
        slug: p.slug,
        product_slug: p.slug,
        name: p.name,
        status: 'active',
        app_type: 'website',
        config: {},
      })),
    page: { limit: 200, offset: 0, total: state.products.length - 1, has_more: false },
  }),
  'GET /products': ({ state }) => ({
    products: state.products,
    page: { limit: 200, offset: 0, total: state.products.length, has_more: false },
    meta: { total: state.products.length, limit: 200, offset: 0, has_more: false },
  }),
};
