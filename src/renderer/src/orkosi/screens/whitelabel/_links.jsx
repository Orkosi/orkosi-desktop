/**
 * _links.jsx — the newest connect links, made by the person's server or by hand here, and what became of each. A
 * test link can be made to walk through the page; its address is in that one answer only (the server keeps none), so
 * it is shown once. A link nobody finished can be revoked.
 *
 *   GET    /api/white-label/links?limit=&offset=
 *   POST   /api/white-label/links { network, account?, reference?, redirect_url?, product_slug?, expires_in_minutes }
 *   DELETE /api/white-label/links/:id
 */
import { useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { call } from '../../../desktop.js';
import { Badge, Copy, Empty, Field, Icon, Load, Modal, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Pick } from './_form.jsx';
import { Mark } from './_marks.jsx';

const PAGE = 25;
const STATES = {
  created: ['Created', 'muted'],
  opened: ['Opened', 'info'],
  completed: ['Completed', 'ok'],
  failed: ['Failed', 'bad'],
  expired: ['Expired', 'warn'],
  revoked: ['Revoked', 'muted'],
};
const open = (link) => link.state === 'created' || link.state === 'opened';

/** The link just made, shown this once. */
function Made({ link, onClose }) {
  return (
    <Modal
      title="Your test link"
      hint={`Copy it now. It is shown this once, works once, and expires ${fmt.time(link.expires_at)}.`}
      onClose={onClose}
      footer={
        <div className="row end">
          <Copy text={link.url} label="Copy link" />
          <button type="button" className="btn btn-sm" onClick={() => call('open:external', link.url).catch(() => {})}>
            Open it in the browser <Icon name="external-link" size={12} />
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      }
    >
      <code className="wl-address">{link.url}</code>
    </Modal>
  );
}

function NewLink({ networks, origins, limits, onClose, onMade }) {
  const { products } = useOrkosi();
  const [form, setForm] = useState({
    network: networks[0]?.id,
    account: '',
    reference: '',
    redirect: '',
    product: '',
    minutes: String(limits.expires_default_minutes || 30),
  });
  const { run, busy } = useAct();
  const set = (part) => setForm((f) => ({ ...f, ...part }));
  const network = networks.find((n) => n.id === form.network) || networks[0];
  const kinds = network.accounts || [];
  const account = kinds.find((k) => k.id === form.account)?.id || kinds[0]?.id;
  const minutes = Number(form.minutes);
  const most = limits.expires_max_minutes;
  const wrong = !Number.isInteger(minutes) || minutes < 1 || minutes > most;
  const make = async () => {
    const body = {
      network: network.id,
      ...(account ? { account } : {}),
      ...(form.reference.trim() ? { reference: form.reference.trim() } : {}),
      ...(form.redirect.trim() ? { redirect_url: form.redirect.trim() } : {}),
      ...(form.product ? { product_slug: form.product } : {}),
      expires_in_minutes: minutes,
    };
    const out = await run(() => api.post('/white-label/links', body));
    if (out) onMade(itemOf(out));
  };
  return (
    <Modal
      title="Create a test link"
      hint="A single-use link to the hosted page, the same your server gets from the API. Open it to walk through the page as one of your users would."
      yes="Create link"
      wide
      busy={busy}
      disabled={wrong}
      onClose={onClose}
      onSubmit={make}
    >
      <div className="ok-form">
        <Field label="Network">
          <select className="input select" value={network.id} onChange={(e) => set({ network: e.target.value, account: '' })}>
            {networks.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </Field>
        {kinds.length > 0 && <Pick label="Kind of account" value={account} options={kinds} onChange={(id) => set({ account: id })} />}
        <Field
          label="Your reference (optional)"
          hint="Your own id for the person, for example their user id in your product. It comes back to you with the result and is never shown on the page."
        >
          <input className="input" maxLength={200} value={form.reference} onChange={(e) => set({ reference: e.target.value })} />
        </Field>
        <Field
          label="Send the person back to (optional)"
          hint={
            origins.length
              ? `Where the person goes after connecting. It must be on one of your return sites: ${origins.join(', ')}`
              : 'You have no return site saved yet, so a test link cannot send the person back. Add one under Return sites and save.'
          }
        >
          <input
            className="input"
            disabled={!origins.length}
            placeholder={`${origins[0] || 'https://app.example.com'}/connected`}
            value={form.redirect}
            onChange={(e) => set({ redirect: e.target.value })}
          />
        </Field>
        <Field label="Product (optional)" hint="The product the account will belong to. Without one, it belongs to the workspace.">
          <select className="input select" value={form.product} onChange={(e) => set({ product: e.target.value })}>
            <option value="">The workspace</option>
            {products.map((p) => (
              <option key={p.id} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Expires after (minutes)"
          hint={`Up to ${most} minutes. A short life is safer.`}
          error={wrong && `A whole number of minutes from 1 to ${most}.`}
        >
          <input
            className="input"
            type="number"
            min={1}
            max={most}
            value={form.minutes}
            onChange={(e) => set({ minutes: e.target.value })}
          />
        </Field>
      </div>
    </Modal>
  );
}

export function Links({ networks, origins, limits }) {
  const [limit, setLimit] = useState(PAGE);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState(null);
  const read = useLoad(() => api.get('/white-label/links', { limit, offset: 0 }), [limit]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const networkOf = (id) => networks.find((n) => n.id === id) || { id, label: fmt.words(id) };
  const revoke = async (link) => {
    const yes = await confirm({
      title: `Revoke this ${networkOf(link.network).label} link?`,
      body: 'Whoever has it can no longer connect an account with it.',
      yes: 'Revoke',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/white-label/links/${link.id}`), 'The link is revoked.'))) read.reload(true);
  };
  const add = (
    <button type="button" className="btn btn-sm" onClick={() => setMaking(true)}>
      <Icon name="plus" /> Create a test link
    </button>
  );
  const rows = listOf(read.data);
  const total = totalOf(read.data) ?? rows.length;
  return (
    <Panel
      title="Connect links"
      hint={`Each link opens the hosted page once, for one person. Your server makes them with the API (scope connect:write). Up to ${limits.per_hour} an hour.`}
      actions={rows.length > 0 && add}
      flush
    >
      <Load
        state={read}
        isEmpty={() => !rows.length}
        empty={
          <Empty icon="link-2" title="No connect links yet" action={add}>
            Make a test link to open the hosted page and see it with your look.
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Connect links"
              rows={rows}
              cols={[
                {
                  key: 'network',
                  label: 'Network',
                  render: (l) => (
                    <span className="row">
                      <Mark network={networkOf(l.network)} /> {networkOf(l.network).label}
                    </span>
                  ),
                },
                { key: 'reference', label: 'Reference', render: (l) => l.reference || '' },
                {
                  key: 'state',
                  label: 'State',
                  render: (l) => (
                    <>
                      <Badge tone={STATES[l.state]?.[1]}>{STATES[l.state]?.[0] || fmt.words(l.state)}</Badge>
                      {l.state === 'failed' && l.error_message && <div className="muted">{l.error_message}</div>}
                    </>
                  ),
                },
                { key: 'source', label: 'Made by', render: (l) => (l.source === 'test' ? 'This page' : 'API') },
                { key: 'made', label: 'Made', render: (l) => fmt.time(l.created_at) },
                { key: 'ended', label: 'Finished or expires', render: (l) => fmt.time(l.finished_at || l.revoked_at || l.expires_at) },
                {
                  key: 'revoke',
                  label: '',
                  align: 'right',
                  render: (l) =>
                    open(l) && (
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => revoke(l)}>
                        Revoke
                      </button>
                    ),
                },
              ]}
            />
            <div className="wl-more muted">
              Showing {rows.length} of {total}, newest first
              {rows.length < total && limit < 100 && (
                <button type="button" className="btn btn-sm" onClick={() => setLimit(limit + PAGE)}>
                  Show more
                </button>
              )}
            </div>
          </>
        )}
      </Load>
      {making && (
        <NewLink
          networks={networks}
          origins={origins}
          limits={limits}
          onClose={() => setMaking(false)}
          onMade={(link) => {
            setMaking(false);
            setMade(link);
            read.reload(true);
          }}
        />
      )}
      {made && <Made link={made} onClose={() => setMade(null)} />}
      {asking}
    </Panel>
  );
}
