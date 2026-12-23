/**
 * own-tool-step.js — what stands between a person and building a product's tasks with their own coding tool, from
 * what Orkosi says about the product's repository (GET /customer-apps/:appId/github-access) and about the person's
 * GitHub (GET /profile/github). Asked for by OwnToolAsk.jsx, one thing at a time.
 */

/**
 * 'ready'    the person already said yes for this product
 * 'closed'   the workspace is not offered it (or nothing could be read): nothing to ask
 * 'account'  no GitHub name yet, and the stage connects an account on GitHub's own page
 * 'name'     no GitHub name yet, and the stage takes a typed one
 * 'switch'   the name is there: the person's yes for this product is all that is missing
 * @param {{ own_tool?: boolean, own_tool_open?: boolean, username?: string|null }|null} access
 * @param {{ connect?: string }|null} [github]
 */
export function ownToolStep(access, github) {
  if (!access) return 'closed';
  if (access.own_tool) return 'ready';
  if (!access.own_tool_open) return 'closed';
  if (!access.username) return github?.connect === 'account' ? 'account' : 'name';
  return 'switch';
}
