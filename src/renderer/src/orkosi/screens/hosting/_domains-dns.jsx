/**
 * _domains-dns.jsx — the DNS records of a domain Orkosi keeps the DNS of: a connected one, or one bought here.
 * `at` is where they are: `/apps/:appId/domains/:id/dns` or `/domain-purchases/:id/dns`.
 *
 *   GET · PUT { name, type, ttl, values } · DELETE { name, type }
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Badge, Field, Load, Modal, Table, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, Pick, useCanManage } from './_parts.jsx';

const TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'CAA', 'SRV'];
const BLANK = { name: '', type: 'TXT', ttl: 300, value: '' };

export function DnsRecords({ at, domain, live = true }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [form, setForm] = useState(null);
  const state = useLoad(() => api.get(at), [at]);
  const save = async () => {
    const values = form.value
      .split('\n')
      .map((v) => v.trim())
      .filter(Boolean);
    if (
      await run(
        () => api.put(at, { name: form.name.trim() || '@', type: form.type, ttl: Number(form.ttl), values }),
        'The record is saved.',
      )
    ) {
      setForm(null);
      state.reload(true);
    }
  };
  const remove = async (r) => {
    if (
      !(await confirm({
        title: `Delete the ${r.type} record of ${r.name}?`,
        body: 'What depends on it, an e-mail address or another site, can stop working.',
        yes: 'Delete',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(at, undefined, { name: r.name, type: r.type }), 'The record is deleted.')) state.reload(true);
  };
  return (
    <>
      {asking}
      <div className="ho-bar">
        <span className="muted">
          {live
            ? `Every record of ${domain} lives here.`
            : `What ${domain} will answer once you switch the nameservers. Add anything missing, such as your e-mail, before you switch.`}
        </span>
        <span className="ho-push" />
        {can && (
          <Btn icon="plus" onClick={() => setForm(BLANK)}>
            Add a record
          </Btn>
        )}
      </div>
      <Load state={state}>
        {(body) => (
          <Table
            label={`DNS records of ${domain}`}
            rows={listOf(body)}
            keyOf={(r) => `${r.type}-${r.name}`}
            empty="No record yet."
            cols={[
              { key: 'name', label: 'Name', mono: true },
              { key: 'type', label: 'Type', mono: true },
              {
                key: 'values',
                label: 'Value',
                render: (r) => (
                  <span className="ho-cell">
                    <span className="mono ho-value">{(r.values || []).join('\n')}</span>
                    {r.managed_note && <span className="muted">{r.managed_note}</span>}
                  </span>
                ),
              },
              {
                key: 'acts',
                label: '',
                align: 'right',
                render: (r) =>
                  !r.editable ? (
                    <Badge>Managed for you</Badge>
                  ) : can ? (
                    <span className="ho-acts">
                      <Btn
                        icon="pencil"
                        aria-label={`Change ${r.type} ${r.name}`}
                        onClick={() =>
                          setForm({ name: r.name, type: r.type, ttl: r.ttl || 300, value: (r.values || []).join('\n'), old: true })
                        }
                      />
                      <Btn
                        icon="trash-2"
                        kind="btn-ghost"
                        busy={busy}
                        aria-label={`Delete ${r.type} ${r.name}`}
                        onClick={() => remove(r)}
                      />
                    </span>
                  ) : null,
              },
            ]}
          />
        )}
      </Load>
      {form && (
        <Modal
          title={form.old ? 'Change a DNS record' : 'Add a DNS record'}
          hint={form.old ? '' : 'A record with the same name and type is replaced.'}
          onClose={() => setForm(null)}
          onSubmit={save}
          busy={busy}
          disabled={!form.value.trim()}
        >
          <div className="ok-form-row">
            <Field label="Name" hint="@ is the domain itself">
              <input
                className="input mono"
                value={form.name}
                disabled={form.old}
                placeholder="@"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Type">
              <Pick
                value={form.type}
                disabled={form.old}
                onChange={(type) => setForm({ ...form, type })}
                items={TYPES.map((t) => [t, t])}
              />
            </Field>
          </div>
          <Field label="Value" hint="One on each line.">
            <textarea className="input mono" rows={3} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          </Field>
        </Modal>
      )}
    </>
  );
}
