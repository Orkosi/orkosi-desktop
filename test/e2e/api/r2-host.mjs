/**
 * api/r2-host.mjs — what the second round of Hosting adds to the stand-in: the route that shows one custom secret
 * in clear on request (backend/routes/customer-apps/hosting-env-vars.js, GET …/env-vars/:key/reveal: an owner or
 * admin asks, the server logs who, and answers { key, value, is_secret }; a secret Orkosi manages is refused). The
 * list of variables (hosting.mjs) answers a secret without its value, as the server does; the values in clear live
 * only here. A secret written during the session was not kept by the stand-in, so it reveals as blank.
 */
import { refuse } from './index.mjs';

const E = '/customer-apps/:app/hosting/environments/:env';

export const seed = () => ({
  r2Secrets: { NEWSLETTER_API_KEY: 'nl_live_7f3a9c0d2e' },
});

export const routes = {
  [`GET ${E}/env-vars/:key/reveal`]: ({ params, state }) => {
    // (the environment's own variables: a part's are not read back, as on the server)
    const row = (state.hosting.vars[params.env] || []).find((v) => v.key === params.key && v.component_id === '327');
    if (!row) throw refuse(404, 'NOT_FOUND', 'Variable not found');
    if (row.managed && row.is_secret) throw refuse(403, 'FORBIDDEN', `${row.key} is managed by Orkosi and cannot be revealed`);
    return { data: { key: row.key, value: state.r2Secrets[row.key] ?? row.value ?? '', is_secret: row.is_secret } };
  },
};
