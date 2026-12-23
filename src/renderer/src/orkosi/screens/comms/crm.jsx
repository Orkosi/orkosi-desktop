/**
 * crm.jsx: CRM. Deals in a pipeline, the accounts and people they are with, what is due, a spreadsheet brought in
 * and the shape of it all (stages and fields of the owner's own).
 * Routes (`/customer-apps/:app/crm`): GET '' (pipelines, counts, what is due), GET /deals, /accounts, /people,
 * GET /commitments/due, GET /commitments?status=open&due=upcoming, PATCH /commitments/:id; the board in
 * `r2-crm-board.jsx`, a record in `_crm-record.jsx`, the forms in `_crm-forms.jsx`, the import and the set-up in
 * `_crm-setup.jsx`.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, Rows, SearchBox, Skeleton, Table, Tabs, fmt, useAct, useLoad, useTab } from '../../kit.jsx';
import { More, Pick, usePages, withApp } from './_parts.jsx';
import { AccountForm, DEAL, DealForm, PersonForm, amountOf, dueOf, personName, plural } from './_crm-forms.jsx';
import { CrmRecord } from './_crm-record.jsx';
import { CrmImport, CrmSetup } from './_crm-setup.jsx';
import { Board } from './r2-crm-board.jsx';
import { homeLine, laterRows } from './r2-crm-model.js';

const COLS = {
  deals: [
    { key: 'title', label: 'Deal' },
    { key: 'amount', label: 'Amount', align: 'right', render: (d) => amountOf(d.amount, d.currency) },
    {
      key: 'stage',
      label: 'Stage',
      render: (d) => <Badge tone={DEAL[d.status]?.[1]}>{d.status === 'open' ? d.stage?.name : DEAL[d.status]?.[0]}</Badge>,
    },
    { key: 'who', label: 'With', render: (d) => [d.account?.name, personName(d.person)].filter(Boolean).join(' · ') || 'Nobody yet' },
    { key: 'owner', label: 'Owner', render: (d) => d.owner?.name || 'Nobody' },
    { key: 'expected_close_on', label: 'Expected', render: (d) => fmt.date(d.expected_close_on) || 'No date' },
  ],
  accounts: [
    { key: 'name', label: 'Account' },
    { key: 'website', label: 'Website', render: (a) => a.website || '' },
    { key: 'open_deals', label: 'Open deals', align: 'right', render: (a) => fmt.num(a.open_deals || 0) },
    { key: 'owner', label: 'Owner', render: (a) => a.owner?.name || 'Nobody' },
  ],
  people: [
    { key: 'name', label: 'Person', render: (p) => personName(p) },
    { key: 'email', label: 'E-mail', render: (p) => p.email || '' },
    { key: 'company', label: 'Company', render: (p) => p.company || '' },
    { key: 'open_deals', label: 'Open deals', align: 'right', render: (p) => fmt.num(p.open_deals || 0) },
    { key: 'owner', label: 'Owner', render: (p) => p.owner?.name || 'Nobody' },
  ],
};
const TYPE = { deals: 'deal', accounts: 'account', person: 'person', people: 'person' };
const NOTHING = {
  deals: 'No deal here yet.',
  accounts: 'No account yet. An account is a company or an organisation you sell to.',
  people: 'No person yet. Add the people you talk to about a deal.',
};
const TABS = ['board', 'deals', 'accounts', 'people', 'due', 'import', 'setup'];

function List({ kind, base, owner, onOpen, version }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = usePages(
    (page) =>
      api.get(`${base}/${kind}`, {
        ...page,
        q: q || undefined,
        owner: owner || undefined,
        status: (kind === 'deals' && status) || undefined,
      }),
    [base, kind, q, owner, status, version],
  );
  return (
    <Panel
      flush
      title={kind === 'people' ? 'People' : fmt.words(kind)}
      actions={
        <>
          {kind === 'deals' && (
            <Pick
              label="Status"
              value={status}
              onChange={setStatus}
              options={[{ id: '', label: 'Every status' }, ...Object.entries(DEAL).map(([id, [label]]) => ({ id, label }))]}
            />
          )}
          <SearchBox value={q} onChange={setQ} placeholder={`Search the ${kind}`} />
        </>
      }
    >
      <Load state={list} skeleton={<Skeleton rows={5} cols={COLS[kind].length} />}>
        {() => (
          <>
            <Table
              label={fmt.words(kind)}
              cols={COLS[kind]}
              rows={list.rows}
              empty={q || status ? 'Nothing matches.' : NOTHING[kind]}
              onRow={(row) => onOpen({ type: TYPE[kind], id: row.contact_id ?? row.id })}
            />
            <More list={list} />
          </>
        )}
      </Load>
    </Panel>
  );
}

const LATER_ROWS = 50;

/** What waits: the follow-ups overdue (the oldest first), due today, and every open one that comes later. */
function Due({ base, onOpen, onChanged }) {
  const read = useLoad(
    async () => ({
      due: itemOf(await api.get(`${base}/commitments/due`)),
      later: await api.get(`${base}/commitments`, { status: 'open', due: 'upcoming', limit: LATER_ROWS }),
    }),
    [base],
  );
  const { run, busy } = useAct();
  const done = async (c) => {
    if (await run(() => api.patch(`${base}/commitments/${c.id}`, { status: 'done' }), 'Done.')) {
      read.reload(true);
      onChanged();
    }
  };
  const rows = (items) =>
    items.map((c) => ({
      id: c.id,
      icon: 'calendar-clock',
      title: c.title,
      sub: c.record?.label,
      right: (
        <>
          <Badge tone={dueOf(c)[1]}>{dueOf(c)[0]}</Badge>
          {c.record && (
            <button type="button" className="btn btn-sm" onClick={() => onOpen({ type: c.record.type, id: c.record.id })}>
              Open
            </button>
          )}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => done(c)}>
            <Icon name="check" /> Done
          </button>
        </>
      ),
    }));
  const group = (title, hint, items, count, key) =>
    count > 0 && (
      <Panel
        flush
        key={key}
        title={`${title} (${fmt.num(count)})`}
        hint={
          count > items.length ? `${hint ? `${hint} ` : ''}And ${fmt.num(count - items.length)} more: they appear as these are done.` : hint
        }
        label={title}
      >
        <Rows items={rows(items)} />
      </Panel>
    );
  return (
    <Load
      state={read}
      skeleton={<Skeleton rows={4} cols={3} />}
      isEmpty={({ due, later }) => !due.overdue.count && !due.due_today.count && !laterRows(listOf(later), due).length}
      empty={
        <Empty icon="list-checks" title="Nothing to follow up">
          A follow-up is added on a deal, an account or a person: what to do next, and by when.
        </Empty>
      }
    >
      {({ due, later }) => {
        const answered = listOf(later);
        const upcoming = laterRows(answered, due);
        // (the server's total counts only when every row it answered is shown here)
        const total = answered.length === upcoming.length ? (later.page?.total ?? later.meta?.total) : upcoming.length;
        return (
          <>
            {!due.overdue.count && !due.due_today.count && <p className="muted">Nothing is overdue and nothing is due today.</p>}
            {group('Overdue', 'The oldest first.', due.overdue.items, due.overdue.count, 'overdue')}
            {group('Due today', undefined, due.due_today.items, due.due_today.count, 'today')}
            {group(
              'Later',
              undefined,
              upcoming,
              Number.isFinite(Number(total)) && total > upcoming.length ? Number(total) : upcoming.length,
              'later',
            )}
          </>
        );
      }}
    </Load>
  );
}

