/**
 * _accounts.jsx — the Ad accounts tab of Ads: the accounts campaigns run on (and who pays each), connecting another
 * network, choosing among the accounts it answers with, and bringing in the campaigns that run there already. A
 * network's consent page is its own: it opens in the person's browser, and the state is read again after.
 *
 *   GET    /api/marketing/ads/accounts?product_slug          DELETE …/:id   POST …/:id/verify
 *   GET    /api/marketing/ads/networks?product_slug          `{ data, meta: { meta_ads } }`
 *   GET    /api/marketing/ads/accounts/connect/:network      `{ url }`; POST `{ api_key }` where a key connects it
 *   GET    /api/marketing/ads/accounts/available?network     POST /api/marketing/ads/accounts/choose
 *   GET    /api/marketing/ads/accounts/:id/remote-campaigns  POST …/:id/campaigns/import `{ campaign_ids }`
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { webPathOf } from '../../nav.js';
import { call } from '../../../desktop.js';
import { Badge, Field, Icon, Load, Modal, Out, Panel, Skeleton, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { RowButton, count, money, networkWords } from './_parts.jsx';

/** A network that connects with a key instead of a sign-in. */
function KeyForm({ network, onClose, onDone }) {
  const { product } = useOrkosi();
  const [key, setKey] = useState('');
  const [partner, setPartner] = useState('');
  const { run, busy } = useAct();
  // (which networks want a second value is said by the server, in `key_fields`)
  const fields = network.key_fields;
  const wantsPartner = Boolean(fields?.id_label);
  const connect = async () => {
    const body = { api_key: key.trim(), product_slug: product.slug, ...(wantsPartner ? { partner_id: partner.trim() } : {}) };
    if (!(await run(() => api.post(`/marketing/ads/accounts/connect/${network.id}`, body), `${network.label} is connected.`))) return;
    onDone();
    onClose();
  };
  return (
    <Modal
      title={`Connect ${network.label}`}
      hint={network.connect_notice}
      onClose={onClose}
      onSubmit={connect}
      yes="Connect"
      busy={busy}
      disabled={!key.trim() || (wantsPartner && !partner.trim())}
    >
      <Field label={fields?.key_label || 'API key'}>
        <input className="input" type="password" autoComplete="off" autoFocus value={key} onChange={(e) => setKey(e.target.value)} />
      </Field>
      {wantsPartner && (
        <Field label={fields.id_label} hint={fields.id_hint}>
          <input className="input" value={partner} onChange={(e) => setPartner(e.target.value)} />
        </Field>
      )}
    </Modal>
  );
}

/** Ticks among a list, for the accounts to use and for the campaigns to bring in. */
function PickList({ title, hint, load, label, yes, onPick, onClose }) {
  const read = useLoad(load, []);
  const [picked, setPicked] = useState([]);
  const { run, busy } = useAct();
  const pick = async () => {
    if (await run(() => onPick(picked))) onClose(true);
  };
  return (
    <Modal title={title} hint={hint} onClose={() => onClose(false)} onSubmit={pick} yes={yes} busy={busy} disabled={!picked.length}>
      <Load state={read} isEmpty={(b) => !listOf(b).length} empty={<p className="muted">There is nothing to choose.</p>}>
        {(body) =>
          listOf(body).map((row) => (
            <label key={row.id} className="ad-inline">
              <input
                type="checkbox"
                checked={picked.includes(row.id)}
                onChange={() => setPicked(picked.includes(row.id) ? picked.filter((x) => x !== row.id) : [...picked, row.id])}
              />
              {label(row)}
            </label>
          ))
        }
      </Load>
    </Modal>
  );
}

const ACCOUNT_TONE = {
  active: ['ok', 'Connected'],
  expired: ['bad', 'Sign in again'],
  error: ['bad', 'Has a problem'],
  disconnected: ['muted', 'Disconnected'],
};

