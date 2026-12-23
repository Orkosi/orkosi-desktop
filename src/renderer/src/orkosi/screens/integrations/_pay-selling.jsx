/**
 * _pay-selling.jsx — payment links and promo codes of the product: the lists with their switches, and the two forms.
 *
 *   GET | POST /api/customer-apps/:appId/seller-payments/links          POST …/links/:id/active        { active }
 *   GET | POST /api/customer-apps/:appId/seller-payments/promo-codes    POST …/promo-codes/:id/active  { active }
 *   (a list is read 20 at a time: page.has_more, page.next_cursor → starting_after)
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { Copy, Field, Icon, Load, Modal, Table, Toggle, useAct, useLoad } from '../../kit.jsx';
import * as M from './_pay-model.js';

const PAGE = 20;

/** A list read a page at a time, with a switch on each row whose answer takes the row's place. */
function useCursorList(path, changed) {
  const state = useLoad(() => api.get(path, { limit: PAGE }), [path]);
  const { run, busy } = useAct();
  const rows = listOf(state.data);
  const more = async () => {
    const next = await run(() => api.get(path, { limit: PAGE, starting_after: state.data.page.next_cursor }));
    if (next) state.setData((was) => ({ ...next, data: [...listOf(was), ...listOf(next)] }));
  };
  const turn = async (row, active) => {
    const now = itemOf(await run(() => api.post(`${path}/${seg(row.id)}/active`, { active })));
    if (now) state.setData((was) => ({ ...was, data: listOf(was).map((r) => (r.id === row.id ? { ...r, ...now } : r)) }));
    if (now) changed?.();
  };
  return { state, rows, more, turn, run, busy };
}

function Listed({ list, note, add, onAdd, label, empty, cols }) {
  return (
    <>
      <div className="in-split">
        <span className="muted">{note}</span>
        <button type="button" className="btn btn-sm btn-primary" onClick={onAdd}>
          <Icon name="plus" /> {add}
        </button>
      </div>
      <Load state={list.state}>
        {(body) => (
          <>
            <Table label={label} rows={list.rows} cols={cols} empty={empty} />
            {body.page?.has_more && body.page.next_cursor && (
              <div className="row">
                <button type="button" className="btn btn-sm" disabled={list.busy} onClick={list.more}>
                  Show more
                </button>
              </div>
            )}
          </>
        )}
      </Load>
    </>
  );
}

