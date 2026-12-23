/**
 * _domains-own.jsx — the domains the workspace bought or moved here: using one for this product, renewing it,
 * its DNS, and the code to take it to another registrar.
 *
 *   GET   /api/domain-purchases
 *   POST  /api/domain-purchases/:id/connect         { app_id }
 *   PATCH /api/domain-purchases/:id                 { auto_renew }
 *   POST  /api/domain-purchases/:id/transfer-code   the code, shown once
 *   and the DNS routes of _domains-dns
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Copy, Load, Modal, Panel, Table, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, useAgain, useCanManage } from './_parts.jsx';
import { DnsRecords } from './_domains-dns.jsx';

const STATES = {
  registered: ['Yours', 'ok'],
  registering: ['Being registered', 'info'],
  failed: ['Not registered', 'bad'],
  expired: ['Expired', 'bad'],
};

export function OwnDomains({ app, onChange }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(null);
  const [code, setCode] = useState(null);
  const state = useLoad(() => api.get('/domain-purchases'), []);
  const rows = listOf(state.data);
  useAgain(
    state.reload,
    20_000,
    rows.some((d) => d.status === 'registering'),
  );
  const here = (d) => String(d.app_id).toLowerCase() === app.id.toLowerCase();
  const after = async (send, done) => {
    if (!(await run(send, done))) return;
    state.reload(true);
    onChange();
  };
  const use = async (d) => {
    const sure = await confirm(
      d.app_id
        ? {
            title: `Move ${d.domain} to this product?`,
            body: `It stops opening ${d.app_name || 'the other product'} and opens this one. The certificate and the DNS records are set up by themselves.`,
            yes: 'Move the domain',
            danger: true,
          }
        : {
            title: `Use ${d.domain} for this product?`,
            body: `${d.domain} opens your live site once its certificate and DNS records are ready, usually in a few minutes. They are set up by themselves.`,
            yes: 'Use it',
          },
    );
    if (sure) after(() => api.post(`/domain-purchases/${d.id}/connect`, { app_id: app.id }), `${d.domain} is being connected.`);
  };
  const leave = async (d) => {
    if (
      !(await confirm({
        title: `Move ${d.domain} to another registrar?`,
        body: 'The domain is unlocked and you get the code the other registrar asks for. It keeps working here until the move is done.',
        yes: 'Get the code',
      }))
    )
      return;
    const out = await run(() => api.post(`/domain-purchases/${d.id}/transfer-code`));
    if (out) setCode({ domain: d.domain, ...itemOf(out) });
  };
  const one = open && rows.find((d) => d.id === open);
  return (
    <Panel
      title="Domains you own here"
      hint="Bought or moved here by your workspace. Pick one and it is connected to this product by itself."
      flush
    >
      {asking}
      {code && (
        <Modal
          title={`The code to move ${code.domain}`}
          hint="Give it to the other registrar. Keep it like a password: who has it can take the domain."
          onClose={() => setCode(null)}
        >
          <div className="row">
            <code className="mono ho-value">{code.auth_code || code.code}</code>
            <Copy text={code.auth_code || code.code} />
          </div>
        </Modal>
      )}
      {one && (
        <Modal title={one.domain} onClose={() => setOpen(null)} wide>
          <Toggle
            label="Renew it by itself"
            hint={`From your credits, before it ends${one.expires_at ? ` on ${fmt.date(one.expires_at)}` : ''}.`}
            checked={Boolean(one.auto_renew)}
            disabled={!can || busy}
            onChange={(auto_renew) =>
              after(
                () => api.patch(`/domain-purchases/${one.id}`, { auto_renew }),
                auto_renew ? 'It renews by itself.' : 'It ends on its date unless you renew it.',
              )
            }
          />
          {one.dns_ready && <DnsRecords at={`/domain-purchases/${one.id}/dns`} domain={one.domain} />}
        </Modal>
      )}
      <Load state={state}>
        {() => (
          <Table
            label="Domains you own here"
            rows={rows}
            empty="Your workspace has no domain of its own yet. Get one below, or move one here under Transfer a domain."
            cols={[
              {
                key: 'domain',
                label: 'Domain',
                render: (d) => (
                  <span className="ho-cell">
                    <span>{d.domain}</span>
                    <span className="muted">
                      {here(d) ? 'Opens this product' : d.app_id ? `Opens ${d.app_name || 'another product'}` : 'Not connected'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'status',
                label: 'State',
                render: (d) => (
                  <span className="ho-cell">
                    <span>
                      <Badge tone={STATES[d.status]?.[1]}>{STATES[d.status]?.[0] || fmt.words(d.status)}</Badge>
                    </span>
                    {d.error && <span className="muted">{d.error}</span>}
                    {d.contact_verification && (
                      <span className="muted">
                        Confirm the e-mail the registry sent
                        {d.contact_verification.deadline ? ` by ${fmt.date(d.contact_verification.deadline)}` : ''}
                      </span>
                    )}
                  </span>
                ),
              },
              {
                key: 'ends',
                label: 'Until',
                render: (d) => (d.expires_at ? `${fmt.date(d.expires_at)}${d.auto_renew ? ', renews' : ''}` : ''),
              },
              {
                key: 'acts',
                label: '',
                align: 'right',
                render: (d) =>
                  d.status === 'registered' && (
                    <span className="ho-acts">
                      {can && !here(d) && (
                        <Btn busy={busy} onClick={() => use(d)}>
                          Use for this product
                        </Btn>
                      )}
                      <Btn onClick={() => setOpen(d.id)}>Settings</Btn>
                      {can && (
                        <Btn kind="btn-ghost" busy={busy} onClick={() => leave(d)}>
                          Move away
                        </Btn>
                      )}
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}
