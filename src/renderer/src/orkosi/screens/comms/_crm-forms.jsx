/**
 * _crm-forms.jsx: the words and the forms of the CRM: a deal, an account, a person, each with the fields the owner
 * added in Setup. A deal's amount is a number of its currency, not cents.
 * Routes (`/customer-apps/:app/crm`): POST /deals, PATCH /deals/:id, POST /accounts, PATCH /accounts/:id,
 * POST /people, PATCH /people/:id, GET /accounts and /people for the choices, GET /custom-fields.
 */
import { api, itemOf, listOf } from '../../api.js';
import { Failed, Loading, Modal, fmt, useLoad } from '../../kit.jsx';
import { FormModal } from './_parts.jsx';

export const plural = (n, one, many = `${one}s`) => `${fmt.num(n || 0)} ${Number(n) === 1 ? one : many}`;
export const amountOf = (amount, currency) =>
  amount === null || amount === undefined ? 'No amount' : fmt.money(Number(amount) * 100, currency);
export const valueOf = (value) => (value || []).map((v) => amountOf(v.amount, v.currency)).join(' + ');
export const totalLine = (b) =>
  !b?.count
    ? 'No deals'
    : [plural(b.count, 'deal'), valueOf(b.value), b.without_amount > 0 && `${fmt.num(b.without_amount)} without an amount`]
        .filter(Boolean)
        .join(' · ');
export const DEAL = { open: ['Open', 'info'], won: ['Won', 'ok'], lost: ['Lost', 'muted'] };
export const personName = (p) => p?.name || p?.email || '';
export const recordKey = (r) => ({ [{ deal: 'deal_id', account: 'account_id', person: 'contact_id' }[r.type]]: Number(r.id) });
/** A follow-up's day in words: overdue, today, or when. */
export const dueOf = (c) =>
  c.state === 'done'
    ? ['Done', 'ok']
    : c.state === 'overdue'
      ? [`${plural(c.days_overdue || 1, 'day')} overdue`, 'bad']
      : c.state === 'today'
        ? ['Due today', 'warn']
        : [`Due ${fmt.date(c.due_on)}`, 'muted'];

const ownerField = (home) => ({
  key: 'owner_user_id',
  label: 'Owner',
  type: 'select',
  number: true,
  options: [{ id: '', label: 'Nobody' }, ...(home.owners || []).map((o) => ({ id: o.id, label: o.name || `Member ${o.id}` }))],
});

const customOf = (all, type) =>
  all
    .filter((f) => f.record_type === type && !f.archived)
    .map((f) => ({
      key: `own:${f.key}`,
      label: f.label,
      ...(f.type === 'choice'
        ? { type: 'select', options: [{ id: '', label: 'Not set' }, ...(f.options || []).map((o) => ({ id: o, label: o }))] }
        : { type: { number: 'number', date: 'date', boolean: 'toggle' }[f.type] || 'text', step: 'any' }),
    }));
const startWith = (row, custom) => ({
  ...row,
  owner_user_id: row.owner?.id ?? '',
  ...Object.fromEntries(custom.map((f) => [f.key, row.custom?.[f.key.slice(4)] ?? ''])),
});
/** The form's flat values as the body of the route: the owner's own fields under `custom`. */
const bodyOf = (values) => {
  const body = { custom: {} };
  for (const [key, v] of Object.entries(values)) {
    if (key.startsWith('own:')) body.custom[key.slice(4)] = v;
    else body[key] = v;
  }
  return body;
};

function WithChoices({ base, onClose, children }) {
  const read = useLoad(
    () =>
      Promise.all([
        api.get(`${base}/custom-fields`),
        api.get(`${base}/accounts`, { limit: 100 }),
        api.get(`${base}/people`, { limit: 100 }),
      ]),
    [base],
  );
  if (read.data) return children(...read.data.map((b) => listOf(b)));
  return (
    <Modal title="One moment" onClose={onClose}>
      {read.error ? <Failed error={read.error} onRetry={read.reload} /> : <Loading />}
    </Modal>
  );
}

