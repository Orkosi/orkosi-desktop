/**
 * _domains-connected.jsx — a domain connected to the product: how far it is, the DNS records to set, making it the
 * main address, and taking it away. And connecting one.
 *
 *   POST   /api/apps/:appId/domains                 { domain, dns_mode, env, with_dev }
 *   POST   /api/apps/:appId/domains/:id/verify      "Check again"
 *   DELETE /api/apps/:appId/domains/:id
 *   POST   /api/domains/:id/primary    PUT /api/domains/:id/redirect { enabled }
 *   and the routes of _domains-dns
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Copy, Field, Icon, Modal, Out, Table, Toggle, fmt, useAct, useConfirm } from '../../kit.jsx';
import { Btn, Note, Pick, useCanManage } from './_parts.jsx';
import { DnsRecords } from './_domains-dns.jsx';
import { certificateWords, recordState, recordsSummary, recordsToShow, stepStates } from './r2-host-domains.js';

const STATES = {
  pending_verification: ['Waiting for DNS', 'warn'],
  verifying: ['Verifying', 'info'],
  verified: ['Verified', 'info'],
  active: ['Live', 'ok'],
  removing: ['Removing', 'muted'],
  failed: ['Failed', 'bad'],
};

const STEP_ICON = { done: 'circle-check', active: 'circle-dot', failed: 'circle-alert', waiting: 'circle' };
const STEP_CLASS = { done: 'is-done', active: 'is-now', failed: 'is-failed', waiting: '' };

/**
 * The steps of connecting a domain (`[{ key, done, active }]` of the server), each named for what is being done and
 * carrying its state in words: a step that has not happened yet cannot be read as done.
 */
export const Steps = ({ steps, failed, label }) => (
  <ol className="ho-steps r2h-domain-steps" aria-label={label}>
    {stepStates(steps, failed).map((s) => (
      <li
        key={s.key}
        className={STEP_CLASS[s.state]}
        data-step={s.key}
        data-state={s.state}
        aria-current={s.state === 'active' ? 'step' : undefined}
      >
        <Icon name={STEP_ICON[s.state]} size={14} />
        <span>
          {s.label}
          <small>{s.words}</small>
        </span>
      </li>
    ))}
  </ol>
);

const RECORD_TONE = { found: 'ok', written: 'info', waiting: 'warn' };
const RecordBadge = ({ record }) => {
  const { state, words } = recordState(record);
  return (
    <Badge tone={RECORD_TONE[state]} status={state}>
      {words}
    </Badge>
  );
};

/**
 * The records to write where the domain's DNS is managed, each with its state (found, waiting, written by Orkosi)
 * and, while it is still to be created, a Copy for its name and its value.
 */
export const RecordsToSet = ({ records, mode }) => (
  <Table
    label="DNS records to set"
    rows={recordsToShow(records, mode)}
    keyOf={(r) => `${r.type}-${r.name}-${r.value}`}
    empty="No record to set right now."
    cols={[
      { key: 'type', label: 'Type', width: 70, mono: true },
      {
        key: 'name',
        label: 'Name',
        render: (r) => (
          <span className="row">
            <span className="mono ho-value">{r.name}</span>
            {r.status !== 'ok' && <Copy text={r.name} />}
          </span>
        ),
      },
      {
        key: 'value',
        label: 'Value',
        render: (r) => (
          <span className="row">
            <span className="mono ho-value">{r.value}</span>
            {r.status !== 'ok' && <Copy text={r.value} />}
          </span>
        ),
      },
      { key: 'state', label: 'State', render: (r) => <RecordBadge record={r} /> },
      { key: 'purpose', label: 'What for', render: (r) => <span className="muted">{r.note || fmt.words(r.purpose)}</span> },
    ]}
  />
);

const NameServers = ({ list }) => (
  <Table
    label="Nameservers to set"
    rows={list.map((name) => ({ id: name, name }))}
    cols={[
      { key: 'name', label: 'Set these nameservers at your registrar', mono: true },
      { key: 'copy', label: '', align: 'right', render: (r) => <Copy text={r.name} /> },
    ]}
  />
);

