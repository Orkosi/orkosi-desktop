/**
 * customer-infra.jsx — the machines and databases the workspace rents by the day: renting one, stopping, resizing
 * and deleting it, and putting a product on a machine.
 *
 *   GET  /api/customer-infra/catalog        the sizes and their prices
 *   GET  /api/customer-infra/resources      what is rented
 *   GET  /api/customer-infra/environments   the products that can be put on a machine
 *   and the routes of _infra-rent and _infra-resource
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Columns, Empty, Failed, Load, Page, Panel, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, useAgain } from './_parts.jsx';
import { Rent } from './_infra-rent.jsx';
import { Resource, STATES } from './_infra-resource.jsx';

const KINDS = [
  { kind: 'machine', title: 'Machine', icon: 'server', words: 'A Linux machine with Docker, SSH and a terminal in the app.' },
  { kind: 'database', title: 'Database', icon: 'database', words: 'A managed Postgres with backups and a SQL console in the app.' },
];
const MOVING = ['pending', 'provisioning', 'stopping', 'resizing', 'deleting'];

export default function CustomerInfraScreen() {
  const [renting, setRenting] = useState(null); // 'machine' | 'database'
  const [open, setOpen] = useState(null);
  const rented = useLoad(async () => listOf(await api.get('/customer-infra/resources')), []);
  const off = rented.error?.code === 'FEATURE_OFF';
  const catalog = useLoad(async () => itemOf(await api.get('/customer-infra/catalog')), []);
  const places = useLoad(async () => listOf(await api.get('/customer-infra/environments')), []);
  const rows = rented.data || [];
  useAgain(
    rented.reload,
    10_000,
    rows.some((r) => MOVING.includes(r.status)),
  );
  const again = () => rented.reload(true);

  if (off)
    return (
      <Page>
        <Empty icon="server" title="Machines and databases are paused for maintenance">
          Renting a machine or a database is open to every plan. The shop is paused for a short while; check back soon.
        </Empty>
      </Page>
    );
  const one = open && rows.find((r) => r.id === open);
  const plans = catalog.data?.plans || [];
  if (one)
    return (
      <Page title={one.name} hint={one.plan_label} back={{ label: 'Machines & databases', onClick: () => setOpen(null) }}>
        <Resource r={one} plans={plans} places={places.data || []} onChange={again} />
      </Page>
    );
  return (
    <Page hint="A Linux machine or a managed Postgres on any plan, rented per day from your credits.">
      {renting && (
        <Rent
          kind={KINDS.find((k) => k.kind === renting)}
          plans={plans.filter((p) => p.kind === renting)}
          onClose={() => setRenting(null)}
          onDone={again}
        />
      )}
      {catalog.error ? (
        <Failed error={catalog.error} onRetry={catalog.reload} />
      ) : (
        <Columns>
          {KINDS.map((k) => {
            const sizes = plans.filter((p) => p.kind === k.kind);
            const from = Math.min(...sizes.map((p) => p.price_cents_per_month));
            return (
              <Panel
                key={k.kind}
                title={k.title}
                hint={k.words}
                actions={
                  <Btn icon={k.icon} kind="btn-primary" disabled={!sizes.length} onClick={() => setRenting(k.kind)}>
                    Rent a {k.title.toLowerCase()}
                  </Btn>
                }
              >
                <p className="ho-sentence muted">
                  {sizes.length
                    ? `From ${fmt.money(from)} a month, ${sizes.length} ${sizes.length === 1 ? 'size' : 'sizes'}. Charged per day, until you delete it.`
                    : 'Reading the sizes.'}
                  {catalog.data?.simulated ? ' On this stage renting is only simulated.' : ''}
                </p>
              </Panel>
            );
          })}
        </Columns>
      )}
      <Panel title="Your machines and databases" flush>
        <Load
          state={rented}
          isEmpty={(l) => !l.length}
          empty={
            <Empty icon="hard-drive" title="Nothing rented yet">
              Rent a machine or a database above; it appears here with its state and how to connect to it.
            </Empty>
          }
        >
          {() => (
            <Table
              label="Your machines and databases"
              rows={rows}
              onRow={(r) => setOpen(r.id)}
              cols={[
                {
                  key: 'name',
                  label: 'Name',
                  render: (r) => {
                    const on = (places.data || []).find((e) => String(e.id) === String(r.hosts_environment_id));
                    return (
                      <span className="ho-cell">
                        <span>{r.name}</span>
                        <span className="muted">
                          {r.plan_label}
                          {on ? `, runs ${on.app_name}` : ''}
                        </span>
                      </span>
                    );
                  },
                },
                {
                  key: 'status',
                  label: 'State',
                  render: (r) => <Badge tone={STATES[r.status]?.[1]}>{STATES[r.status]?.[0] || fmt.words(r.status)}</Badge>,
                },
                { key: 'region', label: 'Where', render: (r) => r.region || '' },
                { key: 'made', label: 'Since', render: (r) => fmt.date(r.created_at) },
                { key: 'price', label: 'Rent per day', align: 'right', render: (r) => fmt.money(r.price_cents_per_day ?? 0) },
              ]}
            />
          )}
        </Load>
      </Panel>
    </Page>
  );
}