/** A new deal or a change to one. `start` may name its stage, its account or its person. */
export function DealForm({ base, home, pipeline, deal, start = {}, onClose, onDone }) {
  return (
    <WithChoices base={base} onClose={onClose}>
      {(own, accounts, people) => {
        const custom = customOf(own, 'deal');
        const known = (rows, now, name) =>
          (now && !rows.some((r) => r.id === now.id) ? [now, ...rows] : rows).map((r) => ({ id: r.id, label: name(r) }));
        return (
          <FormModal
            title={deal ? 'Change the deal' : 'New deal'}
            yes={deal ? 'Save' : 'Create deal'}
            onClose={onClose}
            start={startWith(
              deal
                ? { ...deal, account_id: deal.account?.id ?? '', contact_id: deal.person?.id ?? '' }
                : { currency: home.default_currency, owner: { id: home.me?.user_id }, ...start },
              custom,
            )}
            fields={[
              { key: 'title', label: 'What the deal is', required: true, max: 400, placeholder: 'Coffee for the office, 40 people' },
              { key: 'amount', label: 'Amount', type: 'number', step: 'any', min: 0 },
              { key: 'currency', label: 'Currency', max: 3, required: true },
              !deal && {
                key: 'stage_id',
                label: 'Stage',
                type: 'select',
                number: true,
                options: (pipeline?.stages || []).map((s) => ({ id: s.id, label: s.name })),
              },
              {
                key: 'account_id',
                label: 'Account',
                type: 'select',
                number: true,
                options: [{ id: '', label: 'None' }, ...known(accounts, deal?.account, (a) => a.name)],
              },
              {
                key: 'contact_id',
                label: 'Person',
                type: 'select',
                number: true,
                options: [{ id: '', label: 'Nobody' }, ...known(people, deal?.person, personName)],
              },
              { key: 'expected_close_on', label: 'Expected to close on', type: 'date' },
              ownerField(home),
              { key: 'source', label: 'Where it came from', max: 200, placeholder: 'A referral, the website, a fair' },
              ...custom,
            ]}
            onSave={async (v) => {
              const body = bodyOf(v);
              body.currency = body.currency.toUpperCase();
              const out = itemOf(
                await (deal
                  ? api.patch(`${base}/deals/${deal.id}`, body)
                  : api.post(`${base}/deals`, { ...body, ...(pipeline ? { pipeline_id: pipeline.id } : {}) })),
              );
              onDone(out);
            }}
          />
        );
      }}
    </WithChoices>
  );
}

export function AccountForm({ base, home, account, onClose, onDone }) {
  return (
    <WithChoices base={base} onClose={onClose}>
      {(own) => {
        const custom = customOf(own, 'account');
        return (
          <FormModal
            title={account ? 'Change the account' : 'New account'}
            hint={account ? undefined : 'A company or an organisation you sell to.'}
            yes={account ? 'Save' : 'Create account'}
            onClose={onClose}
            start={startWith(account || { owner: { id: home.me?.user_id } }, custom)}
            fields={[
              { key: 'name', label: 'Name', required: true, max: 400 },
              { key: 'website', label: 'Website', max: 600 },
              ownerField(home),
              { key: 'notes', label: 'Notes', type: 'area' },
              ...custom,
            ]}
            onSave={async (v) =>
              onDone(
                itemOf(await (account ? api.patch(`${base}/accounts/${account.id}`, bodyOf(v)) : api.post(`${base}/accounts`, bodyOf(v)))),
              )
            }
          />
        );
      }}
    </WithChoices>
  );
}

export function PersonForm({ base, home, person, onClose, onDone }) {
  return (
    <WithChoices base={base} onClose={onClose}>
      {(own) => {
        const custom = customOf(own, 'person');
        return (
          <FormModal
            title={person ? 'Change the person' : 'Add a person'}
            hint={person ? undefined : 'Somebody already in your contacts is found by their e-mail address.'}
            yes={person ? 'Save' : 'Add person'}
            onClose={onClose}
            start={startWith(person || { owner: { id: home.me?.user_id } }, custom)}
            fields={[
              !person && { key: 'email', label: 'E-mail', type: 'email', required: true },
              !person && { key: 'name', label: 'Name', max: 200 },
              !person && { key: 'phone', label: 'Phone', max: 40 },
              ownerField(home),
              ...custom,
            ]}
            onSave={async (v) =>
              onDone(
                itemOf(
                  await (person
                    ? api.patch(`${base}/people/${person.contact_id ?? person.id}`, bodyOf(v))
                    : api.post(`${base}/people`, bodyOf(v))),
                ),
              )
            }
          />
        );
      }}
    </WithChoices>
  );
}
