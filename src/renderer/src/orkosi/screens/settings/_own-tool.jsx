/**
 * _own-tool.jsx — building the tasks of a product with the person's own coding tool (Claude Code, Codex, Cursor).
 * The platform opens it workspace by workspace: closed, nothing is shown.
 * Routes: GET /customer-apps/:appId/github-access, PUT /customer-apps/:appId/github-access/own-tool; the product's app
 * id comes from GET /billing/products.
 */
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Panel, Toggle, useAct, useLoad } from '../../kit.jsx';
import { appIdOf } from './_parts.jsx';

export function OwnTool({ product }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const state = useLoad(async () => {
    const appId = await appIdOf(product);
    return appId ? { appId, ...itemOf(await api.get(`/customer-apps/${seg(appId)}/github-access`)) } : null;
  }, [product.slug]);
  const d = state.data;
  // an extra of the page: when it cannot be read, or the workspace does not have it, the page stands without it
  if (!d || (!d.own_tool_open && !d.own_tool)) return null;
  const prefix = d.own_branch_prefix || 'own/';
  const turn = async (on) => {
    const out = await run(
      () => api.put(`/customer-apps/${seg(d.appId)}/github-access/own-tool`, { on }),
      on ? 'Your coding tool can build this product now.' : 'Orkosi builds every task again.',
    );
    if (out !== undefined) state.reload(true);
  };
  return (
    <Panel
      title="Build with your own coding tool"
      hint={`Claude Code, Codex or Cursor builds the tasks of ${product.name} on your machine. Orkosi checks, reviews and ships them.`}
    >
      {d.username ? (
        <>
          <Toggle
            checked={Boolean(d.own_tool)}
            disabled={busy || (!d.own_tool_open && !d.own_tool)}
            onChange={turn}
            label="Let my coding tool build tasks"
          />
          <p className="muted">
            {d.own_tool
              ? `Connected as ${d.username}. Say "Take task 123 from Orkosi and build it": your tool pushes its work to ${prefix}task-123 and hands the task back.`
              : `You may then push branches that start with ${prefix}. The development and live branches stay closed: only Orkosi merges into them.`}
          </p>
        </>
      ) : (
        <div className="row between">
          <p className="muted">Add your GitHub username to your profile first, so the repository can be shared with you.</p>
          <button type="button" className="btn btn-sm" onClick={() => go('settings:profile')}>
            Open your profile
          </button>
        </div>
      )}
    </Panel>
  );
}
