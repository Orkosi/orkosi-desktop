/**
 * _apps.jsx — an app connected through its own sign-in or its key, so that tasks and the assistant can use it.
 *
 *   POST   /api/connectors/:slug/connect        { values, product_slug } → { url } or { connected: true }
 *   DELETE /api/connectors/:slug?product_slug=…
 */
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Facts, Modal, fmt, useAct, useConfirm } from '../../kit.jsx';
import { SignInAt, useFields } from './_parts.jsx';

export function ConnectApp({ app, onClose, onDone }) {
  return app.auth_kind === 'oauth2' ? (
    <WithSignIn app={app} onClose={onClose} onDone={onDone} />
  ) : (
    <WithKey app={app} onClose={onClose} onDone={onDone} />
  );
}

function WithSignIn({ app, onClose, onDone }) {
  const { product, toast } = useOrkosi();
  const { run, busy } = useAct();
  const query = { product_slug: product.slug };
  const start = async () => {
    const out = await run(() => api.post(`/connectors/${seg(app.slug)}/connect`, query).then(itemOf));
    // (an app that needs no page of its own is connected at once)
    if (out?.connected) onDone();
    return out?.url;
  };
  const look = async () => {
    const body = await run(() => api.get('/connectors', query));
    if (!body) return undefined;
    if (!listOf(body, 'connectors').find((c) => c.slug === app.slug)?.connected)
      return `${app.name} is not connected yet. Finish in the browser first.`;
    toast(`${app.name} is connected.`, 'ok');
    onDone();
    return true;
  };
  return (
    <SignInAt
      title={`Connect ${app.name}`}
      hint={`You sign in at ${app.name} and choose what Orkosi may do.`}
      start={start}
      look={look}
      busy={busy}
      onClose={onClose}
    >
      {app.line && <p>{app.line}</p>}
    </SignInAt>
  );
}

function WithKey({ app, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const form = useFields(
    (app.key_fields || []).map((f) => ({
      key: f.name,
      label: f.title || fmt.words(f.name),
      hint: f.description,
      secret: f.secret,
      optional: f.required === false,
    })),
  );
  const save = async () => {
    const body = { product_slug: product.slug, ...(app.key_fields?.length ? { values: form.values } : {}) };
    if (await run(() => api.post(`/connectors/${seg(app.slug)}/connect`, body), `${app.name} is connected.`)) onDone();
  };
  return (
    <Modal title={`Connect ${app.name}`} hint={app.line} onClose={onClose} onSubmit={save} yes="Connect" busy={busy} disabled={!form.ready}>
      {app.key_notes && <p className="muted">{app.key_notes}</p>}
      {form.inputs}
    </Modal>
  );
}

export function ConnectedApp({ app, onClose, onDone, onReconnect }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const remove = async () => {
    const yes = await confirm({
      title: `Disconnect ${app.name}?`,
      body: 'Tasks and the assistant can no longer use it. What they made in it stays there.',
      yes: 'Disconnect',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/connectors/${seg(app.slug)}`, { product_slug: product.slug }), `${app.name} is disconnected.`)))
      onDone();
  };
  return (
    <>
      <Modal
        title={app.name}
        hint={app.line}
        onClose={onClose}
        footer={
          <div className="row end">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>
              Disconnect
            </button>
            <button type="button" className="btn" disabled={busy} onClick={onReconnect}>
              Connect again
            </button>
          </div>
        }
      >
        <Facts
          items={[
            ['Account', app.account_name],
            ['Connected', fmt.date(app.connected_at)],
          ]}
        />
      </Modal>
      {asking}
    </>
  );
}
