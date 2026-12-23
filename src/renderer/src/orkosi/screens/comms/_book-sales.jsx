/**
 * _book-sales.jsx: the money: what was sold, who still owes, the products on the shelf, what the team earns.
 * Routes (`/customer-apps/:app/bookings`): GET /sales, POST /sales/:id/payments, DELETE /sales/:id, GET /sales/debts,
 * /sales/commissions, GET/PUT /sales/commission-rates, GET/POST/PATCH/DELETE /products. Charging is `_book-till.jsx`.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Facts, Load, Modal, Panel, Rows, Stats, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Bin, Btn, FormModal, More, Pick, Two, addDays, useDo, usePages } from './_parts.jsx';
import { METHODS, clockDay, momentOf, priceWords } from './_book-lib.js';
import { Till } from './_book-till.jsx';

const method = (id) => METHODS.find((m) => m.id === id)?.label || fmt.words(id);
export const PERIODS = [
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
  { id: '90', label: 'Last 90 days' },
  { id: '365', label: 'Last year' },
];
export function periodOf(days, zone) {
  const today = clockDay(new Date(), zone);
  return { from: momentOf(addDays(today, 1 - Number(days)), '00:00', zone), to: momentOf(addDays(today, 1), '00:00', zone) };
}

function Sale({ base, s, currency, onClose, onDone }) {
  const [pay, setPay] = useState(false);
  const { act, asking, busy } = useDo(() => {
    onDone();
    onClose();
  });
  const money = (c) => fmt.money(c || 0, currency);
  return (
    <Modal title={s.client_name || 'Sale'} hint={fmt.time(s.sold_at)} wide onClose={onClose}>
      {asking}
      <div className="ok-stack">
        <Table
          label="What was sold"
          rows={s.items || []}
          cols={[
            { key: 'name', label: 'What', render: (i) => <Two title={i.name} sub={i.staff_name} /> },
            { key: 'quantity', label: 'How many', align: 'right' },
            { key: 'line_cents', label: 'Amount', align: 'right', render: (i) => money(i.line_cents) },
          ]}
        />
        <Facts
          items={[
            ['Discount', s.discount_cents ? money(s.discount_cents) : null],
            ['Total', money(s.total_cents)],
            ['Paid', (s.payments || []).map((p) => `${money(p.amount_cents)}, ${method(p.method)}`).join('; ') || 'Nothing yet'],
            ['Owed', s.owed_cents ? money(s.owed_cents) : null],
            ['Note', s.note],
          ]}
        />
        <div className="cm-actions">
          {s.owed_cents > 0 && (
            <Btn primary onClick={() => setPay(true)}>
              Add a payment
            </Btn>
          )}
          <Btn
            danger
            disabled={busy}
            onClick={() =>
              act(() => api.del(`${base}/sales/${s.id}`), 'The sale was undone.', {
                title: 'Undo this sale?',
                body: 'It leaves the totals, and its products go back to the shelf.',
                yes: 'Undo it',
                danger: true,
              })
            }
          >
            Undo the sale
          </Btn>
        </div>
      </div>
      {pay && (
        <FormModal
          title="Add a payment"
          yes="Add it"
          start={{ amount_cents: s.owed_cents }}
          fields={[
            { key: 'amount_cents', label: `Amount (${currency})`, type: 'money', min: 0, required: true },
            { key: 'method', label: 'Paid with', type: 'select', options: METHODS },
          ]}
          onClose={() => setPay(false)}
          onSave={async (v) => {
            await api.post(`${base}/sales/${s.id}/payments`, v);
            onDone();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

function SalesList({ base, zone, currency }) {
  const [days, setDays] = useState('30');
  const [unpaid, setUnpaid] = useState('');
  const [open, setOpen] = useState(null);
  const [till, setTill] = useState(false);
  const period = periodOf(days, zone);
  const list = usePages((page) => api.get(`${base}/sales`, { ...page, ...period, unpaid: unpaid || undefined }), [base, days, unpaid]);
  const t = list.meta.totals || {};
  const reload = () => list.reload(true);
  return (
    <>
      <Stats
        items={[
          { label: 'Sold', value: fmt.money(t.sold_cents || 0, currency) },
          { label: 'Paid', value: fmt.money(t.paid_cents || 0, currency) },
          { label: 'Owed', value: fmt.money(t.owed_cents || 0, currency), tone: t.owed_cents ? 'warn' : undefined },
        ]}
      />
      <Panel
        flush
        title="Sales"
        actions={
          <Btn primary icon="plus" onClick={() => setTill(true)}>
            New sale
          </Btn>
        }
      >
        <div className="cm-filters">
          <Pick label="Period" value={days} onChange={setDays} options={PERIODS} />
          <Pick
            label="Payment"
            value={unpaid}
            onChange={setUnpaid}
            options={[
              { id: '', label: 'Paid or not' },
              { id: 'true', label: 'Still owed' },
            ]}
          />
        </div>
        <Load
          state={list}
          isEmpty={() => !list.rows.length}
          empty={
            <Empty icon="receipt" title="No sale in this time">
              Charge an appointment from the agenda, or sell something here.
            </Empty>
          }
        >
          {() => (
            <>
              <Table
                label="Sales"
                rows={list.rows}
                onRow={setOpen}
                cols={[
                  {
                    key: 'what',
                    label: 'Sale',
                    render: (s) => (
                      <Two title={(s.items || []).map((i) => i.name).join(', ')} sub={s.client_name || 'Nobody in particular'} />
                    ),
                  },
                  { key: 'total', label: 'Total', align: 'right', render: (s) => fmt.money(s.total_cents, currency) },
                  {
                    key: 'state',
                    label: 'State',
                    render: (s) =>
                      s.owed_cents > 0 ? (
                        <Badge tone="warn">{`${fmt.money(s.owed_cents, currency)} owed`}</Badge>
                      ) : (
                        <Badge tone="ok">Paid</Badge>
                      ),
                  },
                  { key: 'at', label: 'When', align: 'right', render: (s) => fmt.ago(s.sold_at) },
                ]}
              />
              <More list={list} />
            </>
          )}
        </Load>
      </Panel>
      {open && <Sale base={base} s={open} currency={currency} onClose={() => setOpen(null)} onDone={reload} />}
      {till && <Till base={base} currency={currency} onClose={() => setTill(false)} onDone={reload} />}
    </>
  );
}

function Products({ base, currency }) {
  const list = useLoad(() => api.get(`${base}/products`), [base]);
  const [form, setForm] = useState(null);
  const { act, asking, busy } = useDo(() => list.reload(true));
  return (
    <Panel
      flush
      title="Products"
      actions={
        <Btn primary icon="plus" onClick={() => setForm({})}>
          New product
        </Btn>
      }
    >
      {asking}
      <Load
        state={list}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="package" title="No product yet">
            Add what you sell over the counter.
          </Empty>
        }
      >
        {(body) => (
          <Table
            label="Products"
            rows={listOf(body)}
            cols={[
              { key: 'name', label: 'Product' },
              { key: 'price', label: 'Price', align: 'right', render: (p) => priceWords(p.price_cents, currency) },
              {
                key: 'stock',
                label: 'On the shelf',
                align: 'right',
                render: (p) => (p.stock === null || p.stock === undefined ? 'Not counted' : fmt.num(p.stock)),
              },
              {
                key: 'state',
                label: 'State',
                render: (p) => (p.active === false ? <Badge>Not sold</Badge> : <Badge tone="ok">Sold</Badge>),
              },
              {
                key: 'do',
                label: '',
                align: 'right',
                render: (p) => (
                  <span className="cm-actions">
                    <Btn onClick={() => setForm(p)}>Edit</Btn>
                    <Bin
                      label={`Delete ${p.name}`}
                      disabled={busy}
                      onClick={() =>
                        act(() => api.del(`${base}/products/${p.id}`), 'Deleted.', {
                          title: `Delete ${p.name}?`,
                          body: 'A product that was sold once can only be marked as not sold.',
                          yes: 'Delete',
                          danger: true,
                        })
                      }
                    />
                  </span>
                ),
              },
            ]}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title={form.id ? 'Change the product' : 'New product'}
          start={{ active: true, ...form }}
          fields={[
            { key: 'name', label: 'Name', required: true, max: 120 },
            { key: 'price_cents', label: `Price (${currency})`, type: 'money', min: 0, empty: 0 },
            { key: 'stock', label: 'On the shelf', type: 'number', hint: 'Empty: not counted.' },
            form.id && { key: 'active', label: 'Sold', type: 'toggle' },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id ? api.patch(`${base}/products/${form.id}`, v) : api.post(`${base}/products`, v));
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

function Owed({ base, currency }) {
  const debts = useLoad(() => api.get(`${base}/sales/debts`), [base]);
  return (
    <Panel flush title="Who owes">
      <Load state={debts}>
        {(body) => {
          const d = itemOf(body);
          return (
            <Rows
              empty="Nobody owes anything."
              items={(d.clients || []).map((c, n) => ({
                id: c.client?.id || n,
                title: c.name || 'Nobody in particular',
                sub: [c.client?.phone, c.since && `since ${fmt.date(c.since)}`].filter(Boolean).join(', '),
                right: <strong>{fmt.money(c.owed_cents, currency)}</strong>,
              }))}
            />
          );
        }}
      </Load>
    </Panel>
  );
}

function Commissions({ base, zone, currency }) {
  const [days, setDays] = useState('30');
  const list = useLoad(() => api.get(`${base}/sales/commissions`, periodOf(days, zone)), [base, days]);
  const rates = useLoad(() => api.get(`${base}/sales/commission-rates`), [base]);
  const [form, setForm] = useState(false);
  const people = listOf(rates.data);
  return (
    <Panel
      flush
      title="Commissions"
      hint="What each person earns on what they sold."
      actions={
        <>
          <Pick label="Period" value={days} onChange={setDays} options={PERIODS} />
          <Btn disabled={!people.length} onClick={() => setForm(true)}>
            Set the percentages
          </Btn>
        </>
      }
    >
      <Load state={list}>
        {(body) => (
          <Table
            label="Commissions"
            keyOf={(r) => r.staff_id}
            empty="Nobody sold anything in this time."
            rows={itemOf(body).staff || []}
            cols={[
              { key: 'name', label: 'Person' },
              {
                key: 's',
                label: 'Services',
                align: 'right',
                render: (r) => `${fmt.money(r.services_cents, currency)} at ${r.commission_percent}%`,
              },
              {
                key: 'p',
                label: 'Products',
                align: 'right',
                render: (r) => `${fmt.money(r.products_cents, currency)} at ${r.product_commission_percent}%`,
              },
              { key: 'c', label: 'Earns', align: 'right', render: (r) => <strong>{fmt.money(r.commission_cents, currency)}</strong> },
            ]}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title="Percentages"
          start={Object.fromEntries(
            people.flatMap((p) => [
              [`s:${p.id}`, p.commission_percent],
              [`p:${p.id}`, p.product_commission_percent],
            ]),
          )}
          fields={people.flatMap((p) => [
            { key: `s:${p.id}`, label: `${p.name}, services (%)`, type: 'number', min: 0, max: 100, step: '0.01', empty: 0 },
            { key: `p:${p.id}`, label: `${p.name}, products (%)`, type: 'number', min: 0, max: 100, step: '0.01', empty: 0 },
          ])}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.put(`${base}/sales/commission-rates`, {
              staff: people.map((p) => ({ id: p.id, commission_percent: v[`s:${p.id}`], product_commission_percent: v[`p:${p.id}`] })),
            });
            rates.reload(true);
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

export function Sales({ base, zone, currency }) {
  const [part, setPart] = useState('sales');
  const Part = { sales: SalesList, products: Products, owed: Owed, commissions: Commissions }[part];
  return (
    <>
      <Tabs
        label="Sales"
        value={part}
        onChange={setPart}
        items={[
          { id: 'sales', label: 'Sales' },
          { id: 'products', label: 'Products' },
          { id: 'owed', label: 'Owed' },
          { id: 'commissions', label: 'Commissions' },
        ]}
      />
      <Part base={base} zone={zone} currency={currency} />
    </>
  );
}
