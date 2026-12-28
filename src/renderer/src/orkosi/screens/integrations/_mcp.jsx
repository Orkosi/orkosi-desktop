import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Field, Panel, useAct, useConfirm } from '../../kit.jsx';
import { useOrkosi } from '../../context.js';

// This component is keyed by product. The server binds review IDs to the
// workspace, product, person, endpoint and tool definitions.
export function McpServers({ servers, reload }) {
  const { product, toast } = useOrkosi();
  const { busy, run } = useAct();
  const [confirm, asking] = useConfirm();
  const [editing, setEditing] = useState(false);
  const [endpoint, setEndpoint] = useState('');
  const [bearer, setBearer] = useState('');
  const [review, setReview] = useState(null);
  const [selected, setSelected] = useState([]);
  function reset() {
    setReview(null);
    setSelected([]);
    setEndpoint('');
    setBearer('');
    setEditing(false);
  }
  async function submit(event) {
    event.preventDefault();
    if (busy || (review && !selected.length)) return;
    const values = { endpoint: endpoint.trim(), bearer: bearer.trim() };
    if (review) values.approved = selected.join(',');
    const result = await run(async () => {
      const answer = itemOf(await api.post('/connectors/mcp/connect', { product_slug: product.slug, values }));
      if (review ? answer?.connected !== true : !answer?.tools?.length)
        throw new Error('No tools could be confirmed. Check this server and try again.');
      return answer;
    });
    if (!result) {
      setSelected([]);
      setReview(null);
      return;
    }
    if (!review) {
      setReview(result);
      return;
    }
    reset();
    toast('MCP server connected to ' + product.name + '.', 'ok');
    reload(true);
  }
  async function disconnect(server) {
    if (
      !(await confirm({
        title: 'Disconnect ' + server.name + '?',
        body:
          'Remove access for ' +
          product.name +
          ' and delete the stored token. A request already sent may finish. Revoke the token at the server too if needed.',
        yes: 'Disconnect',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del('/connectors/' + seg(server.slug), { product_slug: product.slug }), 'MCP server disconnected.')) {
      reset();
      reload(true);
    }
  }
  return (
    <Panel
      title="MCP servers"
      hint={'Tools approved for ' + product.name + '. Task access also depends on the workspace settings below.'}
      actions={
        !editing && (
          <button className="btn btn-sm" type="button" disabled={busy} onClick={() => setEditing(true)}>
            Add or reconnect a server
          </button>
        )
      }
    >
      {asking}
      {servers.map((server) => (
        <div key={server.slug} className="row">
          <div className="grow">
            <strong>{server.name}</strong>
            <p className="muted">{(server.actions || []).map((action) => action.name).join(', ')}</p>
          </div>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => disconnect(server)}>
            Disconnect
          </button>
        </div>
      ))}
      {editing && (
        <form className="ok-stack" onSubmit={submit}>
          <p>
            Use a trusted public Streamable HTTP server. Discovery sends your token to this address. Connecting the same address replaces
            the previous approval.
          </p>
          <Field label="Public HTTPS address">
            <input
              className="input"
              type="url"
              pattern="https://.+"
              required
              disabled={busy || !!review}
              value={endpoint}
              onChange={(event) => setEndpoint(event.target.value)}
            />
          </Field>
          <Field label="Bearer token (optional)">
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              disabled={busy || !!review}
              value={bearer}
              onChange={(event) => setBearer(event.target.value)}
            />
          </Field>
          {review && (
            <>
              <p>
                Choose up to 24 tools from <strong>{review.host}</strong>. Agents and permitted builds for {product.name} can send data and
                make changes through them without asking again. Calls may cost credits.
              </p>
              {review.tools.map((tool) => (
                <label key={tool.id} className="row">
                  <input
                    type="checkbox"
                    checked={selected.includes(tool.id)}
                    disabled={busy || (selected.length >= 24 && !selected.includes(tool.id))}
                    onChange={(event) =>
                      setSelected(event.target.checked ? [...selected, tool.id] : selected.filter((id) => id !== tool.id))
                    }
                  />
                  <span style={{ overflowWrap: 'anywhere' }}>
                    <strong>{tool.name}</strong> {tool.description}
                  </span>
                </label>
              ))}
            </>
          )}
          <div className="row end">
            <button type="button" className="btn" disabled={busy} onClick={reset}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || (!!review && !selected.length)}>
              {review ? 'Approve selected tools' : 'Discover tools'}
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
}