const Pick = ({ value, onChange, options, name }) => (
  <select className="input" name={name} value={value} onChange={onChange}>
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

/** The form of a link or a code: `draft`, a setter per field, and what is wrong with it said when it is sent. */
function useDraft(first) {
  const [draft, setDraft] = useState(first);
  const [wrong, setWrong] = useState('');
  const put = (patch) => setDraft((d) => ({ ...d, ...patch }));
  return { draft, wrong, setWrong, put, on: (name) => (e) => put({ [name]: e.target.value }) };
}

function LinkForm({ seller, currency, busy, onClose, onSave }) {
  const { draft, wrong, setWrong, put, on } = useDraft(() => M.emptyLinkDraft(currency));
  const question = (at, patch) => put({ questions: draft.questions.map((q, i) => (i === at ? { ...q, ...patch } : q)) });
  const send = () => {
    const problem = M.linkProblem(draft, seller.units);
    setWrong(problem || '');
    if (!problem) onSave(M.linkBody(draft, seller.units));
  };
  return (
    <Modal
      wide
      title="New payment link"
      hint="An address you share. It takes a payment every time someone opens it and pays."
      yes="Make the link"
      busy={busy}
      disabled={!draft.name.trim() || !draft.amount.trim()}
      onClose={onClose}
      onSubmit={send}
    >
      <Field label="What is sold" hint="The buyer reads this on the payment page.">
        <input className="input" name="link-name" maxLength={80} value={draft.name} onChange={on('name')} />
      </Field>
      <div className="ok-form-row">
        <Field label="Price">
          <input className="input" name="link-amount" inputMode="decimal" value={draft.amount} onChange={on('amount')} />
        </Field>
        <Field label="Currency" hint="Three letters, like EUR.">
          <input className="input" maxLength={3} value={draft.currency.toUpperCase()} onChange={on('currency')} />
        </Field>
        <Field label="Charged">
          <Pick value={draft.interval} onChange={on('interval')} options={M.INTERVALS} />
        </Field>
      </div>
      <Toggle
        label="The buyer can change the quantity"
        hint="Off: every payment is for one."
        checked={draft.adjustable}
        onChange={(adjustable) => put({ adjustable })}
      />
      {draft.adjustable && (
        <div className="ok-form-row">
          <Field label="Smallest quantity">
            <input className="input" inputMode="numeric" value={draft.min} onChange={on('min')} />
          </Field>
          <Field label="Largest quantity">
            <input className="input" inputMode="numeric" value={draft.max} onChange={on('max')} />
          </Field>
        </div>
      )}
      <Field
        label="Ship to these countries (optional)"
        hint="Two-letter codes separated by commas, like PT, ES, FR. Stripe then asks the buyer for a shipping address. Leave empty for something that is not shipped."
      >
        <input className="input" value={draft.shipping} onChange={on('shipping')} />
      </Field>
      {draft.questions.map((q, at) => (
        <div key={q.key} className="ok-form-row">
          <Field label={`Question ${at + 1}`}>
            <input className="input" maxLength={50} value={q.label} onChange={(e) => question(at, { label: e.target.value })} />
          </Field>
          <div className="ok-stack">
            <Toggle label="The buyer may leave it empty" checked={q.optional} onChange={(optional) => question(at, { optional })} />
            <button
              type="button"
              className="ok-out"
              aria-label={`Remove question ${at + 1}`}
              onClick={() => put({ questions: draft.questions.filter((_, i) => i !== at) })}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      {draft.questions.length < M.MAX_QUESTIONS && (
        <div className="row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => put({ questions: [...draft.questions, { key: `q${Date.now()}`, label: '', optional: false }] })}
          >
            Add a question
          </button>
          <span className="muted">Answered on the payment page: a size, a name to print, a delivery note.</span>
        </div>
      )}
      <Toggle
        label="Accept promo codes"
        hint="The payment page shows a field for one of your promo codes."
        checked={draft.promo}
        onChange={(promo) => put({ promo })}
      />
      <p className="muted">Each payment lands on the Stripe account of {seller.product}.</p>
      {wrong && <p className="is-bad">{wrong}</p>}
    </Modal>
  );
}

export function Links({ seller }) {
  const list = useCursorList(`${seller.base}/links`, seller.changed);
  const [adding, setAdding] = useState(false);
  const cols = [
    {
      key: 'name',
      label: 'Link',
      render: (l) => (
        <>
          <strong>{l.name || 'A link without a name'}</strong>
          {M.linkOptionsText(l) && <div className="muted">{M.linkOptionsText(l)}</div>}
        </>
      ),
    },
    { key: 'price', label: 'Price', render: (l) => M.linkPriceText(l, seller.money) },
    { key: 'paid', label: 'Times paid', align: 'right', render: (l) => M.paidCountText(l) },
    {
      key: 'active',
      label: 'Taking payments',
      render: (l) => <Toggle label={M.linkStateText(l)} checked={l.active} disabled={list.busy} onChange={(on) => list.turn(l, on)} />,
    },
    { key: 'copy', label: '', align: 'right', render: (l) => l.url && <Copy text={l.url} label="Copy address" /> },
  ];
  return (
    <>
      <Listed
        list={list}
        label="Payment links"
        cols={cols}
        add="New payment link"
        onAdd={() => setAdding(true)}
        note={`A payment link is an address you share: every time someone opens it and pays, the money lands on the Stripe account of ${seller.product}.${seller.limited ? " Links stop taking money when your plan's sales limit is reached, as your checkout does." : ''}`}
        empty="No payment links yet. Make one for a price, share its address, and see here how often it was paid."
      />
      {adding && (
        <LinkForm
          seller={seller}
          currency={list.rows[0]?.currency || undefined}
          busy={list.busy}
          onClose={() => setAdding(false)}
          onSave={async (body) => {
            const made = await list.run(
              () => api.post(`${seller.base}/links`, body),
              'The payment link is made. Copy its address to share it.',
            );
            if (!made) return;
            setAdding(false);
            list.state.reload(true);
            seller.changed?.();
          }}
        />
      )}
    </>
  );
}

function PromoForm({ seller, currency, busy, onClose, onSave }) {
  const { draft, wrong, setWrong, put, on } = useDraft(() => M.emptyPromoDraft(currency));
  const send = () => {
    const problem = M.promoProblem(draft, seller.units);
    setWrong(problem || '');
    if (!problem) onSave(M.promoBody(draft, seller.units));
  };
  return (
    <Modal
      wide
      title="New promo code"
      hint="A word your buyers type on the payment page to pay less."
      yes="Make the code"
      busy={busy}
      disabled={!draft.code.trim()}
      onClose={onClose}
      onSubmit={send}
    >
      <Field label="Code" hint="3 to 40 letters and digits, without spaces. Stored in capitals.">
        <input className="input" name="promo-code" maxLength={40} spellCheck={false} value={draft.code} onChange={on('code')} />
      </Field>
      <div className="ok-form-row">
        <Field label="Takes off">
          <Pick value={draft.kind} onChange={on('kind')} options={M.PROMO_KINDS} />
        </Field>
        {draft.kind === 'percent' ? (
          <Field label="Percent off">
            <input className="input" name="promo-percent" inputMode="decimal" value={draft.percent} onChange={on('percent')} />
          </Field>
        ) : (
          <>
            <Field label="Amount off">
              <input className="input" inputMode="decimal" value={draft.amount} onChange={on('amount')} />
            </Field>
            <Field label="Currency" hint="Works on payments in this currency only.">
              <input className="input" maxLength={3} value={draft.currency.toUpperCase()} onChange={on('currency')} />
            </Field>
          </>
        )}
      </div>
      <div className="ok-form-row">
        <Field label="Applies to">
          <Pick value={draft.duration} onChange={on('duration')} options={M.PROMO_DURATIONS} />
        </Field>
        {draft.duration === 'repeating' && (
          <Field label="For how many months">
            <input className="input" inputMode="numeric" maxLength={2} value={draft.months} onChange={on('months')} />
          </Field>
        )}
      </div>
      <div className="ok-form-row">
        <Field label="Last day it works (optional)">
          <input className="input" type="date" value={draft.expires} onChange={on('expires')} />
        </Field>
        <Field label="How many times in all (optional)">
          <input className="input" inputMode="numeric" maxLength={7} value={draft.maxUses} onChange={on('maxUses')} />
        </Field>
      </div>
      <Toggle
        label="First purchase only"
        hint="Stripe refuses the code to a customer who already paid you once."
        checked={draft.firstOnly}
        onChange={(firstOnly) => put({ firstOnly })}
      />
      <p className="muted">
        The discount comes off what a buyer pays {seller.product}: you receive less for each payment that uses the code. Without a last day
        or a number of uses it works until you switch it off.
      </p>
      {wrong && <p className="is-bad">{wrong}</p>}
    </Modal>
  );
}

export function Promos({ seller }) {
  const list = useCursorList(`${seller.base}/promo-codes`, seller.changed);
  const [adding, setAdding] = useState(false);
  const cols = [
    { key: 'code', label: 'Code', mono: true },
    {
      key: 'off',
      label: 'Discount',
      render: (p) => (
        <>
          {M.promoOffText(p, seller.money)}
          <div className="muted">
            {p.duration === 'repeating' && p.duration_months
              ? `For the first ${p.duration_months} months`
              : M.PROMO_DURATIONS.find((d) => d.value === p.duration)?.label}
          </div>
        </>
      ),
    },
    { key: 'limits', label: 'Limits', render: (p) => M.promoLimitsText(p) },
    { key: 'used', label: 'Used', align: 'right', render: (p) => M.promoUsedText(p) },
    {
      key: 'active',
      label: 'Working',
      render: (p) =>
        p.ended ? (
          M.promoStateText(p)
        ) : (
          <Toggle label={M.promoStateText(p)} checked={p.active} disabled={list.busy} onChange={(on) => list.turn(p, on)} />
        ),
    },
  ];
  return (
    <>
      <Listed
        list={list}
        label="Promo codes"
        cols={cols}
        add="New promo code"
        onAdd={() => setAdding(true)}
        note={`A promo code takes money off what a buyer pays ${seller.product}: the discount is yours to give. A code works on your checkout and on the payment links made with "Accept promo codes".`}
        empty="No promo codes yet. Make a code for a percent or an amount off, with a last day or a number of uses if you want one."
      />
      {adding && (
        <PromoForm
          seller={seller}
          currency={list.rows.find((p) => p.currency)?.currency}
          busy={list.busy}
          onClose={() => setAdding(false)}
          onSave={async (body) => {
            if (!(await list.run(() => api.post(`${seller.base}/promo-codes`, body), `${body.code} works from now on.`))) return;
            setAdding(false);
            list.state.reload(true);
            seller.changed?.();
          }}
        />
      )}
    </>
  );
}
