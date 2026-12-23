/**
 * _prospects-people.jsx: the prospects: find, choose, look up an address, note how to reach them, add them to a
 * sequence or a by-hand plan, open one.
 * Routes (under /marketing/outbound): GET /prospects, DELETE /prospects/:id, POST /prospects/:id/enrich, GET /profiles,
 * GET /sequences, POST /sequences/:id/enroll, GET /todo-plans, POST /todo-plans/:id/prospects.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Panel, SearchBox, Table, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Pager, Pick, Tick, count } from './_parts.jsx';
import {
  SEQUENCE_STATUSES,
  STATUS_FILTERS,
  emailState,
  enrichSentence,
  enrollSentences,
  priceOf,
  prospectLine,
  prospectName,
  signalLabel,
  statusOf,
} from './_prospect-words.js';
import { startSentences } from './_byhand-words.js';
import { ProspectWindow, ReachWindow } from './_prospect-windows.jsx';

const OUT = '/marketing/outbound';
const LIMIT = 25;
const MOST = 50; // the server adds at most fifty at a time

export default function People({ slug, overview, changed, show }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [filter, setFilter] = useState({ q: '', status: '', icp_id: '', has_email: false });
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState(() => new Map());
  const [open, setOpen] = useState(null); // { prospect } | { reach } | { enroll } | { plan }
  const profiles = useLoad(() => api.get(`${OUT}/profiles`, { product_slug: slug }), [slug]);
  const list = useLoad(
    () =>
      api.get(`${OUT}/prospects`, {
        q: filter.q,
        status: filter.status,
        icp_id: filter.icp_id,
        has_email: filter.has_email ? 'true' : undefined,
        product_slug: slug,
        limit: LIMIT,
        offset,
      }),
    [slug, JSON.stringify(filter), offset],
  );
  const narrowed = Object.values(filter).some(Boolean);
  const narrow = (patch) => {
    setFilter((was) => ({ ...was, ...patch }));
    setOffset(0);
  };
  const again = () => {
    list.reload(true);
    changed();
  };
  const pick = (p, on) =>
    setPicked((was) => {
      const next = new Map(was);
      if (!on) next.delete(p.id);
      else if (next.size < MOST) next.set(p.id, p);
      return next;
    });

  const find = async (p) => {
    const price = priceOf(overview.prices, 'outbound.email_lookup');
    const yes = await confirm({
      title: `Look for the e-mail address of ${prospectName(p)}?`,
      body: `Their own site is read first, which is free.${price && overview.paid_lookup ? ` A paid lookup that finds one costs ${price}.` : ''} Nothing is sent to them.`,
      yes: 'Look for it',
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`${OUT}/prospects/${seg(p.id)}/enrich`, { paid: true }, undefined, { slow: true })));
    if (!out) return;
    toast(enrichSentence(out), out.outcome === 'found' ? 'ok' : undefined);
    again();
  };
  const remove = async (p) => {
    const yes = await confirm({
      title: `Remove ${prospectName(p)}?`,
      body: 'They leave your list and every sequence. E-mails that have not gone out are not sent.',
      yes: 'Remove prospect',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${OUT}/prospects/${seg(p.id)}`), 'Prospect removed.'))) again();
  };

  const cols = [
    {
      key: 'pick',
      label: '',
      width: 34,
      render: (p) => (
        <span role="presentation" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <Tick checked={picked.has(p.id)} label={`Choose ${prospectName(p)}`} onChange={(on) => pick(p, on)} />
        </span>
      ),
    },
    {
      key: 'name',
      label: 'Prospect',
      render: (p) => (
        <span className="em-cell">
          <span>{prospectName(p)}</span>
          <span className="muted">{prospectLine(p)}</span>
        </span>
      ),
    },
    {
      key: 'why',
      label: 'Why',
      render: (p) => (
        <span className="em-cell">
          <span>{p.latest_signal_kind ? signalLabel(p.latest_signal_kind) : p.source === 'manual' ? 'Added by hand' : ''}</span>
          <span className="muted">{p.latest_signal || p.score_reason}</span>
        </span>
      ),
    },
    {
      key: 'email',
      label: 'Address',
      render: (p) => {
        const mail = emailState(p);
        return mail.found ? <span className="em-cell">{mail.label}</span> : <span className="muted">{mail.label}</span>;
      },
    },
    { key: 'status', label: 'State', render: (p) => <Badge tone={statusOf(p.status).tone}>{statusOf(p.status).label}</Badge> },
    {
      key: 'act',
      label: '',
      width: 100,
      render: (p) => (
        <span className="row end" role="presentation" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {!emailState(p).found && (
            <button
              type="button"
              className="icon-btn"
              title="Find e-mail"
              aria-label={`Find the e-mail of ${prospectName(p)}`}
              disabled={busy}
              onClick={() => find(p)}
            >
              <Icon name="search" />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            title="How to reach them"
            aria-label={`How to reach ${prospectName(p)}`}
            onClick={() => setOpen({ reach: p })}
          >
            <Icon name="phone" />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Remove"
            aria-label={`Remove ${prospectName(p)}`}
            disabled={busy}
            onClick={() => remove(p)}
          >
            <Icon name="trash-2" />
          </button>
        </span>
      ),
    },
  ];
  const close = () => setOpen(null);
  const saved = () => {
    close();
    again();
  };
  const chosen = [...picked.values()];
  return (
    <div className="ok-stack">
      {asking}
      {open?.prospect && <ProspectWindow id={open.prospect.id} slug={slug} onClose={close} onSaved={saved} />}
      {open?.reach && <ReachWindow prospect={open.reach} onClose={close} onSaved={saved} />}
      {open?.enroll && (
        <Enroll
          people={chosen}
          slug={slug}
          price={priceOf(overview.prices, 'outbound.sequence_draft')}
          show={show}
          onClose={close}
          onDone={() => {
            setPicked(new Map());
            again();
          }}
        />
      )}
      {open?.plan && (
        <StartPlan
          body={{ prospect_ids: chosen.map((p) => p.id) }}
          who={count(chosen.length, 'prospect', 'prospects')}
          slug={slug}
          onClose={close}
          onDone={() => {
            setPicked(new Map());
            again();
          }}
        />
      )}
      <div className="em-bar">
        <SearchBox value={filter.q} onChange={(q) => narrow({ q })} placeholder="Search prospects" />
        <Pick
          name="Status"
          value={filter.status}
          onChange={(status) => narrow({ status })}
          options={[['', 'Every status'], ...STATUS_FILTERS.map((s) => [s, statusOf(s).label])]}
        />
        {listOf(profiles.data).length > 0 && (
          <Pick
            name="Profile"
            value={filter.icp_id}
            onChange={(icp_id) => narrow({ icp_id })}
            options={[['', 'Every profile'], ...listOf(profiles.data).map((p) => [p.id, p.name])]}
          />
        )}
        <Toggle label="With an address" checked={filter.has_email} onChange={(has_email) => narrow({ has_email })} />
        <button type="button" className="btn btn-sm" onClick={() => setOpen({ prospect: {} })}>
          <Icon name="plus" /> Add a prospect
        </button>
      </div>
      {picked.size > 0 && (
        <div className="em-bar" role="toolbar" aria-label="The prospects you chose">
          <strong>{picked.size} chosen</strong>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen({ enroll: true })}>
            Add to a sequence
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setOpen({ plan: true })}>
            Reach by hand
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPicked(new Map())}>
            Choose none
          </button>
        </div>
      )}
      <Panel flush label="Prospects">
        <Load
          state={list}
          isEmpty={(body) => !listOf(body).length && !narrowed && !offset}
          empty={
            <Empty
              icon="user-search"
              title="No prospects so far"
              action={
                <button type="button" className="btn btn-primary" onClick={() => show('profiles')}>
                  Say who to look for
                </button>
              }
            >
              Describe who you sell to and a search finds companies with a reason to hear from you now. You can also add someone you already
              know of.
            </Empty>
          }
        >
          {(body) => (
            <>
              <Table label="Prospects" cols={cols} rows={listOf(body)} onRow={(p) => setOpen({ prospect: p })} empty="Nobody matches." />
              <Pager offset={offset} limit={LIMIT} shown={listOf(body).length} total={totalOf(body)} onOffset={setOffset} />
            </>
          )}
        </Load>
      </Panel>
    </div>
  );
}

function Enroll({ people, slug, price, show, onClose, onDone }) {
  const { run, busy } = useAct();
  const [chosen] = useState(people); // (the list clears its choice once they are added)
  const [id, setId] = useState('');
  const [result, setResult] = useState(null);
  const sequences = useLoad(() => api.get(`${OUT}/sequences`, { product_slug: slug }), [slug]);
  const rows = listOf(sequences.data).filter((s) => s.status !== 'archived');
  const use = id || (rows.length === 1 ? String(rows[0].id) : '');
  const add = async () => {
    const out = itemOf(await run(() => api.post(`${OUT}/sequences/${seg(use)}/enroll`, { prospect_ids: chosen.map((p) => Number(p.id)) })));
    if (!out) return;
    setResult(out);
    onDone();
  };
  if (result)
    return (
      <Modal title="Added to the sequence" onClose={onClose}>
        <Note tone={result.enrolled ? 'ok' : 'warn'}>
          {enrollSentences(result, Object.fromEntries(chosen.map((p) => [p.id, prospectName(p)]))).map((line) => (
            <p key={line} className="em-sentence">
              {line}
            </p>
          ))}
        </Note>
      </Modal>
    );
  return (
    <Modal
      title={`Add ${count(chosen.length, 'prospect', 'prospects')} to a sequence`}
      hint={`Their e-mails are written within a few minutes${price ? `, ${price} for each prospect` : ''}. Nothing is sent before the sequence is started and, unless it sends without asking, before you approve each e-mail.`}
      onClose={onClose}
      onSubmit={rows.length ? add : () => show('sequences')}
      yes={rows.length ? `Add ${count(chosen.length, 'prospect', 'prospects')}` : 'Go to sequences'}
      busy={busy}
      disabled={sequences.loading || (rows.length > 0 && !use)}
    >
      <Load state={sequences}>
        {() =>
          rows.length ? (
            <Pick
              label="Sequence"
              value={use}
              onChange={setId}
              options={[
                ...(use ? [] : [['', 'Choose a sequence']]),
                ...rows.map((s) => [String(s.id), `${s.name} (${(SEQUENCE_STATUSES[s.status]?.label || s.status).toLowerCase()})`]),
              ]}
            />
          ) : (
            <p>There is no sequence to add them to. Create one first: what you offer, and a follow-up or two.</p>
          )
        }
      </Load>
    </Modal>
  );
}

/** Starts people (some, or a whole list) on a plan of things done by hand. Used by the lists too. */
export function StartPlan({ body, who, slug, onClose, onDone }) {
  const { run, busy } = useAct();
  const [id, setId] = useState('');
  const [result, setResult] = useState(null);
  const plans = useLoad(() => api.get(`${OUT}/todo-plans`, { product_slug: slug }), [slug]);
  const rows = listOf(plans.data).filter((p) => p.status === 'active');
  const use = id || (rows.length === 1 ? String(rows[0].id) : '');
  const start = async () => {
    const out = itemOf(await run(() => api.post(`${OUT}/todo-plans/${seg(use)}/prospects`, body)));
    if (!out) return;
    setResult(out);
    onDone();
  };
  return (
    <Modal
      title={result ? 'Started' : `Reach ${who} by hand`}
      hint={result ? '' : 'The plan writes a to-do for each step. You send the message or make the call yourself.'}
      onClose={onClose}
      onSubmit={result ? undefined : start}
      yes="Start"
      busy={busy}
      disabled={!use}
    >
      {result ? (
        <Note tone={result.added ? 'ok' : 'warn'}>
          {startSentences(result).map((line) => (
            <p key={line} className="em-sentence">
              {line}
            </p>
          ))}
        </Note>
      ) : (
        <Load state={plans}>
          {() =>
            rows.length ? (
              <Pick
                label="Plan"
                value={use}
                onChange={setId}
                options={[...(use ? [] : [['', 'Choose a plan']]), ...rows.map((p) => [String(p.id), p.name])]}
              />
            ) : (
              <p>There is no plan yet. Make one under To do by hand first.</p>
            )
          }
        </Load>
      )}
    </Modal>
  );
}
