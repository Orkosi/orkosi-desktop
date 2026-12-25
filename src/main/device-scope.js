'use strict';

// Stage alone is not an identity. A custom stage can change addresses, and
// each account can act for multiple workspaces on the same origin.
const stageOf = (env) => (env.id === 'custom' ? 'custom:' + env.origin : env.id);

function deviceKeyName(env, session) {
  const stage = stageOf(env);
  if (!session.signedIn()) return 'apiKey:local:' + stage;
  const user = session.user();
  const id = user?.id ?? user?.userId;
  const tenant = user?.active_tenant_id ?? user?.tenant_id;
  // No fallback to a stage-only or local key while identity is unresolved.
  if (!id || !tenant) return null;
  return 'apiKey:' + JSON.stringify([stage, String(id), String(tenant)]);
}
module.exports = { stageOf, deviceKeyName };
