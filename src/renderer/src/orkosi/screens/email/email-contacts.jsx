/**
 * E-mail › Contacts: the people a campaign can reach. Find, filter, add, import, check the addresses, sort into
 * lists, ask for consent, save as a file, delete.
 * Routes: GET/POST /email-marketing/contacts, GET /email-marketing/contacts/export, GET /email-marketing/lists, POST /email-marketing/lists/:id/members,
 * GET/POST /email-marketing/contacts/check, GET/PUT /email-marketing/people/settings, POST /email-marketing/people/optin,
 * DELETE /email-marketing/contacts/:id; one contact in _contact-detail.jsx, the forms in _contact-forms.jsx.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, SearchBox, Skeleton, Table, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Pager, Pick, Tick, count, useHub } from './_parts.jsx';
import { CHECKS, CONTACT_STATUS } from './_words.js';
import { ContactForm, ImportForm, ListsWindow } from './_contact-forms.jsx';
import ContactDetail from './_contact-detail.jsx';
import { listChip } from './r2-mail-model.js';
import './r2-mail.css';

const LIMIT = 50;
const WATCH_MS = 3000; // how often the counts are read again while the server checks on its own
const WATCH_ROUNDS = 80; // four minutes: the time the server gives one run
/** The figures of the check, each one a way to narrow the table to those addresses (website ContactCheckCard). */
const CHECK_TILES = [
  ['valid', 'Deliverable', 'ok'],
  ['risky', 'Risky', 'warn'],
  ['invalid', 'Undeliverable', 'bad'],
  ['unchecked', 'Not checked yet', null],
];

