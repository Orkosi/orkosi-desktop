/**
 * Billing › Invoices: what the period used, the payments made (and asking for one back), and every invoice with its
 * lines. A PDF Orkosi keeps is saved on this computer; one the payment provider keeps opens in the browser.
 * Routes: GET /billing/dashboard/invoices, /billing/dashboard/invoices/:id/pdf, /billing/dashboard/balance,
 * /credits/balance; the payments' routes are named in _payments.jsx.
 */
import { useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Icon, Load, Page, Panel, Skeleton, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { Pager, Pick } from './_parts.jsx';
import { Payments } from './_payments.jsx';
import { cap, count, usedWords } from './_words.js';
import { tokenRows } from './r2-acct-invoices.js';

const SIZE = 20;
const STATUSES = [
  ['all', 'All statuses'],
  ['paid', 'Paid'],
  ['sent', 'Sent'],
  ['finalized', 'Awaiting payment'],
  ['draft', 'Draft'],
  ['void', 'Void'],
];
const TONES = { paid: 'ok', sent: 'info', finalized: 'warn' };

/** Its state in a word: money that went back is said before "Paid". */
function InvoiceState({ invoice }) {
  if (invoice.refund_state === 'refunded') return <Badge>Refunded</Badge>;
  if (invoice.refund_state || Number(invoice.refunded_cents) > 0) return <Badge tone="warn">Partly refunded</Badge>;
  return <Badge tone={TONES[invoice.status]}>{STATUSES.find(([id]) => id === invoice.status)?.[1] || fmt.words(invoice.status)}</Badge>;
}

const month = (value) => new Date(value).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
function periodWords(from, to) {
  if (!from || !to) return '';
  return month(from) === month(to) ? month(from) : `${month(from)} to ${month(to)}`;
}

export default function Invoices() {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);
  const top = useLoad(async () => {
    const [period, balance] = await Promise.all([api.get('/billing/dashboard/balance'), api.get('/credits/balance').catch(() => null)]);
    return { ...(itemOf(period) || {}), perDollar: itemOf(balance)?.credits_per_dollar };
  }, []);
  const list = useLoad(
    () => api.get('/billing/dashboard/invoices', { status: status === 'all' ? undefined : status, limit: SIZE, offset: page * SIZE }),
    [status, page],
  );
  if (open) return <Invoice invoice={open} onBack={() => setOpen(null)} />;
  return (
    <Page title="Invoices & receipts" hint="Billing history, the PDF of an invoice, and what you spend each month.">
      <Load state={top} skeleton={<Skeleton tiles={3} />}>
        {(data) => <Period data={data} />}
      </Load>
      <Payments onChanged={() => list.reload(true)} />
      <Panel
        flush
        title="Invoice history"
        hint="Press an invoice to see its lines."
        actions={
          <Pick
            label="Filter by status"
            value={status}
            options={STATUSES}
            onChange={(v) => {
              setStatus(v);
              setPage(0);
            }}
          />
        }
      >
        <Load
          state={list}
          skeleton={<Skeleton rows={5} cols={6} />}
          isEmpty={(b) => status === 'all' && !listOf(b).length}
          empty={
            <Empty icon="receipt" title="No invoices yet">
              Invoices appear here at the end of each billing period of a paid plan.
            </Empty>
          }
        >
          {(body) => (
            <>
              <Table
                label="Invoice history"
                rows={listOf(body)}
                empty="No invoice with this status."
                onRow={setOpen}
                cols={[
                  { key: 'number', label: 'Invoice', render: (i) => i.invoice_number || 'Not numbered yet' },
                  { key: 'for', label: 'For', render: (i) => i.product_name || i.plan_name || fmt.words(i.kind) },
                  { key: 'period', label: 'Period', render: (i) => periodWords(i.period_start, i.period_end) },
                  { key: 'issued', label: 'Issued', render: (i) => fmt.date(i.issued_at || i.created_at) },
                  { key: 'status', label: 'Status', render: (i) => <InvoiceState invoice={i} /> },
                  { key: 'total', label: 'Amount', align: 'right', render: (i) => fmt.money(i.total_cents, i.currency) },
                ]}
              />
              <Pager page={page} size={SIZE} total={totalOf(body)} onPage={setPage} one="invoice" />
            </>
          )}
        </Load>
      </Panel>
    </Page>
  );
}

