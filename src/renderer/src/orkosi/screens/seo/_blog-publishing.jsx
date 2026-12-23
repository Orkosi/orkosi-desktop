/**
 * _blog-publishing.jsx — "Where they go": the product's own website, and the other places its articles are sent to
 * (WordPress, Shopify, Zapier …): connect one, choose what it does, test it, and see each delivery.
 *
 *   GET    /api/marketing/blog/publishing?product_slug       `{ site, destinations, catalogue, limit }`
 *   POST   /api/marketing/blog/destinations                  what was typed is tried before it is kept
 *   PATCH|DELETE /api/marketing/blog/destinations/:id        `{ is_active, remove_on_unpublish, settings, credentials }`
 *   POST   /api/marketing/blog/destinations/:id/test | secret
 *   GET    /api/marketing/blog/destinations/oauth/:provider/start   `{ url }`: that service's own page (the browser)
 *   GET    /api/marketing/blog/deliveries?product_slug       POST …/deliveries/:id/retry
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { webPathOf } from '../../nav.js';
import { call } from '../../../desktop.js';
import {
  Badge,
  Copy,
  Empty,
  Field,
  Icon,
  Load,
  Modal,
  Out,
  Panel,
  Rows,
  Table,
  Toggle,
  fmt,
  toneOf,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';

const applies = (field, form) => !field.when || form[field.when.key] === field.when.equals;

/** One field as the service describes it; a kept secret is never shown again, only that it is there. */
function Control({ field, value, kept, options, onChange }) {
  const list = field.optionsFrom ? options?.[field.optionsFrom] : field.options;
  return (
    <Field label={field.label} hint={kept ? 'Kept. Type a new one only to change it.' : field.help}>
      {field.type === 'select' ? (
        <select className="input select" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose one</option>
          {(list || []).map((o) => (
            <option key={o.value ?? o.id} value={o.value ?? o.id}>
              {o.label ?? o.name}
            </option>
          ))}
        </select>
      ) : (
        <input
          className="input"
          type={field.type === 'secret' ? 'password' : 'text'}
          autoComplete="off"
          value={value ?? ''}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

function Connect({ service, onClose, onConnected }) {
  const { product, page } = useOrkosi();
  const [form, setForm] = useState({});
  const [opened, setOpened] = useState(false);
  const { run, busy } = useAct();
  const fields = (service.fields || []).filter((f) => applies(f, form));
  const missing = fields.some((f) => f.required && !String(form[f.key] || '').trim());
  const oauth = service.connect === 'oauth';
  const done = () => {
    onConnected();
    onClose();
  };
  const connect = async () => {
    if (oauth) {
      if (opened) return done();
      const query = { product_slug: product.slug, return_to: webPathOf(page, product) };
      const out = await run(() => api.get(`/marketing/blog/destinations/oauth/${service.id}/start`, query));
      if (!itemOf(out)?.url) return undefined;
      await call('open:external', itemOf(out).url).catch(() => {});
      return setOpened(true);
    }
    const credentials = Object.fromEntries(fields.map((f) => [f.key, String(form[f.key] || '').trim()]).filter(([, v]) => v));
    const body = { product_slug: product.slug, provider: service.id, credentials };
    if (await run(() => api.post('/marketing/blog/destinations', body), `${service.name} is connected.`)) done();
    return undefined;
  };
  return (
    <Modal
      title={`Connect ${service.name}`}
      hint={service.summary}
      onClose={onClose}
      onSubmit={connect}
      yes={oauth ? (opened ? 'I am done, look again' : 'Sign in (opens in the browser)') : 'Connect'}
      busy={busy}
      disabled={missing || service.ready === false}
    >
      {service.ready === false && <p className="muted">This one is not ready at Orkosi yet.</p>}
      {service.steps?.length > 0 && (
        <ol className="se-steps">
          {service.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      {fields.map((f) => (
        <Control key={f.key} field={f} value={form[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} />
      ))}
      {service.website && <Out href={service.docs || service.website}>{service.name} in the browser</Out>}
    </Modal>
  );
}

function Manage({ row, service, onClose, onChanged }) {
  const [settings, setSettings] = useState(row.settings || {});
  const [credentials, setCredentials] = useState({});
  const [secret, setSecret] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const path = `/marketing/blog/destinations/${row.id}`;
  const change = async (body, words) => {
    const out = await run(() => api.patch(path, body), words);
    if (out) onChanged();
    return out;
  };
  const save = async () => {
    const typed = Object.fromEntries(Object.entries(credentials).filter(([, v]) => String(v).trim()));
    const body = { settings, ...(Object.keys(typed).length ? { credentials: typed } : {}) };
    if (await change(body, 'Saved.')) onClose();
  };
  const remove = async () => {
    const body = 'Articles already there stay there. New ones are no longer sent.';
    if (!(await confirm({ title: `Disconnect ${row.name}?`, body, yes: 'Disconnect', danger: true }))) return;
    if (!(await run(() => api.del(path), `${row.name} is disconnected.`))) return;
    onChanged();
    onClose();
  };
  const reveal = async () => {
    const out = await run(() => api.post(`${path}/secret`, {}));
    if (out) setSecret(itemOf(out).secret);
  };
  const known = {
    ...Object.fromEntries(Object.entries(row.fields || {}).map(([k, v]) => [k, typeof v === 'object' ? '' : v])),
    ...credentials,
  };
  if (asking) return asking;
  return (
    <Modal title={row.name} hint={row.label || undefined} onClose={onClose} onSubmit={save} busy={busy}>
      {row.last_error && <p className="se-bad">{row.last_error}</p>}
      <Toggle
        checked={row.is_active}
        disabled={busy}
        label="Send new articles here"
        onChange={(on) => change({ is_active: on }, on ? 'Articles are sent there again.' : 'Paused.')}
      />
      {row.capabilities?.remove && (
        <Toggle
          checked={row.remove_on_unpublish}
          disabled={busy}
          label="Take an article down there too"
          hint="When you unpublish it here."
          onChange={(on) => change({ remove_on_unpublish: on }, 'Saved.')}
        />
      )}
      {(service?.settings || []).map((f) => (
        <Control
          key={f.key}
          field={f}
          value={settings[f.key] ?? f.default}
          options={row.options}
          onChange={(v) => setSettings({ ...settings, [f.key]: v })}
        />
      ))}
      {(service?.fields || [])
        .filter((f) => f.type === 'secret' && applies(f, known))
        .map((f) => (
          <Control
            key={f.key}
            field={f}
            kept={row.fields?.[f.key]?.configured}
            value={credentials[f.key]}
            onChange={(v) => setCredentials({ ...credentials, [f.key]: v })}
          />
        ))}
      {row.has_generated_secret && (
        <div className="se-inline">
          {secret ? (
            <Copy text={secret} label="Copy the secret" />
          ) : (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={reveal}>
              Show the secret
            </button>
          )}
          {service?.receiverPrompt && <Copy text={service.receiverPrompt} label="Copy the instructions for your site" />}
        </div>
      )}
      <div>
        <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
          Disconnect
        </button>
      </div>
    </Modal>
  );
}

function Deliveries() {
  const { product } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/blog/deliveries', { product_slug: product.slug, limit: 30 }), [product.slug]);
  const { run, busy } = useAct();
  const again = async (d) => {
    if (await run(() => api.post(`/marketing/blog/deliveries/${d.id}/retry`, {}), 'It is being sent again.')) read.reload(true);
  };
  return (
    <Panel title="Sent lately" flush>
      <Load state={read}>
        {(body) => (
          <Table
            label="Sent lately"
            rows={listOf(body)}
            empty="Nothing was sent yet."
            cols={[
              { key: 'post_title', label: 'Article', render: (d) => d.post_title || d.title || 'An article' },
              { key: 'name', label: 'To' },
              {
                key: 'status',
                label: 'State',
                render: (d) => (
                  <span className="se-two">
                    <Badge tone={toneOf(d.status)}>{fmt.words(d.status)}</Badge>
                    {d.error && <span className="muted">{d.error}</span>}
                  </span>
                ),
              },
              { key: 'updated_at', label: 'When', render: (d) => fmt.ago(d.updated_at) },
              {
                key: 'x',
                label: '',
                align: 'right',
                render: (d) =>
                  d.status === 'failed' ? (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => again(d)}>
                      Send again
                    </button>
                  ) : (
                    d.url && <Out href={d.url}>Open</Out>
                  ),
              },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}

export default function PublishingTab() {
  const { product, toast } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/blog/publishing', { product_slug: product.slug }), [product.slug]);
  const [adding, setAdding] = useState(null); // a service of the catalogue
  const [managing, setManaging] = useState(null); // a destination's id
  const { run, busy } = useAct();
  const { site, destinations = [], catalogue = [], limit } = itemOf(read.data) || {};
  const managed = destinations.find((d) => d.id === managing);
  const test = async (d) => {
    const out = itemOf(await run(() => api.post(`/marketing/blog/destinations/${d.id}/test`, {})));
    if (!out) return;
    if (out.ok) toast(`${d.name} answers.`, 'ok');
    else toast(out.message || out.error || `${d.name} did not answer.`);
    read.reload(true);
  };
  const full = limit && destinations.length >= limit;
  return (
    <div className="ok-stack">
      {adding && <Connect service={adding} onClose={() => setAdding(null)} onConnected={() => read.reload(true)} />}
      {managed && (
        <Manage
          key={managed.id}
          row={managed}
          service={catalogue.find((c) => c.id === managed.provider)}
          onClose={() => setManaging(null)}
          onChanged={() => read.reload(true)}
        />
      )}
      <Load state={read}>
        {() => (
          <>
            <Panel title="Your website">
              <div className="se-inline">
                <Badge tone={site?.available ? 'ok' : 'warn'}>{site?.available ? 'Articles show there' : 'Not there yet'}</Badge>
                {site?.message && <span className="muted">{site.message}</span>}
              </div>
            </Panel>
            <Panel title="Other places" hint={limit ? `Each published article is sent there too. Up to ${limit}.` : undefined} flush>
              {destinations.length ? (
                <Table
                  label="Other places"
                  rows={destinations}
                  onRow={(d) => setManaging(d.id)}
                  cols={[
                    {
                      key: 'name',
                      label: 'Place',
                      render: (d) => (
                        <span className="se-two">
                          <span>{d.name}</span>
                          <span className="muted">{d.last_error || d.label}</span>
                        </span>
                      ),
                    },
                    {
                      key: 'status',
                      label: 'State',
                      render: (d) => (
                        <Badge tone={d.is_active ? toneOf(d.status) : 'muted'}>{d.is_active ? fmt.words(d.status) : 'Paused'}</Badge>
                      ),
                    },
                    { key: 'last_delivery_at', label: 'Last sent', render: (d) => fmt.ago(d.last_delivery_at) || 'Not yet' },
                    {
                      key: 'x',
                      label: '',
                      align: 'right',
                      render: (d) => (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            test(d);
                          }}
                        >
                          Test
                        </button>
                      ),
                    },
                  ]}
                />
              ) : (
                <Empty icon="plug" title="No other place yet">
                  Connect the blog you have already, and each article you publish here is sent there too.
                </Empty>
              )}
            </Panel>
            {!full && (
              <Panel title="Connect a place" flush>
                <Rows
                  onOpen={(row) => setAdding(catalogue.find((c) => c.id === row.id))}
                  items={catalogue.map((c) => ({ id: c.id, title: c.name, sub: c.summary, icon: 'plug', right: <Icon name="plus" /> }))}
                />
              </Panel>
            )}
            {destinations.length > 0 && <Deliveries />}
          </>
        )}
      </Load>
    </div>
  );
}