export default function EmailContacts() {
  const { product, params, toast } = useOrkosi();
  const { hub } = useHub();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [filter, setFilter] = useState({ q: '', status: '', check: '', list_id: '' });
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState(() => new Map());
  const [window_, setWindow] = useState(params.open === 'import' ? 'import' : null);
  const [opened, setOpened] = useState(null);
  const [checking, setChecking] = useState(null);
  const [watching, setWatching] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => (alive.current = false), []);

  const scope = { product_slug: product?.slug };
  const query = { ...scope, ...filter };
  const contacts = useLoad(
    () => api.get('/email-marketing/contacts', { ...query, limit: LIMIT, offset }),
    [product?.slug, JSON.stringify(filter), offset],
  );
  const lists = useLoad(() => api.get('/email-marketing/lists'), [product?.slug]);
  const check = useLoad(() => api.get('/email-marketing/contacts/check', scope), [product?.slug]);
  const people = useLoad(() => api.get('/email-marketing/people/settings', scope), [product?.slug]);
  const groups = listOf(lists.data);
  const rows = listOf(contacts.data);
  const collecting = itemOf(people.data);
  const optin = collecting?.optin;
  const collect = async (on) => {
    const said = on ? 'New people are added to your contacts.' : 'Automatic collection is off.';
    if (await run(() => api.put('/email-marketing/people/settings', { auto_collect: on }, scope), said)) people.reload(true);
  };
  const narrowed = Object.values(filter).some(Boolean);

  const narrow = (patch) => {
    setFilter((was) => ({ ...was, ...patch }));
    setOffset(0);
    setPicked(new Map());
  };
  const again = () => {
    contacts.reload(true);
    lists.reload(true);
    check.reload(true);
  };
  const pick = (row, on) =>
    setPicked((was) => {
      const next = new Map(was);
      if (on) next.set(row.id, row);
      else next.delete(row.id);
      return next;
    });

  const checkAll = () =>
    run(async () => {
      let left = Infinity;
      // (the server checks a batch at a time and says how many are left)
      for (let turn = 0; turn < 200 && left > 0; turn += 1) {
        const out = itemOf(await api.post('/email-marketing/contacts/check', {}, scope));
        if (!out?.checked || out.remaining >= left) break;
        left = out.remaining;
        setChecking(left);
      }
      setChecking(null);
      again();
    }, 'The addresses were checked.').finally(() => setChecking(null));

  /** After an import the server checks the new addresses by itself: the counts are read again until nothing waits. */
  const watch = async () => {
    if (watching) return;
    setWatching(true);
    try {
      for (let round = 0; round < WATCH_ROUNDS && alive.current; round += 1) {
        await new Promise((resolve) => setTimeout(resolve, WATCH_MS));
        const next = itemOf(await api.get('/email-marketing/contacts/check', scope));
        if (!next?.waiting) break;
      }
    } catch {
      /* the table and the card still read again below */
    }
    if (alive.current) {
      setWatching(false);
      again();
    }
  };

  /** One row's status changed by hand: unsubscribed, or deleted after a question. */
  const unsubscribe = (row) =>
    run(async () => {
      await api.patch(`/email-marketing/contacts/${seg(row.id)}`, { status: 'unsubscribed' });
      again();
    }, `${row.email} unsubscribed.`);
  const removeOne = async (row) => {
    const yes = await confirm({
      title: 'Delete this contact?',
      body: `${row.email} is deleted from your contacts. This cannot be undone.`,
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/email-marketing/contacts/${seg(row.id)}`), 'Contact deleted.'))) again();
  };

  /** The people the filters show, as the server's own CSV file. */
  const exportAll = async () => {
    const out = await run(() => api.save('/email-marketing/contacts/export', query, 'contacts.csv'));
    if (out?.saved) toast('The contacts are saved as a CSV file.', 'ok');
  };

  const addToList = (id) =>
    run(async () => {
      const ids = [...picked.keys()];
      // (the route takes a hundred people at a time)
      for (let at = 0; at < ids.length; at += 100)
        await api.post(`/email-marketing/lists/${seg(id)}/members`, { contact_ids: ids.slice(at, at + 100) });
      setPicked(new Map());
      again();
    }, 'Added to the list.');

  const removePicked = async () => {
    const people_ = count(picked.size, 'contact', 'contacts');
    const yes = await confirm({
      title: `Delete ${people_}?`,
      body: `${people_} will be deleted. This cannot be undone.`,
      yes: 'Delete',
      danger: true,
    });
    if (!yes) return;
    await run(async () => {
      for (const id of picked.keys()) await api.del(`/email-marketing/contacts/${seg(id)}`);
    }, `${people_} deleted.`);
    setPicked(new Map());
    again();
  };

  const askConsent = async () => {
    const most = Number(optin?.max_per_request || 0);
    if (most && picked.size > most) {
      toast(`At most ${most} people can be asked at once.`);
      return;
    }
    const yes = await confirm({
      title: `Ask ${count(picked.size, 'person', 'people')} for their consent?`,
      body: `One e-mail goes to each of them, asking whether they want to hear from ${product?.name}. Each e-mail costs credits. Nobody is subscribed until they say yes.`,
      yes: 'Send the request',
    });
    if (!yes) return;
    const out = itemOf(
      await run(() => api.post('/email-marketing/people/optin', { contact_ids: [...picked.keys()], ...(hub ? { app_id: hub } : {}) })),
    );
    if (!out) return;
    const left = out.skipped?.length ? ` ${count(out.skipped.length, 'person was', 'people were')} left out.` : '';
    toast(`${count(out.sent, 'request', 'requests')} sent.${left}`, 'ok');
    setPicked(new Map());
    again();
  };

  if (opened)
    return (
      <ContactDetail
        id={opened}
        lists={groups}
        onBack={() => {
          setOpened(null);
          again();
        }}
      />
    );

  const summary = itemOf(check.data);
  const shownPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const cols = [
    {
      key: 'pick',
      label: '',
      width: 34,
      render: (row) => (
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} role="presentation">
          <Tick checked={picked.has(row.id)} label={`Choose ${row.email}`} onChange={(on) => pick(row, on)} />
        </span>
      ),
    },
    {
      key: 'email',
      label: 'Contact',
      render: (row) => (
        <span className="em-cell">
          <span>{row.email}</span>
          <span className="muted">{[row.first_name, row.last_name].filter(Boolean).join(' ') || row.company || ''}</span>
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        const [words, tone] = CONTACT_STATUS[row.status] || [fmt.words(row.status)];
        return <Badge tone={tone}>{words}</Badge>;
      },
    },
    {
      key: 'check_status',
      label: 'Address',
      render: (row) => {
        const [words, tone] = CHECKS[row.check_status || 'unchecked'] || CHECKS.unchecked;
        return <Badge tone={tone}>{words}</Badge>;
      },
    },
    {
      key: 'lists',
      label: 'Lists',
      render: (row) =>
        (row.list_ids || [])
          .map((id) => groups.find((g) => String(g.id) === String(id))?.name)
          .filter(Boolean)
          .join(', '),
    },
    { key: 'tags', label: 'Tags', render: (row) => (row.tags || []).join(', ') || '—' },
    { key: 'created_at', label: 'Added', render: (row) => fmt.date(row.created_at) },
    { key: 'last_open_at', label: 'Last open', render: (row) => fmt.date(row.last_open_at) || '—' },
    {
      key: 'act',
      label: '',
      width: 72,
      render: (row) => (
        <span className="row" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} role="presentation">
          {row.status === 'subscribed' ? (
            <button
              type="button"
              className="icon-btn"
              aria-label={`Unsubscribe ${row.email}`}
              title="Unsubscribe"
              disabled={busy}
              onClick={() => unsubscribe(row)}
            >
              <Icon name="user-minus" />
            </button>
          ) : (
            <span className="ok-slot" />
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label={`Delete ${row.email}`}
            title="Delete"
            disabled={busy}
            onClick={() => removeOne(row)}
          >
            <Icon name="trash-2" />
          </button>
        </span>
      ),
    },
  ];

  return (
    <Page
      actions={
        <>
          <button type="button" className="btn" onClick={() => setWindow('lists')}>
            <Icon name="list" /> Lists
          </button>
          <button type="button" className="btn" onClick={() => setWindow('import')}>
            <Icon name="upload" /> Import
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setWindow('new')}>
            <Icon name="user-plus" /> Add contact
          </button>
        </>
      }
    >
      {asking}
      {window_ === 'new' && <ContactForm lists={groups} onClose={() => setWindow(null)} onSaved={again} />}
      {window_ === 'import' && (
        <ImportForm
          lists={groups}
          onClose={() => setWindow(null)}
          onDone={() => {
            again();
            watch(); // the server checks the new addresses behind the answer: the figures follow it
          }}
        />
      )}
      {window_ === 'lists' && <ListsWindow lists={groups} onClose={() => setWindow(null)} onChanged={again} />}
      <div className="ok-stack">
        {summary && Number(summary.total) > 0 && (
          <Panel
            title="Can the addresses be reached?"
            hint={`Checking costs nothing and sends no e-mail. An address that cannot be reached is left out of a campaign. Press a figure to see those addresses.${
              watching && summary.waiting ? ` ${fmt.num(summary.waiting)} are being checked right now.` : ''
            }`}
            actions={
              <button type="button" className="btn btn-sm" disabled={busy || watching || !summary.waiting} onClick={checkAll}>
                <Icon name="search-check" />
                {checking !== null
                  ? `${checking.toLocaleString()} left`
                  : summary.waiting
                    ? `Check ${count(summary.waiting, 'address', 'addresses')}`
                    : 'Every address is checked'}
              </button>
            }
          >
            <div className="ok-stats rm-stats-press" role="group" aria-label="Narrow the contacts by their address">
              {CHECK_TILES.map(([key, label, tone]) => {
                const value = key === 'unchecked' ? summary.waiting : summary[key];
                const on = filter.check === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`ok-stat ${on ? 'is-on' : ''}`}
                    aria-pressed={on}
                    onClick={() => narrow({ check: on ? '' : key })}
                  >
                    <span className="ok-stat-label">{label}</span>
                    <strong className={tone && value ? `is-${tone}` : ''}>{fmt.num(value || 0)}</strong>
                    <span className="muted">{on ? 'Shown below' : key === 'unchecked' ? 'Checked by itself' : 'Press to show'}</span>
                  </button>
                );
              })}
            </div>
          </Panel>
        )}
        {collecting && (
          <Panel label="New people">
            <Toggle
              label="Add new people to your contacts automatically"
              hint={[
                'Someone who sends a contact form message, leaves their e-mail in the chat, signs up or pays is added here as Not subscribed. Campaigns never reach them until they agree.',
                collecting.platform_collects === false &&
                  'Automatic collection is paused on the platform right now. Your choice is kept for when it resumes.',
                !collecting.can_manage && 'Only workspace admins can change this.',
              ]
                .filter(Boolean)
                .join(' ')}
              checked={collecting.auto_collect}
              disabled={busy || !collecting.can_manage}
              onChange={collect}
            />
          </Panel>
        )}
        <div className="em-bar">
          <SearchBox value={filter.q} onChange={(q) => narrow({ q })} placeholder="Search by name, address or company" />
          <Pick
            name="Status"
            value={filter.status}
            onChange={(status) => narrow({ status })}
            options={[['', 'Every status'], ...Object.entries(CONTACT_STATUS).map(([id, [words]]) => [id, words])]}
          />
          <Pick
            name="Address"
            value={filter.check}
            onChange={(value) => narrow({ check: value })}
            options={[['', 'Every address'], ...Object.entries(CHECKS).map(([id, [words]]) => [id, words])]}
          />
          <Pick
            name="List"
            value={filter.list_id}
            onChange={(list_id) => narrow({ list_id })}
            options={[['', 'Every list'], ...groups.map((g) => [g.id, g.name])]}
          />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={exportAll}>
            <Icon name="download" /> Export
          </button>
        </div>
        {groups.length > 0 && (
          <div className="rm-chips" role="group" aria-label="Your lists">
            {groups.map((g) => {
              const on = String(filter.list_id) === String(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`rm-chip ${on ? 'is-on' : ''}`}
                  aria-pressed={on}
                  title={`${g.subscribed_count ?? 0} subscribed of ${g.member_count ?? 0} members`}
                  onClick={() => narrow({ list_id: on ? '' : String(g.id) })}
                >
                  {g.name} <span className="num">{listChip(g)}</span>
                </button>
              );
            })}
          </div>
        )}
        {picked.size > 0 && (
          <div className="em-bar" role="toolbar" aria-label="The contacts you chose">
            <strong>{picked.size} chosen</strong>
            <Pick
              name="Add to a list"
              value=""
              disabled={busy}
              onChange={(id) => id && addToList(id)}
              options={[['', 'Add to a list'], ...groups.map((g) => [g.id, g.name])]}
            />
            {optin?.enabled && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={askConsent}>
                <Icon name="mail-check" /> Ask for consent
              </button>
            )}
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={removePicked}>
              <Icon name="trash-2" /> Delete
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPicked(new Map())}>
              Choose none
            </button>
          </div>
        )}
        <Panel flush label="Contacts">
          <Load
            state={contacts}
            skeleton={<Skeleton rows={5} cols={6} />}
            isEmpty={(body) => !listOf(body).length && !narrowed && !offset}
            empty={
              <Empty
                icon="users"
                title="No contacts yet"
                action={
                  <button type="button" className="btn btn-primary" onClick={() => setWindow('import')}>
                    Import contacts
                  </button>
                }
              >
                Import the people who agreed to hear from you, or add them one by one.
              </Empty>
            }
          >
            {(body) => (
              <>
                <Table label="Contacts" cols={cols} rows={rows} onRow={(row) => setOpened(row.id)} empty="Nobody matches these filters." />
                <div className="row between em-foot">
                  <Tick
                    checked={shownPicked}
                    onChange={(on) => rows.forEach((r) => pick(r, on))}
                    disabled={!rows.length}
                  >{`Choose the ${rows.length} shown`}</Tick>
                  <Pager offset={offset} limit={LIMIT} shown={rows.length} total={totalOf(body)} onOffset={setOffset} />
                </div>
              </>
            )}
          </Load>
        </Panel>
      </div>
    </Page>
  );
}