function Period({ data }) {
  const sub = data.subscription;
  const ended = !sub || ['canceled', 'incomplete_expired'].includes(sub.status);
  const renews = fmt.date(sub?.current_period_end);
  return (
    <Stats
      items={[
        {
          label: 'Used this period',
          value: usedWords(data.current_month_spend_cents || 0, data.perDollar),
          hint: 'What your tasks used, not a charge',
        },
        {
          label: 'Plan',
          value: ended ? 'No active plan' : cap(sub.tier),
          hint: ended ? (sub && renews ? `Your paid plan ended on ${renews}` : 'There is no paid plan') : fmt.words(sub.status),
        },
        {
          label: 'Billing period',
          value: ended ? 'None' : fmt.date(sub.current_period_start),
          hint: !ended && renews ? `${sub.cancel_at_period_end ? 'Ends' : 'Renews'} ${renews}` : 'There is no paid plan',
        },
      ]}
    />
  );
}

/** One invoice: who, when, its lines, its sums and its PDF. */
function Invoice({ invoice, onBack }) {
  const { origin, toast } = useOrkosi();
  const [busy, setBusy] = useState(false);
  const money = (cents) => fmt.money(cents ?? 0, invoice.currency);
  const tokens = tokenRows(invoice, fmt.num);
  const path = `/billing/dashboard/invoices/${seg(invoice.id)}/pdf`;
  const save = async () => {
    setBusy(true);
    try {
      const out = await api.save(path, undefined, `invoice-${invoice.invoice_number || invoice.id}.pdf`);
      if (out?.saved) toast('The PDF is saved.', 'ok');
    } catch (err) {
      // a file kept by the payment provider is answered as a way to it, which the app does not follow with the
      // person's session: the browser does
      if (err.status) toast(err.message);
      else {
        await call('open:external', `${origin}/api${path}`).catch(() => {});
        toast('The payment provider keeps this PDF: it opened in your browser.', 'ok');
      }
    }
    setBusy(false);
  };
  return (
    <Page
      title={`Invoice ${invoice.invoice_number || ''}`}
      hint={periodWords(invoice.period_start, invoice.period_end)}
      back={{ label: 'All invoices', onClick: onBack }}
      actions={
        invoice.has_pdf && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
            <Icon name={busy ? 'loader-circle' : 'download'} className={busy ? 'spin' : ''} /> Save the PDF
          </button>
        )
      }
    >
      <Panel title="Details">
        <Facts
          items={[
            ['Status', <InvoiceState key="s" invoice={invoice} />],
            ['Issued', fmt.date(invoice.issued_at || invoice.created_at)],
            ['Plan', invoice.plan_name || cap(invoice.tier)],
            ['Product', invoice.product_name],
            ['Billed to', invoice.billing_name || invoice.billing_email],
            ['E-mailed', fmt.date(invoice.email_sent_at)],
            ['Refunded', Number(invoice.refunded_cents) > 0 ? money(invoice.refunded_cents) : ''],
            ['Notes', invoice.notes],
            ['PDF', invoice.has_pdf ? '' : 'There is no PDF for this invoice yet.'],
          ]}
        />
      </Panel>
      <Panel flush title="Lines">
        <Table
          label="Lines of the invoice"
          rows={invoice.items || []}
          empty="This invoice has no lines."
          keyOf={(_i, n) => n}
          cols={[
            { key: 'what', label: 'Description', render: (i) => i.description || fmt.words(i.item_type) },
            { key: 'n', label: 'Quantity', align: 'right', render: (i) => count(i.quantity ?? 1) },
            { key: 'unit', label: 'Unit price', align: 'right', render: (i) => money(i.unit_price_cents) },
            { key: 'sum', label: 'Amount', align: 'right', render: (i) => money(i.amount_cents) },
          ]}
        />
        <div className="bl-sums">
          <span className="muted">Subtotal</span>
          <span>{money(invoice.subtotal_cents)}</span>
          {Number(invoice.tax_cents) > 0 && (
            <>
              <span className="muted">Tax</span>
              <span>{money(invoice.tax_cents)}</span>
            </>
          )}
          <strong>Total</strong>
          <strong>{money(invoice.total_cents)}</strong>
        </div>
      </Panel>
      {tokens.length > 0 && (
        <Panel title="Tokens" hint="What the AI models read and wrote in this period.">
          <Facts items={tokens} />
        </Panel>
      )}
    </Page>
  );
}
