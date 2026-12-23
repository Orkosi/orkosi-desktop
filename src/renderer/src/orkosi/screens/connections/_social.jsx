/**
 * _social.jsx — a social network connected through its own sign-in (or the details it asks for), and one account:
 * check it, pause it, disconnect it.
 *
 *   POST   /api/white-label/links                          { network, account, product_slug } → { id, url }
 *   GET    /api/white-label/links/:id                      { state, error_message }
 *   POST   /api/marketing/social/accounts/credentials      { platform, credentials, product_slug }
 *   POST   /api/marketing/social/accounts/:id/refresh|pause|resume
 *   DELETE /api/marketing/social/accounts/:id
 */
import { useRef, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Field, Modal, fmt, useAct, useConfirm } from '../../kit.jsx';
import { stateOf } from './_model.js';
import { SignInAt, useFields } from './_parts.jsx';

export function ConnectSocial({ network, onClose, onDone }) {
  return network.connect?.mode === 'credentials' ? (
    <WithDetails network={network} onClose={onClose} onDone={onDone} />
  ) : (
    <WithSignIn network={network} onClose={onClose} onDone={onDone} />
  );
}

function WithDetails({ network, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const form = useFields((network.connect.fields || []).map((f) => ({ ...f, optional: f.required === false })));
  const save = async () => {
    const body = { platform: network.id, credentials: form.values, product_slug: product.slug };
    if (await run(() => api.post('/marketing/social/accounts/credentials', body), `${network.label} is connected.`)) onDone();
  };
  return (
    <Modal title={`Connect ${network.label}`} onClose={onClose} onSubmit={save} yes="Connect" busy={busy} disabled={!form.ready}>
      {form.inputs}
    </Modal>
  );
}

function WithSignIn({ network, onClose, onDone }) {
  const { product, toast } = useOrkosi();
  const { run, busy } = useAct();
  const kinds = (network.connect?.accounts || []).filter((k) => k.configured !== false && !k.awaiting_review);
  const [kind, setKind] = useState(kinds[0]?.id || '');
  const link = useRef(null);
  const start = async () => {
    link.current = await run(() =>
      api.post('/white-label/links', { network: network.id, product_slug: product.slug, ...(kind ? { account: kind } : {}) }).then(itemOf),
    );
    return link.current?.url;
  };
  const look = async () => {
    const now = await run(() => api.get(`/white-label/links/${seg(link.current.id)}`).then(itemOf));
    if (!now) return undefined;
    if (now.state === 'completed') {
      toast(`${network.label} is connected.`, 'ok');
      onDone();
      return true;
    }
    if (now.state === 'failed') return now.error_message || `${network.label} did not finish the connection. Open it again.`;
    if (now.state === 'expired' || now.state === 'revoked') return 'That page is no longer open to use. Open it again.';
    return `${network.label} is not connected yet. Finish in the browser first.`;
  };
  return (
    <SignInAt
      title={`Connect ${network.label}`}
      hint={`You sign in at ${network.label} and choose what Orkosi may do. Orkosi never sees your password.`}
      start={start}
      look={look}
      busy={busy}
      onClose={onClose}
    >
      {network.connect_notice && <p className="muted">{network.connect_notice}</p>}
      {kinds.length > 1 && (
        <Field label="What to connect">
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            {kinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
      )}
    </SignInAt>
  );
}

export function SocialAccount({ account, network, onClose, onDone, onReconnect }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const name = account.display_name || account.handle || network?.label;
  const base = `/marketing/social/accounts/${seg(account.id)}`;
  const [word, tone] = stateOf(account.status);
  const paused = account.status === 'paused';
  const pause = async () => {
    const yes =
      paused ||
      (await confirm({
        title: `Pause ${name}?`,
        body: 'It stays connected and keeps its posts and history. Nothing is published to it until you resume it.',
        yes: 'Pause',
      }));
    if (
      yes &&
      (await run(() => api.post(`${base}/${paused ? 'resume' : 'pause'}`), paused ? `${name} is on again.` : `${name} is paused.`))
    )
      onDone();
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Disconnect ${name}?`,
      body: 'Orkosi can no longer publish to it or read it. Posts that are scheduled for it are not sent.',
      yes: 'Disconnect',
      danger: true,
    });
    if (yes && (await run(() => api.del(base), `${name} is disconnected.`))) onDone();
  };
  return (
    <>
      <Modal
        title={name}
        hint={network?.label}
        onClose={onClose}
        footer={
          <div className="row end">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>
              Disconnect
            </button>
            {['active', 'paused'].includes(account.status) ? (
              <button type="button" className="btn" disabled={busy} onClick={pause}>
                {paused ? 'Resume' : 'Pause'}
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={onReconnect}>
                Connect again
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={async () => (await run(() => api.post(`${base}/refresh`), 'Checked.')) && onDone()}
            >
              Check it
            </button>
          </div>
        }
      >
        <Facts
          items={[
            [
              'State',
              <Badge key="s" tone={tone}>
                {word}
              </Badge>,
            ],
            ['Handle', account.handle],
            ['Followers', account.followers_count ? fmt.num(account.followers_count) : null],
          ]}
        />
        {account.last_error && <p className="ok-field-error">{account.last_error}</p>}
      </Modal>
      {asking}
    </>
  );
}