/** What is left to do for a domain that is not live yet. */
function ToDo({ domain: d }) {
  const ours = d.dns_mode === 'route53';
  if (d.status === 'active' || d.status === 'removing') return null;
  return (
    <>
      {ours && d.ownership_verified_at && d.name_servers?.length > 0 ? (
        <NameServers list={d.name_servers} />
      ) : (
        d.dns_records?.length > 0 && (
          <>
            <p className="ho-sentence">
              {d.ownership_verified_at ? 'Records to create at your DNS provider' : 'Record to create at your current DNS provider'}
              {recordsSummary(d.dns_records) && <span className="muted"> · {recordsSummary(d.dns_records)}</span>}
            </p>
            <RecordsToSet records={d.dns_records} mode={d.dns_mode} />
          </>
        )
      )}
    </>
  );
}

export function ConnectedDomain({ app, domain: d, redirect, onChange }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [dns, setDns] = useState(false);
  const [word, tone] = STATES[d.status] || [fmt.words(d.status), 'muted'];
  const live = d.status === 'active';
  const after = async (send, done) => {
    if (await run(send, done)) onChange();
  };
  const check = async () => {
    const out = await run(() => api.post(`${app.own}/domains/${d.id}/verify`));
    if (out) onChange(itemOf(out));
  };
  const primary = async () => {
    if (
      await confirm({
        title: `Make ${d.domain} the main address?`,
        body: 'Your product calls this its own address from now on and restarts to use it. Your other addresses keep answering.',
        yes: 'Make it the main one',
      })
    )
      after(() => api.post(`/domains/${d.id}/primary`), `${d.domain} is now the main address.`);
  };
  const send = async (on) => {
    if (
      await confirm({
        title: on ? `Send visitors to ${d.domain}?` : 'Stop sending visitors there?',
        body: on ? `Somebody who opens another address of this product is sent to ${d.domain}.` : 'Each address answers on its own again.',
        yes: on ? 'Send them there' : 'Stop',
      })
    )
      after(() => api.put(`/domains/${d.id}/redirect`, { enabled: on }), 'Saved.');
  };
  const remove = async () => {
    if (
      await confirm({
        title: `Remove ${d.domain}?`,
        body: `${d.domain} stops opening your product at once. Its certificate and the DNS records Orkosi created are deleted. Your product keeps its Orkosi address.`,
        yes: 'Remove the domain',
        danger: true,
      })
    )
      after(() => api.del(`${app.own}/domains/${d.id}`), `${d.domain} is being removed.`);
  };
  return (
    <section className="ho-box" aria-label={d.domain}>
      {asking}
      <div className="ho-bar">
        <strong>{live ? <Out href={d.public_url || `https://${d.domain}`}>{d.domain}</Out> : d.domain}</strong>
        <Badge tone={tone}>{word}</Badge>
        {d.is_primary && live && <Badge tone="info">Main address</Badge>}
        <Badge>{d.dns_mode === 'route53' ? 'Orkosi DNS' : 'Your DNS'}</Badge>
        <span className="ho-push" />
        {can && (
          <>
            {live && !d.is_primary && (
              <Btn busy={busy} onClick={primary}>
                Make it the main one
              </Btn>
            )}
            <Btn icon="rotate-cw" busy={busy || d.status === 'removing'} onClick={check}>
              Check again
            </Btn>
            <Btn
              icon="trash-2"
              kind="btn-ghost"
              busy={busy || d.status === 'removing'}
              aria-label={`Remove ${d.domain}`}
              onClick={remove}
            />
          </>
        )}
      </div>
      {!live && <Steps steps={d.steps} failed={d.status === 'failed'} label={`Steps to connect ${d.domain}`} />}
      {!live && certificateWords(d.ssl_status) && <p className="ho-sentence muted">{certificateWords(d.ssl_status)}.</p>}
      {d.last_error && !live && <Note tone="bad">{d.last_error}</Note>}
      {d.next_step && <p className="ho-sentence">{d.next_step}</p>}
      <ToDo domain={d} />
      {live && d.is_primary && redirect !== null && redirect !== undefined && (
        <Toggle label="Send visitors of the other addresses here" checked={redirect} disabled={!can || busy} onChange={send} />
      )}
      {d.dns_mode === 'route53' && d.route53_zone_id && (
        <div>
          <Btn icon="list" onClick={() => setDns(!dns)}>
            {dns ? 'Hide the DNS records' : 'DNS records'}
          </Btn>
        </div>
      )}
      {dns && <DnsRecords at={`${app.own}/domains/${d.id}/dns`} domain={d.hosted_zone_name || d.domain} live={live} />}
      <small>
        {[
          d.created_at && `Added ${fmt.time(d.created_at)}`,
          d.last_checked_at && `checked ${fmt.ago(d.last_checked_at)}`,
          live && d.activated_at && `live since ${fmt.date(d.activated_at)}`,
        ]
          .filter(Boolean)
          .join(', ')}
      </small>
    </section>
  );
}

