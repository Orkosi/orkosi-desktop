/**
 * crm.jsx: CRM. Deals in a pipeline, the accounts and people they are with, what is due, a spreadsheet brought in
 * and the shape of it all (stages and fields of the owner's own).
 * Routes (`/customer-apps/:app/crm`): GET '' (pipelines, counts, what is due), GET /board, GET /deals, /accounts,
 * /people, GET /commitments/due, POST /deals/:id/stage; a record in `_crm-record.jsx`, the forms in `_crm-forms.jsx`,
 * the import and the set-up in `_crm-setup.jsx`.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, Rows, SearchBox, Stats, Table, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { More, Pick, usePages, withApp } from './_parts.jsx';
import { AccountForm, DEAL, DealForm, PersonForm, amountOf, dueOf, personName, plural, totalLine } from './_crm-forms.jsx';
import { CrmRecord } from './_crm-record.jsx';
import { CrmImport, CrmSetup } from './_crm-setup.jsx';

function Board({ base, home, pipeline, owner, onOpen, version }) {
  const board = useLoad(
    () => api.get(`${base}/board`, { pipeline: pipeline?.id, owner: owner || undefined }),
    [base, pipeline?.id, owner, version],
  );
  const [over, setOver] = useState(null);
  const { run, busy } = useAct();
  const move = async (dealId, stageId) => {
    setOver(null);
    if (await run(() => api.post(`${base}/deals/${dealId}/stage`, { stage_id: Number(stageId) }))) board.reload(true);
  };
  return (
    <Load
      state={board}
      isEmpty={(b) => !home.counts.open_deals && !itemOf(b).columns.some((c) => c.count)}
      empty={
        <Empty icon="kanban" title="No deal yet">
          A deal is something you could sell to somebody. Create one and move it through your stages until it is won.
        </Empty>
      }
    >
      {(body) => {
        const b = itemOf(body);
        return (
          <>
            <Stats
              items={[
                { label: 'Open', value: fmt.num(b.open.count), hint: totalLine(b.open) },
                {
                  label: 'Won this month',
                  value: fmt.num(b.won_this_month.count),
                  hint: totalLine(b.won_this_month),
                  tone: b.won_this_month.count ? 'ok' : undefined,
                },
                { label: 'Lost this month', value: fmt.num(b.lost_this_month.count), hint: totalLine(b.lost_this_month) },
              ]}
            />
            <div className="cm-board" aria-label="Pipeline">
              {b.columns.map((col, n) => (
                <section
                  key={col.stage.id}
                  className={`cm-col ${over === col.stage.id ? 'is-over' : ''}`}
                  aria-label={col.stage.name}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(col.stage.id);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('text/deal');
                    if (id && !col.deals.some((d) => String(d.id) === id)) move(id, col.stage.id);
                    else setOver(null);
                  }}
                >
                  <header>
                    <strong>{col.stage.name}</strong>
                    <span className="muted">{col.count}</span>
                  </header>
                  <span className="muted">{totalLine(col)}</span>
                  {col.deals.map((d) => (
                    <div key={d.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/deal', String(d.id))}>
                      <button type="button" className="cm-card" onClick={() => onOpen({ type: 'deal', id: d.id })}>
                        <strong>{d.title}</strong>
                        <span>{amountOf(d.amount, d.currency)}</span>
                        <span className="muted">{[d.account?.name, personName(d.person)].filter(Boolean).join(' · ')}</span>
                        {d.expected_close_on && <span className="muted">Expected {fmt.date(d.expected_close_on)}</span>}
                      </button>
                      {b.columns[n + 1] && (
                        <button
                          type="button"
                          className="cm-link muted"
                          disabled={busy}
                          onClick={() => move(d.id, b.columns[n + 1].stage.id)}
                        >
                          Move to {b.columns[n + 1].stage.name}
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              ))}
            </div>
            {b.cards_capped && <p className="muted">A stage holds more deals than are drawn here. All of them are under Deals.</p>}
          </>
        );
      }}
    </Load>
  );
}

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
const TYPE = { deals: 'deal', accounts: 'account', people: 'person' };
const NOTHING = {
  deals: 'No deal here yet.',
  accounts: 'No account yet. An account is a company or an organisation you sell to.',
  people: 'No person yet. Add the people you talk to about a deal.',
};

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
      <Load state={list}>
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

function Due({ base, onOpen, onChanged }) {
  const due = useLoad(() => api.get(`${base}/commitments/due`), [base]);
  const { run, busy } = useAct();
  const done = async (c) => {
    if (await run(() => api.patch(`${base}/commitments/${c.id}`, { status: 'done' }), 'Done.')) {
      due.reload(true);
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
  return (
    <Load state={due}>
      {(body) => {
        const d = itemOf(body);
        return (
          <>
            <Panel
              flush
              title="Overdue"
              hint={d.overdue.count > d.overdue.items.length ? `The ${d.overdue.items.length} oldest of ${d.overdue.count}.` : undefined}
            >
              <Rows items={rows(d.overdue.items)} empty="Nothing is overdue." />
            </Panel>
            <Panel flush title="Due today">
              <Rows items={rows(d.due_today.items)} empty="Nothing is due today." />
            </Panel>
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
  const [tab, setTab] = useState(params?.tab || 'board');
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
        <Load state={home}>{() => null}</Load>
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
  const waiting = h.due.overdue + h.due.due_today;
  const made = (type) => (row) => {
    setForm(null);
    changed();
    if (row?.id) setOpen({ type, id: row.contact_id ?? row.id });
  };
  const Form = { deal: DealForm, account: AccountForm, person: PersonForm }[form];
  return (
    <Page
      hint={`${plural(h.counts.open_deals, 'open deal')}, ${plural(h.counts.accounts, 'account')}, ${plural(h.counts.people, 'person', 'people')}.`}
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
        {TYPE[tab] || tab === 'board' ? (
          <Pick
            label="Owner"
            value={owner}
            onChange={setOwner}
            options={[{ id: '', label: 'Every owner' }, ...h.owners.map((o) => ({ id: String(o.id), label: o.name || `Member ${o.id}` }))]}
          />
        ) : null}
      </div>
      {tab === 'board' && <Board base={base} home={h} pipeline={pipeline} owner={owner} onOpen={setOpen} version={version} />}
      {TYPE[tab] && <List key={tab} kind={tab} base={base} owner={owner} onOpen={setOpen} version={version} />}
      {tab === 'due' && <Due base={base} onOpen={setOpen} onChanged={changed} />}
      {tab === 'import' && <CrmImport base={base} home={h} onChanged={changed} />}
      {tab === 'setup' && <CrmSetup base={base} home={h} pipeline={pipeline} onChanged={changed} />}
      {Form && <Form base={base} home={h} pipeline={pipeline} onClose={() => setForm(null)} onDone={made(form)} />}
    </Page>
  );
}

export default withApp(Crm);
