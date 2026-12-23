/**
 * _book-clients.jsx: the clients of the business: who they are, when they came, their papers and their loyalty card; the
 * whole list in and out as a spreadsheet.
 * Routes (`/customer-apps/:app/bookings/clients`): GET/POST list, GET/PATCH/DELETE /:id, POST /import, GET /export.csv,
 * GET /:id/loyalty, POST /:id/loyalty/redeem, GET/POST /:id/files, GET/DELETE /:id/files/:file.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Empty, Facts, Load, Meter, Modal, Panel, Rows, SearchBox, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { Bin, Btn, FileButton, FormModal, More, Pick, SentFile, Two, useDo, usePages, useSave } from './_parts.jsx';
import { STATUS, clockDay, clockTime, dayWords } from './_book-lib.js';
import { bytesOf } from './_book-services.jsx';

function ClientForm({ base, item, onClose, onDone }) {
  return (
    <FormModal
      title={item.id ? 'Change the client' : 'New client'}
      start={item}
      fields={[
        { key: 'name', label: 'Name', required: true, max: 120 },
        { key: 'phone', label: 'Phone', max: 40 },
        { key: 'email', label: 'E-mail', type: 'email' },
        { key: 'tax_id', label: 'Tax number', max: 32 },
        { key: 'birth_date', label: 'Birthday', type: 'date' },
        { key: 'notes', label: 'Note of the team', type: 'area', rows: 3, max: 4000 },
        { key: 'marketing_consent', label: 'Agreed to get offers and news', type: 'toggle' },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        await (item.id ? api.patch(`${base}/clients/${item.id}`, v) : api.post(`${base}/clients`, v));
        onDone();
      }}
    />
  );
}

function Files({ at }) {
  const list = useLoad(() => api.get(`${at}/files`), [at]);
  const { act, asking, busy } = useDo(() => list.reload(true));
  const f = itemOf(list.data) || {};
  return (
    <Panel
      flush
      title="Papers and pictures"
      actions={
        f.can_add !== false && (
          <FileButton
            label="Add a file"
            disabled={busy}
            onFiles={([file]) => act(async () => api.post(`${at}/files`, { name: file.name, data_base64: await bytesOf(file) }), 'Kept.')}
          />
        )
      }
    >
      {asking}
      <Load state={list}>
        {() => (
          <Rows
            empty="Nothing kept yet."
            items={(f.files || []).map((x) => ({
              id: x.id,
              title: <SentFile path={`${at}/files/${x.id}`} name={x.name} type={x.content_type} size={x.size_bytes} />,
              sub: [x.note, x.uploaded_by_name, fmt.date(x.created_at)].filter(Boolean).join(', '),
              right: x.can_delete && (
                <Bin
                  label={`Delete ${x.name}`}
                  onClick={() =>
                    act(() => api.del(`${at}/files/${x.id}`), 'Deleted.', {
                      title: `Delete ${x.name}?`,
                      body: 'The file is gone for good.',
                      yes: 'Delete',
                      danger: true,
                    })
                  }
                />
              ),
            }))}
          />
        )}
      </Load>
    </Panel>
  );
}

function Client({ base, id, zone, onClose, onDone }) {
  const at = `${base}/clients/${id}`;
  const one = useLoad(() => api.get(at), [at]);
  const card = useLoad(() => api.get(`${at}/loyalty`), [at]);
  const [edit, setEdit] = useState(false);
  const again = () => {
    one.reload(true);
    card.reload(true);
    onDone();
  };
  const { act, asking, busy } = useDo(again);
  const l = itemOf(card.data);
  return (
    <Modal title="Client" wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {(body) => {
          const c = itemOf(body);
          return (
            <div className="ok-stack">
              <Two title={c.name} sub={c.blocked ? 'Blocked: cannot book on the page' : null} />
              <Facts
                items={[
                  ['Phone', c.phone],
                  ['E-mail', c.email],
                  ['Tax number', c.tax_id],
                  [
                    'Birthday',
                    c.birth_date && dayWords(String(c.birth_date).slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' }),
                  ],
                  ['Offers and news', c.marketing_consent ? 'Agreed' : 'Did not agree'],
                  ['Appointments', fmt.num(Number(c.appointments_count || 0))],
                  ['Did not come', Number(c.no_show_count) ? fmt.num(Number(c.no_show_count)) : null],
                  ['Last visit', fmt.date(c.last_visit_at)],
                  ['Note', c.notes],
                ]}
              />
              <div className="cm-actions">
                <Btn primary onClick={() => setEdit(true)}>
                  Edit
                </Btn>
                <Btn
                  disabled={busy}
                  onClick={() =>
                    act(
                      () => api.patch(at, { blocked: !c.blocked }),
                      c.blocked ? 'They can book again.' : 'Blocked.',
                      c.blocked
                        ? undefined
                        : { title: `Block ${c.name}?`, body: 'They cannot book on the page. The team still can, for them.', yes: 'Block' },
                    )
                  }
                >
                  {c.blocked ? 'Unblock' : 'Block'}
                </Btn>
                <Btn
                  danger
                  disabled={busy}
                  onClick={async () =>
                    (await act(() => api.del(at), 'Deleted.', {
                      title: `Delete ${c.name}?`,
                      body: 'Their name, phone, e-mail, papers and notes are erased for good. Past appointments stay without a name.',
                      yes: 'Delete',
                      danger: true,
                    })) && onClose()
                  }
                >
                  Delete
                </Btn>
              </div>
              {l?.enabled && (
                <Panel
                  title="Loyalty card"
                  actions={
                    l.available && (
                      <Btn
                        primary
                        disabled={busy}
                        onClick={() =>
                          act(() => api.post(`${at}/loyalty/redeem`, {}), 'The reward was given.', {
                            title: 'Give the reward?',
                            body: l.reward || 'The card starts again from zero.',
                            yes: 'Give it',
                          })
                        }
                      >
                        Give the reward
                      </Btn>
                    )
                  }
                >
                  <p>
                    {fmt.num(l.stamps || 0)} of {fmt.num(l.visits_needed || 0)} visits{l.reward ? `, then: ${l.reward}` : ''}
                  </p>
                  <Meter value={l.stamps || 0} of={l.visits_needed || 1} tone="ok" />
                </Panel>
              )}
              <Panel flush title="Appointments">
                <Rows
                  empty="None yet."
                  items={(c.appointments || []).map((a) => ({
                    id: a.id,
                    title: `${dayWords(clockDay(a.starts_at, zone), { day: 'numeric', month: 'short', year: 'numeric' })}, ${clockTime(a.starts_at, zone)}`,
                    sub: [a.service?.name, a.staff?.name].filter(Boolean).join(', '),
                    right: <Badge tone={STATUS[a.status]?.[1]}>{STATUS[a.status]?.[0]}</Badge>,
                  }))}
                />
              </Panel>
              <Files at={at} />
              {edit && <ClientForm base={base} item={c} onClose={() => setEdit(false)} onDone={again} />}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

export function Clients({ base, zone, onDone }) {
  const [q, setQ] = useState('');
  const [blocked, setBlocked] = useState('');
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(false);
  const [report, setReport] = useState(null);
  const save = useSave();
  const { run, busy } = useAct();
  const list = usePages(
    (page) => api.get(`${base}/clients`, { ...page, q: q.trim() || undefined, blocked: blocked || undefined }),
    [base, q.trim(), blocked],
  );
  const again = () => {
    list.reload(true);
    onDone();
  };
  return (
    <Panel
      flush
      title="Clients"
      actions={
        <>
          <FileButton
            label="Import"
            accept=".csv,text/csv"
            disabled={busy}
            onFiles={async ([file]) => {
              const out = await run(async () => api.post(`${base}/clients/import`, { csv: await file.text() }));
              if (!out) return;
              setReport(itemOf(out));
              again();
            }}
          />
          <Btn icon="download" onClick={() => save(`${base}/clients/export.csv`, undefined, 'clients.csv')}>
            Export
          </Btn>
          <Btn primary icon="plus" onClick={() => setForm(true)}>
            New client
          </Btn>
        </>
      }
    >
      <div className="cm-filters">
        <SearchBox value={q} onChange={setQ} placeholder="Search a name, a phone or an e-mail" />
        <Pick
          label="Show"
          value={blocked}
          onChange={setBlocked}
          options={[
            { id: '', label: 'Everyone' },
            { id: 'true', label: 'Blocked' },
          ]}
        />
      </div>
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="users" title={q || blocked ? 'Nobody matches' : 'No client yet'}>
            {q || blocked ? 'Try another search.' : 'Whoever books shows here. You can also bring a list you already have.'}
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Clients"
              rows={list.rows}
              onRow={(c) => setOpen(c.id)}
              cols={[
                { key: 'name', label: 'Client', render: (c) => <Two title={c.name} sub={[c.phone, c.email].filter(Boolean).join(', ')} /> },
                { key: 'n', label: 'Appointments', align: 'right', render: (c) => fmt.num(Number(c.appointments_count || 0)) },
                { key: 'last', label: 'Last visit', align: 'right', render: (c) => fmt.date(c.last_visit_at) },
                {
                  key: 'state',
                  label: '',
                  render: (c) =>
                    c.blocked ? <Badge tone="bad">Blocked</Badge> : c.loyalty_available ? <Badge tone="ok">Has a reward</Badge> : null,
                },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {open && <Client base={base} id={open} zone={zone} onClose={() => setOpen(null)} onDone={again} />}
      {form && <ClientForm base={base} item={{}} onClose={() => setForm(false)} onDone={again} />}
      {report && (
        <Modal title="The list was read" onClose={() => setReport(null)}>
          <Facts
            items={[
              ['New', fmt.num(report.created || 0)],
              ['Changed', fmt.num(report.updated || 0)],
              ['The same as before', fmt.num(report.unchanged || 0)],
              ['Left out', fmt.num(report.skipped || 0)],
            ]}
          />
          {report.skipped_rows?.length > 0 && (
            <Rows items={report.skipped_rows.map((r) => ({ id: r.row, title: `Row ${r.row}`, sub: r.reason }))} />
          )}
        </Modal>
      )}
    </Panel>
  );
}