export function Connect({ app, meta, onClose, onDone }) {
  const [form, setForm] = useState({ domain: '', dns_mode: 'external', with_dev: true });
  const [made, setMade] = useState(null);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const name = form.domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  const fee = Number(meta?.setup_fee_cents) || 0;
  const has = meta?.entitlement?.domains?.[0];
  const send = async () => {
    const sure = await confirm({
      title: `Connect ${name}?`,
      body: `${fee ? `The setup costs ${fmt.money(fee)}, once, from your credits. ` : ''}Nothing changes for the visitors of ${name} until you set the DNS as you will be shown. Then ${name} opens your live site.`,
      yes: 'Connect it',
    });
    if (!sure) return;
    const out = await run(() =>
      api.post(`${app.own}/domains`, { domain: name, dns_mode: form.dns_mode, env: 'prod', with_dev: form.with_dev }),
    );
    if (out) {
      setMade({ row: itemOf(out), meta: out.meta || {} });
      onDone();
    }
  };
  if (asking) return asking;
  if (made)
    return (
      <Modal title={`${made.row.domain} is added`} onClose={onClose} wide>
        <p>{made.row.next_step}</p>
        {made.meta.dev_row && <p className="muted">{made.meta.dev_row.domain} was added for the test copy and follows the same steps.</p>}
        {made.meta.dev_error && <Note tone="warn">The address for the test copy was not added: {made.meta.dev_error}</Note>}
        <ToDo domain={made.row} />
      </Modal>
    );
  return (
    <Modal
      title="Connect a domain"
      hint="Point a domain you own at this product. HTTPS is set up by itself."
      onClose={onClose}
      onSubmit={send}
      yes="Continue"
      busy={busy}
      disabled={!/^[^\s.]+(\.[^\s.]+)+$/.test(name)}
    >
      <Field label="Domain name" hint="A part of it (app.yourbrand.com) or the whole (yourbrand.com, which also answers on www).">
        <input
          className="input"
          autoFocus
          autoComplete="off"
          value={form.domain}
          placeholder="app.yourbrand.com"
          onChange={(e) => setForm({ ...form, domain: e.target.value })}
        />
      </Field>
      {has && (
        <Note>
          This product has {has}. You can add addresses under it, such as www.{has}. To use a different domain, remove {has} first.
        </Note>
      )}
      <Field
        label="Who manages the DNS?"
        hint={
          form.dns_mode === 'external'
            ? 'You add the records we show you where your DNS is managed today.'
            : 'You set four nameservers once at your registrar, and Orkosi manages every record.'
        }
      >
        <Pick
          value={form.dns_mode}
          onChange={(dns_mode) => setForm({ ...form, dns_mode })}
          items={[
            ['external', 'Keep my DNS provider'],
            ['route53', 'Use the Orkosi nameservers'],
          ]}
        />
      </Field>
      {form.dns_mode === 'route53' && (
        <Note tone="warn">
          <p>Your e-mail and website records move with the domain. We copy the ones we can find before we show you the nameservers.</p>
          <p>
            Records on other subdomains are not copied. Check the list under DNS records before you switch, or e-mail and sites on those
            names stop working.
          </p>
        </Note>
      )}
      <Toggle
        label="Also connect the test copy"
        hint={`dev.${name || 'yourdomain.com'} shows the Development version. It does not use another custom domain.`}
        checked={form.with_dev}
        onChange={(with_dev) => setForm({ ...form, with_dev })}
      />
    </Modal>
  );
}
