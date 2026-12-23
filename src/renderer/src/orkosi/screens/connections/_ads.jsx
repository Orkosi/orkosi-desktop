/**
 * _ads.jsx — an ad network connected through its own sign-in or a key, the accounts to keep of a sign-in that
 * brought several, and one account: check it, disconnect it.
 *
 *   GET    /api/marketing/ads/accounts/connect/:network?product_slug=…      → { url }
 *   POST   /api/marketing/ads/accounts/connect/:network                     { api_key, partner_id, product_slug }
 *   GET    /api/marketing/ads/accounts/available?network=…&product_slug=…
 *   POST   /api/marketing/ads/accounts/choose                               { network, account_ids, product_slug }
 *   POST   /api/marketing/ads/accounts/:id/verify
 *   DELETE /api/marketing/ads/accounts/:id
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Load, Modal, Out, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { stateOf } from './_model.js';
import { SignInAt, useFields } from './_parts.jsx';

export function ConnectAds({ network, onClose, onDone, count }) {
  return network.connect === 'api_key' ? (
    <WithKey network={network} onClose={onClose} onDone={onDone} />
  ) : (
    <WithSignIn network={network} onClose={onClose} onDone={onDone} count={count} />
  );
}

function WithKey({ network, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const words = network.key_fields || {};
  const form = useFields([
    ...(words.id_label ? [{ key: 'partner_id', label: words.id_label, hint: words.id_hint }] : []),
    { key: 'api_key', label: words.key_label || 'API key', secret: true },
  ]);
  const save = async () => {
    const path = `/marketing/ads/accounts/connect/${seg(network.id)}`;
    if (await run(() => api.post(path, { ...form.values, product_slug: product.slug }), `${network.label} is connected.`)) onDone();
  };
  return (
    <Modal
      title={`Connect ${network.label}`}
      hint={network.connect_notice}
      onClose={onClose}
      onSubmit={save}
      yes="Connect"
      busy={busy}
      disabled={!form.ready}
    >
      {form.inputs}
    </Modal>
  );
}

function WithSignIn({ network, onClose, onDone, count }) {
  const { product, toast } = useOrkosi();
  const { run, busy } = useAct();
  const start = async () => {
    const out = await run(() => api.get(`/marketing/ads/accounts/connect/${seg(network.id)}`, { product_slug: product.slug }).then(itemOf));
    return out?.url;
  };
  // (connected when the list has more accounts of this network than it had, or accounts wait to be chosen)
  const look = async () => {
    const [mine, waiting] = await Promise.all([
      run(() => api.get('/marketing/ads/accounts', { product_slug: product.slug })),
      api.get('/marketing/ads/accounts/available', { network: network.id, product_slug: product.slug }).catch(() => null),
    ]);
    if (!mine) return undefined;
    const good = listOf(mine).filter((a) => a.provider === network.id && a.source !== 'platform' && a.status === 'active').length;
    if (good <= count && !listOf(waiting).length) return `${network.label} is not connected yet. Finish in the browser first.`;
    toast(listOf(waiting).length ? 'Choose the accounts to use.' : `${network.label} is connected.`, 'ok');
    onDone(listOf(waiting).length > 0);
    return true;
  };
  const need = network.login_requirement;
  return (
    <SignInAt
      title={`Connect ${network.label}`}
      hint={`You sign in at ${network.label} and choose the account. Your browser must be signed in to Orkosi too, with this same workspace.`}
      start={start}
      look={look}
      busy={busy}
      onClose={onClose}
    >
      {network.connect_notice && <p className="muted">{network.connect_notice}</p>}
      {need?.text && (
        <p>
          {need.text} {need.url && <Out href={need.url}>{need.link_label || 'Read how'}</Out>}
        </p>
      )}
    </SignInAt>
  );
}

/** A sign-in that brought several ad accounts: which of them Orkosi may use. */
export function ChooseAccounts({ network, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [picked, setPicked] = useState([]);
  const query = { network: network.id, product_slug: product.slug };
  const list = useLoad(() => api.get('/marketing/ads/accounts/available', query), [network.id, product.slug]);
  const save = async () => {
    const body = { ...query, account_ids: picked };
    if (await run(() => api.post('/marketing/ads/accounts/choose', body), 'The accounts are connected.')) onDone();
  };
  return (
    <Modal
      title={`Choose your ${network.label} accounts`}
      onClose={onClose}
      onSubmit={save}
      yes="Use these"
      busy={busy}
      disabled={!picked.length}
    >
      <Load state={list} isEmpty={(b) => !listOf(b).length} empty={<p className="muted">No account waits to be chosen.</p>}>
        {(body) =>
          listOf(body).map((a) => (
            <label key={a.id} className="cn-choice">
              <input
                type="checkbox"
                checked={picked.includes(Number(a.id))}
                onChange={(e) => setPicked(e.target.checked ? [...picked, Number(a.id)] : picked.filter((id) => id !== Number(a.id)))}
              />
              <span>{a.name || a.external_id}</span>
              <span className="muted">{[a.name && a.external_id, a.currency].filter(Boolean).join(' · ')}</span>
            </label>
          ))
        }
      </Load>
    </Modal>
  );
}

export function AdAccount({ account, network, onClose, onDone, onReconnect }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const base = `/marketing/ads/accounts/${seg(account.id)}`;
  const name = account.name || account.external_id;
  const [word, tone] = stateOf(account.status);
  const ours = account.source === 'platform';
  const remove = async () => {
    const yes = await confirm({
      title: `Disconnect ${name}?`,
      body: 'Its campaigns stay in the list and keep running on the network, but can no longer be paused or synced from here.',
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
            {ours ? (
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>
                  Disconnect
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={async () => (await run(() => api.post(`${base}/verify`), 'Checked.')) && onDone()}
                >
                  Check it
                </button>
                {account.status !== 'active' && (
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={onReconnect}>
                    Connect again
                  </button>
                )}
              </>
            )}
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
            ['Account number', account.external_id],
            ['Currency', account.currency],
          ]}
        />
        {ours && <p className="muted">Orkosi runs this account. There is nothing to set up.</p>}
        {account.last_error && !ours && <p className="ok-field-error">{account.last_error}</p>}
      </Modal>
      {asking}
    </>
  );
}
