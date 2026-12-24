/**
 * _crm-record.jsx: one deal, account or person of the CRM: what it is, what is to be done about it, who it is linked
 * to and everything that happened.
 * Routes (`/customer-apps/:app/crm`): GET/DELETE /deals/:id, /accounts/:id, /people/:id, POST /deals/:id/stage and
 * /status, GET /deals; its follow-ups, links and timeline are in `_crm-parts.jsx`.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Columns, Facts, Load, Page, Panel, Rows, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal, Pick } from './_parts.jsx';
import { FollowUps, Links, Meeting, Timeline } from './_crm-parts.jsx';
import { AccountForm, DEAL, DealForm, PersonForm, amountOf, personName, recordKey } from './_crm-forms.jsx';

const WHERE = { deal: 'deals', account: 'accounts', person: 'people' };
const DELETE = {
  deal: 'The deal, its follow-ups and what was logged on it are removed for good.',
  account:
    'The account, its follow-ups and what was logged on it are removed for good. Its deals and its people stay, without the account.',
  person: 'They leave the CRM with their follow-ups and what was logged here. The contact itself stays in your contacts.',
};

export function CrmRecord({ base, home, record, onOpen, onChanged, onBack }) {
  const path = `${base}/${WHERE[record.type]}/${record.id}`;
  const one = useLoad(() => api.get(path), [path]);
  const fields = useLoad(() => api.get(`${base}/custom-fields`), [base]);
  const deals = useLoad(() => api.get(`${base}/deals`, { ...recordKey(record), limit: 50 }), [path], { skip: record.type === 'deal' });
  const [form, setForm] = useState(null);
  const [lost, setLost] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const row = itemOf(one.data);
  const again = () => {
    one.reload(true);
    if (record.type !== 'deal') deals.reload(true);
    onChanged();
  };
  const back = { label: 'CRM', onClick: onBack };
  if (!row)
    return (
      <Page back={back} title={fmt.words(record.type)}>
        <Load state={one}>{() => null}</Load>
      </Page>
    );
  const name = record.type === 'deal' ? row.title : record.type === 'account' ? row.name : personName(row);
  const remove = async () => {
    if (await confirm({ title: `Delete "${name}"?`, body: DELETE[record.type], yes: 'Delete', danger: true }))
      if (await run(() => api.del(path), 'Deleted.')) {
        onChanged();
        onBack();
      }
  };
  const status = async (body, done) => (await run(() => api.post(`${path}/status`, body), done)) && again();
  const own = listOf(fields.data)
    .filter((f) => f.record_type === record.type && !f.archived)
    .map((f) => {
      const v = row.custom?.[f.key];
      return [
        f.label,
        v === null || v === undefined || v === ''
          ? null
          : f.type === 'boolean'
            ? v
              ? 'Yes'
              : 'No'
            : f.type === 'date'
              ? fmt.date(v)
              : String(v),
      ];
    });
  const stages = home.pipelines.find((p) => p.id === row.pipeline_id)?.stages || [];
  const Form = { deal: DealForm, account: AccountForm, person: PersonForm }[record.type];
  return (
    <Page
      back={back}
      title={name}
      hint={
        record.type === 'deal'
          ? amountOf(row.amount, row.currency)
          : record.type === 'account'
            ? row.website || 'Account'
            : [row.email, row.phone].filter(Boolean).join(' · ')
      }
      actions={
        <>
          {record.type === 'deal' && row.status === 'open' && (
            <>
              <Pick
                label="Stage"
                value={String(row.stage?.id)}
                disabled={busy}
                onChange={async (v) => (await run(() => api.post(`${path}/stage`, { stage_id: Number(v) }), 'Moved.')) && again()}
                options={stages.map((s) => ({ id: String(s.id), label: s.name }))}
              />
              <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => status({ status: 'won' }, 'Won.')}>
                Won
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setLost(true)}>
                Lost
              </button>
            </>
          )}
          {record.type === 'deal' && row.status !== 'open' && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => status({ status: 'open' }, 'Open again.')}>
              Open again
            </button>
          )}
          {record.type !== 'deal' && (
            <button type="button" className="btn btn-sm" onClick={() => setForm('deal')}>
              New deal
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => setForm('edit')}>
            Edit
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={remove}>
            Delete
          </button>
        </>
      }
    >
      {asking}
      <Panel title="About">
        <Facts
          items={
            record.type === 'deal'
              ? [
                  [
                    'Status',
                    <Badge key="s" tone={DEAL[row.status]?.[1]}>
                      {DEAL[row.status]?.[0]}
                    </Badge>,
                  ],
                  ['Stage', row.stage?.name],
                  ['Why it was lost', row.lost_reason],
                  [
                    'Account',
                    row.account && (
                      <button type="button" className="cm-link" onClick={() => onOpen({ type: 'account', id: row.account.id })}>
                        {row.account.name}
                      </button>
                    ),
                  ],
                  [
                    'Person',
                    row.person && (
                      <button type="button" className="cm-link" onClick={() => onOpen({ type: 'person', id: row.person.id })}>
                        {personName(row.person)}
                      </button>
                    ),
                  ],
                  ['Owner', row.owner?.name || 'Nobody'],
                  ['Expected to close on', fmt.date(row.expected_close_on)],
                  ['Closed', fmt.date(row.closed_at)],
                  ['Came from', fmt.words(row.source)],
                  ...own,
                ]
              : [
                  ['Owner', row.owner?.name || 'Nobody'],
                  ['Company', row.company],
                  ['E-mails', row.contact_status ? fmt.words(row.contact_status) : null],
                  ['Added', fmt.date(row.added_at || row.created_at)],
                  ...own,
                ]
          }
        />
        {row.notes && <p className="cm-text">{row.notes}</p>}
      </Panel>
      <Columns>
        <div className="ok-stack">
          {record.type !== 'deal' && (
            <Panel flush title="Deals">
              <Load state={deals}>
                {(body) => (
                  <Rows
                    empty="No deal here yet."
                    onOpen={(d) => onOpen({ type: 'deal', id: d.id })}
                    items={listOf(body).map((d) => ({
                      id: d.id,
                      title: d.title,
                      sub: d.status === 'open' ? d.stage?.name : DEAL[d.status]?.[0],
                      right: amountOf(d.amount, d.currency),
                    }))}
                  />
                )}
              </Load>
            </Panel>
          )}
          <FollowUps base={base} record={record} onChanged={onChanged} />
          {record.type !== 'deal' && <Links base={base} row={row} record={record} onOpen={onOpen} reload={again} />}
          {record.type !== 'account' && <Meeting base={base} record={record} />}
        </div>
        <Timeline base={base} record={record} />
      </Columns>
      {form === 'edit' && (
        <Form
          base={base}
          home={home}
          deal={row}
          account={row}
          person={row}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            again();
          }}
        />
      )}
      {form === 'deal' && (
        <DealForm
          base={base}
          home={home}
          pipeline={home.pipelines.find((p) => p.is_default) || home.pipelines[0]}
          start={recordKey(record)}
          onClose={() => setForm(null)}
          onDone={(d) => {
            setForm(null);
            onChanged();
            if (d?.id) onOpen({ type: 'deal', id: d.id });
          }}
        />
      )}
      {lost && (
        <FormModal
          title="Mark as lost"
          yes="Mark as lost"
          fields={[
            {
              key: 'lost_reason',
              label: 'Why it was lost',
              type: 'area',
              rows: 3,
              hint: 'It helps to see it again later. You can leave it empty.',
            },
          ]}
          onClose={() => setLost(false)}
          onSave={async (v) => {
            await api.post(`${path}/status`, { status: 'lost', ...v });
            again();
          }}
        />
      )}
    </Page>
  );
}
