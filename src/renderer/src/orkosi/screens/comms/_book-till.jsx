/**
 * _book-till.jsx: charging: what was sold (services and products), a discount, and how it was paid. The total is the
 * server's own sum; the one shown here is the same sum before it is sent.
 * Routes (`/customer-apps/:app/bookings`): GET /services, /products, /staff, /appointments/:id/sale, POST /sales.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Facts, Load, Modal, Panel, fmt, useLoad } from '../../kit.jsx';
import { Bin, FormModal, Pick } from './_parts.jsx';
import { METHODS, choices } from './_book-lib.js';
import { Who } from './_book-who.jsx';

const euros = (cents) => (Number(cents || 0) / 100).toFixed(2);
const cents = (text) => Math.round(Number(text || 0) * 100);

export function Till({ base, currency, appointment, onClose, onDone }) {
  const services = useLoad(() => api.get(`${base}/services`), [base]);
  const products = useLoad(() => api.get(`${base}/products`), [base]);
  const staff = useLoad(() => api.get(`${base}/staff`), [base]);
  const known = useLoad(() => api.get(`${base}/appointments/${appointment?.id}/sale`), [base, appointment?.id], { skip: !appointment });
  const [lines, setLines] = useState(null);
  const [who, setWho] = useState({ mode: 'walk' });
  const waiting = [services, products, staff, ...(appointment ? [known] : [])].find((s) => s.data === undefined);
  if (waiting)
    return (
      <Modal title="Charge" onClose={onClose}>
        <Load state={waiting}>{() => null}</Load>
      </Modal>
    );
  const sale = itemOf(known.data)?.sale;
  if (sale)
    return (
      <Modal title="Already charged" hint="It is in the sales, where you can add a payment or undo it." onClose={onClose}>
        <Facts
          items={[
            ['Total', fmt.money(sale.total_cents, currency)],
            ['Paid', fmt.money(sale.paid_cents, currency)],
            ['Owed', sale.owed_cents ? fmt.money(sale.owed_cents, currency) : null],
          ]}
        />
      </Modal>
    );
  const start = (itemOf(known.data)?.draft?.items || []).map((i) => ({
    kind: i.kind,
    id: i.service_id || i.product_id,
    name: i.name,
    staff_id: i.staff_id || '',
    quantity: i.quantity || 1,
    unit: euros(i.unit_cents),
  }));
  const rows = lines || start;
  const change = (n, more) => setLines(rows.map((r, i) => (i === n ? { ...r, ...more } : r)));
  const add = (key) => {
    const [kind, id] = key.split(':');
    const found = listOf((kind === 'service' ? services : products).data).find((x) => x.id === id);
    if (found) setLines([...rows, { kind, id, name: found.name, staff_id: '', quantity: 1, unit: euros(found.price_cents) }]);
  };
  const sum = rows.reduce((n, r) => n + Number(r.quantity || 0) * cents(r.unit), 0);
  const totalOf = (v) => Math.max(0, sum - cents(v.discount));
  const things = [
    { id: '', label: 'Add something' },
    ...listOf(services.data).map((s) => ({ id: `service:${s.id}`, label: s.name, active: s.active })),
    ...listOf(products.data).map((p) => ({ id: `product:${p.id}`, label: `${p.name} (product)`, active: p.active })),
  ].filter((t) => t.active !== false);
  return (
    <FormModal
      title="Charge"
      yes="Save the sale"
      wide
      start={{ method: 'cash', paid: '' }}
      fields={(v) => [
        { key: 'discount', label: 'Discount', type: 'number', min: 0, step: '0.01' },
        { key: 'method', label: 'Paid with', type: 'select', options: [...METHODS, { id: 'later', label: 'Pays later' }] },
        v.method !== 'later' && {
          key: 'paid',
          label: 'Paid now',
          type: 'number',
          min: 0,
          step: '0.01',
          hint: `Left empty: all of it, ${fmt.money(totalOf(v), currency)}.`,
        },
        { key: 'note', label: 'Note', max: 1000 },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        if (!rows.length) throw new Error('Add what was sold.');
        const paid = v.method === 'later' ? 0 : v.paid === null ? totalOf(v) : cents(v.paid);
        const client = appointment ? appointment.client?.id : who.client?.id;
        await api.post(`${base}/sales`, {
          ...(client ? { client_id: client } : {}),
          ...(appointment ? { appointment_id: appointment.id } : {}),
          items: rows.map((r) => ({
            kind: r.kind,
            [r.kind === 'service' ? 'service_id' : 'product_id']: r.id,
            ...(r.staff_id ? { staff_id: r.staff_id } : {}),
            quantity: Number(r.quantity) || 1,
            unit_cents: cents(r.unit),
          })),
          discount_cents: cents(v.discount),
          payments: paid ? [{ amount_cents: paid, method: v.method }] : [],
          note: v.note,
        });
        onDone();
      }}
    >
      {(v) => (
        <Panel title="What was sold">
          <div className="ok-stack">
            {rows.map((r, n) => (
              <div key={`${r.id}${n}`} className="cm-line">
                <strong>{r.name}</strong>
                <input
                  className="input"
                  type="number"
                  min="1"
                  aria-label={`How many of ${r.name}`}
                  value={r.quantity}
                  onChange={(e) => change(n, { quantity: e.target.value })}
                />
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  aria-label={`Price of ${r.name}`}
                  value={r.unit}
                  onChange={(e) => change(n, { unit: e.target.value })}
                />
                <Pick
                  label={`Who did ${r.name}`}
                  value={r.staff_id}
                  onChange={(staff_id) => change(n, { staff_id })}
                  options={choices(listOf(staff.data), 'Nobody')}
                />
                <Bin label={`Remove ${r.name}`} onClick={() => setLines(rows.filter((_r, i) => i !== n))} />
              </div>
            ))}
            <Pick label="Add something" value="" onChange={add} options={things} />
            {!appointment && <Who base={base} value={who} onChange={setWho} />}
            <strong>Total {fmt.money(totalOf(v), currency)}</strong>
          </div>
        </Panel>
      )}
    </FormModal>
  );
}