function Crm({ app }) {
  const { params } = useOrkosi();
  const base = `/customer-apps/${app}/crm`;
  const home = useLoad(() => api.get(base), [base]);
  const [tab, setTab] = useTab(TABS, 'board');
  const [pipe, setPipe] = useState('');
  const [owner, setOwner] = useState('');
  const [open, setOpen] = useState(params?.deal ? { type: 'deal', id: params.deal } : null);
  const [form, setForm] = useState(null);
  const [version, setVersion] = useState(0);
  const changed = () => {
    setVersion((v) => v + 1);
    home.reload(true);
  };
  const h = itemOf(home.data);
  if (!h)
    return (
      <Page>
        <Load state={home} skeleton={<Skeleton tiles={4} />}>
          {() => null}
        </Load>
      </Page>
    );
  const pipeline = h.pipelines.find((p) => String(p.id) === pipe) || h.pipelines.find((p) => p.is_default) || h.pipelines[0];
  if (open)
    return (
      <CrmRecord
        key={`${open.type}${open.id}`}
        base={base}
        home={h}
        record={open}
        onOpen={setOpen}
        onChanged={changed}
        onBack={() => setOpen(null)}
      />
    );
  const waiting = (Number(h.due?.overdue) || 0) + (Number(h.due?.due_today) || 0);
  const made = (type) => (row) => {
    setForm(null);
    changed();
    if (row?.id) setOpen({ type, id: row.contact_id ?? row.id });
  };
  const Form = { deal: DealForm, account: AccountForm, person: PersonForm }[form];
  return (
    <Page
      hint={homeLine(h, plural)}
      actions={
        <>
          {tab === 'accounts' && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm('account')}>
              <Icon name="plus" /> New account
            </button>
          )}
          {tab === 'people' && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm('person')}>
              <Icon name="plus" /> Add person
            </button>
          )}
          {(tab === 'board' || tab === 'deals') && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm('deal')}>
              <Icon name="plus" /> New deal
            </button>
          )}
        </>
      }
    >
      <div className="cm-filters">
        <Tabs
          label="CRM"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'board', label: 'Board' },
            { id: 'deals', label: 'Deals' },
            { id: 'accounts', label: 'Accounts' },
            { id: 'people', label: 'People' },
            { id: 'due', label: 'Due', count: waiting || null },
            { id: 'import', label: 'Import' },
            { id: 'setup', label: 'Setup' },
          ]}
        />
        {tab === 'board' && h.pipelines.length > 1 && (
          <Pick
            label="Pipeline"
            value={String(pipeline?.id)}
            onChange={setPipe}
            options={h.pipelines.map((p) => ({ id: String(p.id), label: p.name }))}
          />
        )}
        {COLS[tab] || tab === 'board' ? (
          <Pick
            label="Whose deals"
            value={owner}
            onChange={setOwner}
            options={[{ id: '', label: 'Everyone' }, ...h.owners.map((o) => ({ id: String(o.id), label: o.name || `Member ${o.id}` }))]}
          />
        ) : null}
      </div>
      {tab === 'board' && (
        <Board base={base} home={h} pipeline={pipeline} owner={owner} onOpen={setOpen} onChanged={changed} version={version} />
      )}
      {COLS[tab] && <List key={tab} kind={tab} base={base} owner={owner} onOpen={setOpen} version={version} />}
      {tab === 'due' && <Due base={base} onOpen={setOpen} onChanged={changed} />}
      {tab === 'import' && <CrmImport base={base} home={h} onChanged={changed} />}
      {tab === 'setup' && <CrmSetup base={base} home={h} pipeline={pipeline} onChanged={changed} />}
      {Form && <Form base={base} home={h} pipeline={pipeline} onClose={() => setForm(null)} onDone={made(form)} />}
    </Page>
  );
}

export default withApp(Crm);