export default function AccountsTab() {
  const { product, page, toast } = useOrkosi();
  const slug = product.slug;
  const [open, setOpen] = useState(null); // { kind: 'key'|'choose'|'import', … }
  const [away, setAway] = useState(null); // the network whose consent page was opened
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const accounts = useLoad(() => api.get('/marketing/ads/accounts', { product_slug: slug }), [slug]);
  const networks = useLoad(() => api.get('/marketing/ads/networks', { product_slug: slug }), [slug]);
  const rows = listOf(accounts.data).filter((a) => !a.metadata?.awaiting_choice);
  const meta = networks.data?.meta || {};
  // (Meta is told apart by the server: it is one of the list here)
  const list = [
    {
      id: 'meta',
      label: 'Meta (Facebook and Instagram)',
      connect: 'oauth',
      available: meta.meta_ads !== false,
      soon: Boolean(meta.meta_ads_soon),
      soon_reason: meta.meta_ads_soon_reason,
      connect_notice: meta.meta_ads?.connect_notice,
      awaiting_choice: meta.meta_ads?.awaiting_choice,
    },
    ...listOf(networks.data).filter((n) => n.id !== 'meta'),
  ];
  const reload = () => {
    accounts.reload(true);
    networks.reload(true);
  };

  /** The network an account is on, as the list knows it (or as much as its id says). */
  const networkOf = (a) => list.find((n) => n.id === a.provider) || { id: a.provider, label: networkWords(a.provider), connect: 'oauth' };
  const connect = async (network) => {
    if (network.connect === 'api_key') return setOpen({ kind: 'key', network });
    const query = { product_slug: slug, return_to: webPathOf(page, product) };
    const out = await run(() => api.get(`/marketing/ads/accounts/connect/${network.id}`, query));
    const url = out?.url || itemOf(out)?.url;
    if (!url) return undefined;
    await call('open:external', url).catch(() => {});
    return setAway(network);
  };
  const verify = async (a) => {
    const out = itemOf(await run(() => api.post(`/marketing/ads/accounts/${a.id}/verify`, {})));
    if (!out) return;
    if (out.status === 'active') toast(`${a.name} answers.`, 'ok');
    else toast(out.last_error || `${a.name} did not answer.`);
    accounts.reload(true);
  };
  const remove = async (a) => {
    const body = 'Orkosi can no longer read it or change its campaigns. What runs there keeps running.';
    if (!(await confirm({ title: `Disconnect ${a.name}?`, body, yes: 'Disconnect', danger: true }))) return;
    if (await run(() => api.del(`/marketing/ads/accounts/${a.id}`), 'Disconnected.')) reload();
  };
  /** Brings in the campaigns chosen, in as many steps as the server needs (`left` is what it did not reach). */
  const importAll = async (account, ids) => {
    let left = ids.map(String);
    let imported = 0;
    while (left.length) {
      const out = itemOf(
        await api.post(`/marketing/ads/accounts/${account.id}/campaigns/import`, { campaign_ids: left, product_slug: slug }),
      );
      imported += Number(out?.imported || 0) + Number(out?.updated || 0);
      const next = (out?.left || []).map(String);
      if (next.length >= left.length) throw new Error(`${next.length} campaigns did not come in. Import again.`);
      left = next;
    }
    toast(`${count(imported)} campaign${imported === 1 ? '' : 's'} imported.`, 'ok');
  };

  return (
    <div className="ok-stack">
      {asking}
      {open?.kind === 'key' && <KeyForm network={open.network} onClose={() => setOpen(null)} onDone={reload} />}
      {open?.kind === 'choose' && (
        <PickList
          title={`Which ${open.network.label} accounts?`}
          hint="Orkosi only uses the ones you choose."
          yes="Use them"
          load={() => api.get('/marketing/ads/accounts/available', { network: open.network.id, product_slug: slug })}
          label={(a) => `${a.name}${a.currency ? `, ${a.currency}` : ''}`}
          onPick={(ids) =>
            api.post('/marketing/ads/accounts/choose', { network: open.network.id, account_ids: ids.map(Number), product_slug: slug })
          }
          onClose={(done) => {
            setOpen(null);
            if (done) reload();
          }}
        />
      )}
      {open?.kind === 'import' && (
        <PickList
          title="Import campaigns"
          hint={`The campaigns that are on ${open.account.name}. They keep running as they are.`}
          yes="Import"
          load={() => api.get(`/marketing/ads/accounts/${open.account.id}/remote-campaigns`)}
          label={(c) => `${c.name}${c.imported ? ' (here already, read again)' : ''}`}
          onPick={(ids) => importAll(open.account, ids).then(() => true)}
          onClose={() => setOpen(null)}
        />
      )}
      {away && (
        <p className="ad-banner">
          <Icon name="external-link" /> Finish connecting {away.label} in the browser, then come back.
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setAway(null);
              reload();
            }}
          >
            I am done, look again
          </button>
        </p>
      )}
      <Panel title="Ad accounts" hint="The accounts your campaigns run on." flush>
        <Load state={accounts} skeleton={<Skeleton rows={3} cols={4} />}>
          {() => (
            <Table
              label="Ad accounts"
              rows={rows}
              empty="No ad account yet. Connect one below."
              cols={[
                {
                  key: 'name',
                  label: 'Account',
                  render: (a) => (
                    <span className="ada-account-cell">
                      <NetworkMark id={a.provider} tile size={16} />
                      <span className="ad-two">
                        <span>{a.name}</span>
                        <span className="muted">
                          {a.external_id && <span className="ada-id">{`${a.external_id}${a.currency ? ` · ${a.currency}` : ''}`}</span>}
                          {a.external_id ? ' — ' : ''}
                          {networkWords(a.provider)}, {a.source === 'platform' ? 'paid with your credits' : 'billed to you by the network'}
                        </span>
                      </span>
                    </span>
                  ),
                },
                {
                  key: 'status',
                  label: 'State',
                  render: (a) => {
                    const [tone, words] = ACCOUNT_TONE[a.status] || ['muted', fmt.words(a.status)];
                    return (
                      <span className="ad-two">
                        <Badge tone={tone} status={a.status}>
                          {words}
                        </Badge>
                        {a.last_error && <span className="muted">{a.last_error}</span>}
                        {a.status === 'expired' && a.source !== 'platform' && (
                          <span>
                            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => connect(networkOf(a))}>
                              <Icon name="refresh-cw" /> Connect {a.name} again
                            </button>
                          </span>
                        )}
                      </span>
                    );
                  },
                },
                {
                  key: 'spent',
                  label: 'Spent in all',
                  align: 'right',
                  render: (a) => (a.source === 'platform' ? '' : money(a.amount_spent_cents, a.currency)),
                },
                {
                  key: 'x',
                  label: '',
                  align: 'right',
                  render: (a) =>
                    a.source !== 'platform' && (
                      <>
                        {a.can_import_campaigns && (
                          <button type="button" className="btn btn-sm" onClick={() => setOpen({ kind: 'import', account: a })}>
                            Import campaigns
                          </button>
                        )}
                        <RowButton icon="rotate-cw" label={`Test ${a.name}`} disabled={busy} onClick={() => verify(a)} />
                        <RowButton icon="trash-2" label={`Disconnect ${a.name}`} disabled={busy} onClick={() => remove(a)} />
                      </>
                    ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Panel title="Networks" hint="Connect the ad accounts you have already." flush>
        <Load state={networks} skeleton={<Skeleton rows={3} cols={2} />}>
          {() =>
            list.map((n) => (
              <div key={n.id} className="ad-finding">
                <NetworkMark id={n.id} tile size={18} />
                <span className="ad-two">
                  <strong>{n.label}</strong>
                  <span className="muted">
                    {n.soon ? n.soon_reason || 'Soon.' : n.login_requirement?.text || n.connect_notice || 'You sign in on its own page.'}
                  </span>
                  {n.login_requirement?.url && <Out href={n.login_requirement.url}>{n.login_requirement.link_label}</Out>}
                </span>
                <span className="ad-inline">
                  {n.connected_accounts > 0 && <Badge tone="ok">{count(n.connected_accounts)} connected</Badge>}
                  {n.awaiting_choice > 0 && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen({ kind: 'choose', network: n })}>
                      Choose accounts
                    </button>
                  )}
                  {n.soon || n.available === false ? (
                    <Badge>Soon</Badge>
                  ) : (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => connect(n)}>
                      {n.connect === 'api_key' ? 'Connect with a key' : 'Connect (opens in the browser)'}
                    </button>
                  )}
                </span>
              </div>
            ))
          }
        </Load>
      </Panel>
    </div>
  );
}
