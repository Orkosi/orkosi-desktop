/**
 * _app.jsx — the hosting of the product in front, for the pages of Home. The routes under `/customer-apps/:appId`
 * name the product's hosting, not the product: it is found once in GET /api/apps by the product's own slug.
 *
 *   GET /api/apps      the products that have hosting: { data: [{ id, slug, customer_app_id, … }] }
 */
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Failed, Loading, useLoad } from '../../kit.jsx';

/** `{ base, id, ready, error, reload }`: `base` is '/customer-apps/<id>', or null for a product with no hosting. */
export function useApp() {
  const { product } = useOrkosi();
  const apps = useLoad(() => api.get('/apps', { limit: 200 }), [product.id]);
  const app = listOf(apps.data, 'apps').find((a) => a.slug === product.slug || a.product_slug === product.slug);
  const id = app ? String(app.customer_app_id ?? app.id) : null;
  return { id, base: id ? `/customer-apps/${id}` : null, ready: apps.data !== undefined, error: apps.error, reload: apps.reload };
}

/** What a page about the hosting shows while it is looked for, when that is refused, and when there is none. */
export function WithApp({ app, none, children }) {
  if (app.error) return <Failed error={app.error} onRetry={app.reload} />;
  if (!app.ready) return <Loading />;
  if (!app.base)
    return (
      <Empty icon="server" title="No hosting yet">
        {none}
      </Empty>
    );
  return children;
}
