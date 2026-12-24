/**
 * api-match.mjs — does Orkosi's service still answer a route the app asks? Pure: the website's own inventory of
 * routes (docs/api/ROUTES.md of its repository) in, an answer out. `scripts/api-check.mjs` asks it for every route
 * of the stand-in the end-to-end runs use, which is every route a screen asks.
 */

/** The rows of the inventory: `| GET | `/api/tasks/:id` | … |` → `{ method, path }`. */
export function parseRoutes(markdown) {
  const routes = [];
  for (const line of String(markdown).split('\n')) {
    const m = /^\|\s*(GET|POST|PUT|PATCH|DELETE|ALL)\s*\|\s*`([^`]+)`\s*\|/.exec(line);
    if (m) routes.push({ method: m[1], path: m[2].replace(/\/+$/, '') || '/' });
  }
  return routes;
}

/** A part of a path that stands for any value: `:id` in the app's route, `:id` or `${action}` in the service's. */
const open = (part) => part.startsWith(':') || part.startsWith('${');

/**
 * The service's route that answers `call`, or null. A part the app fills with a value (`:id`) must meet a part the
 * service leaves open too: `GET /tasks/:id` is not answered by `GET /tasks/dashboard` alone. A fixed word of the app
 * may meet an open part of the service (`/ads/campaigns/:id/pause` against `/ads/campaigns/:id/:action`).
 *
 * @param {{ method: string, path: string }[]} routes
 * @param {{ method: string, path: string }} call
 */
export function answeredBy(routes, call) {
  const want = call.path.replace(/\/+$/, '').split('/');
  return (
    routes.find((route) => {
      if (route.method !== call.method && route.method !== 'ALL') return false;
      const has = route.path.split('/');
      if (has.length !== want.length) return false;
      return want.every((part, i) => (open(part) ? open(has[i]) : has[i] === part || open(has[i])));
    }) || null
  );
}

/** `GET /products/:id/domains` of the stand-in → `{ method: 'GET', path: '/api/products/:id/domains' }`. */
export function callOf(key) {
  const [method, ...rest] = String(key).trim().split(/\s+/);
  return { method, path: `/api${rest.join(' ')}`.replace(/\/+$/, '') };
}
