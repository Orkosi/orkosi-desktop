/**
 * marketing-imessage.jsx: iMessage. The lines a business writes from (ordered, paused, given up), the test line, the
 * links people join by, and the people who said yes.
 * Routes (`/marketing/imessage`): GET /overview, POST /sandbox/contacts, DELETE /sandbox/contacts/:id, GET/POST /lines,
 * GET/PATCH /lines/:id, POST /lines/:id/pause, /resume, /check and /cancel here; the links and the people are in
 * `_im-people.jsx`.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Copy,
  Empty,
  Facts,
  Icon,
  Load,
  Modal,
  Page,
  Panel,
  Meter,
  Rows,
  Stats,
  Table,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { FormModal, More, Two, pressKey, usePages } from './_parts.jsx';
import { Audience, IMESSAGE, Links } from './_im-people.jsx';
import { audienceTiles, countWords, prettyAddress, usedOf } from './r2-msg-im.js';
import './r2-msg.css';

const LINE = {
  ordered: ['Ordered', 'info'],
  setting_up: ['Being set up', 'info'],
  live: ['Live', 'ok'],
  paused: ['Paused', 'warn'],
  blocked: ['Blocked', 'bad'],
  cancelled: ['Cancelled', 'muted'],
  failed: ['Did not work', 'bad'],
};
const State = ({ s }) => (
  <Badge tone={LINE[s]?.[1] || 'muted'} status={s}>
    {LINE[s]?.[0] || fmt.words(s)}
  </Badge>
);

/** A figure of today against its daily limit, as a meter with its words. */
function Used({ label, used, limit }) {
  const u = usedOf(used, limit);
  return (
    <div className="r2-meter" data-r2="used">
      <div className="r2-meter-head">
        <span>{label}</span>
        <strong>{u.words}</strong>
      </div>
      {u.limit !== null && <Meter value={u.used} of={u.limit || 1} tone={u.none ? 'bad' : undefined} />}
    </div>
  );
}

function Line({ id, onClose, onDone }) {
  const line = useLoad(() => api.get(`${IMESSAGE}/lines/${id}`), [id]);
  const [form, setForm] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (what, done, question) => {
    if (question && !(await confirm(question))) return;
    if (await run(() => api.post(`${IMESSAGE}/lines/${id}/${what}`), done)) {
      line.reload(true);
      onDone();
    }
  };
  return (
    <Modal title="The line" wide onClose={onClose} footer={null}>
      {asking}
      <Load state={line}>
        {(body) => {
          const l = itemOf(body);
          const can = l.can || {};
          return (
            <div className="ok-stack">
              <Facts
                items={[
                  ['Name', l.name],
                  ['Number', l.number ? prettyAddress(l.number) : 'Not given yet'],
                  ['Account ID', l.account_id],
                  ['State', <State key="s" s={l.status} />],
                  ['Why', l.status_reason],
                  ['Cost', l.monthly_cents ? `${fmt.money(Number(l.monthly_cents))} a month` : null],
                  ['Renews', fmt.date(l.renews_at)],
                  ['People', countWords(l.audience)],
                  ['Links', countWords(l.links)],
                  ['You can answer', l.limits?.reply_window_hours && `for ${l.limits.reply_window_hours} hours after they write`],
                ]}
              />
              {l.limits && (
                <div className="r2-meters" aria-label="Use today">
                  <Used label="First messages today" used={l.limits.first_messages_today} limit={l.limits.daily_first_messages} />
                  <Used label="Follow-ups today" used={l.limits.follow_ups_today} limit={l.limits.daily_follow_ups} />
                </div>
              )}
              <div className="row end ok-modal-foot">
                <button type="button" className="btn btn-ghost" onClick={onClose}>
                  Close
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setForm(true)}>
                  Rename
                </button>
                {can.check && (
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act('check', 'Checked.')}>
                    Check now
                  </button>
                )}
                {can.pause && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      act('pause', 'The line is paused.', {
                        title: 'Pause this line?',
                        body: 'Nothing is sent from it until you resume it. The monthly cost goes on.',
                        yes: 'Pause it',
                      })
                    }
                  >
                    Pause
                  </button>
                )}
                {can.resume && (
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act('resume', 'The line is on again.')}>
                    Resume
                  </button>
                )}
                {can.cancel && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={busy}
                    onClick={() =>
                      act('cancel', 'The line is cancelled.', {
                        title: `Cancel ${l.name}?`,
                        body: 'The number is given back and its links stop working. You cannot get the same number again.',
                        yes: 'Cancel the line',
                        danger: true,
                      })
                    }
                  >
                    Cancel the line
                  </button>
                )}
              </div>
              {form && (
                <FormModal
                  title="Rename the line"
                  start={{ display_name: l.name }}
                  fields={[{ key: 'display_name', label: 'Name people see', required: true, max: 60 }]}
                  onClose={() => setForm(false)}
                  onSave={async (v) => {
                    await api.patch(`${IMESSAGE}/lines/${id}`, v);
                    line.reload(true);
                    onDone();
                  }}
                />
              )}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

function Order({ order, onClose, onDone }) {
  const { product } = useOrkosi();
  const [key] = useState(pressKey);
  const today = order.today_cents ?? Number(order.monthly_cents || 0) + Number(order.setup_cents || 0);
  return (
    <FormModal
      title="Order a line of your own"
      hint={`${fmt.money(order.monthly_cents)} a month. ${fmt.money(today)} is taken from your credits today.`}
      yes={`Order it for ${fmt.money(today)}`}
      fields={[{ key: 'display_name', label: 'Name people see', required: true, max: 60, hint: 'Usually the name of your business.' }]}
      start={{ display_name: product.name }}
      onClose={onClose}
      onSave={async (v) => {
        await api.post(`${IMESSAGE}/lines`, {
          ...v,
          product_slug: product.slug,
          expected_monthly_cents: order.monthly_cents,
          idempotency_key: key,
        });
        onDone();
      }}
    />
  );
}

function TestLine({ sandbox, onDone }) {
  const [form, setForm] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run } = useAct();
  const contacts = sandbox.contacts || [];
  return (
    <Panel
      title="Test line"
      hint="Try iMessage with your own phone before you order a line."
      flush={contacts.length > 0}
      actions={
        <button type="button" className="btn btn-sm" disabled={contacts.length >= sandbox.max_contacts} onClick={() => setForm(true)}>
          <Icon name="plus" /> Add a phone
        </button>
      }
    >
      {asking}
      <div className="cm-rule">
        <div className="ok-row-words">
          <strong>
            Send {sandbox.join_code} to {sandbox.number}
          </strong>
          <span className="muted">
            Add the phone here first, then write that code from it in Messages. You can write to it for {sandbox.window_hours} hours after
            each message.
          </span>
        </div>
        <Copy text={sandbox.join_code || ''} label="Copy the code" />
      </div>
      <Rows
        empty={`No phone added yet. You can add ${sandbox.max_contacts}.`}
        items={contacts.map((c) => ({
          id: c.id,
          title: c.address,
          sub: c.window_open
            ? `You can write to it until ${fmt.time(c.window_closes_at)}`
            : c.joined
              ? 'Waiting for it to write again'
              : 'Has not sent the code yet',
          right: (
            <span className="cm-actions">
              <Badge tone={c.joined ? 'ok' : 'warn'}>{c.joined ? 'Joined' : 'Waiting'}</Badge>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${c.address}`}
                onClick={async () =>
                  (await confirm({ title: `Remove ${c.address}?`, body: 'It leaves the test line.', yes: 'Remove', danger: true })) &&
                  (await run(() => api.del(`${IMESSAGE}/sandbox/contacts/${c.id}`), 'Removed.')) &&
                  onDone()
                }
              >
                <Icon name="trash-2" />
              </button>
            </span>
          ),
        }))}
      />
      {form && (
        <FormModal
          title="Add a phone to the test line"
          yes="Add"
          fields={[{ key: 'address', label: 'Phone number or Apple e-mail', required: true, placeholder: '+351 912 000 000' }]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.post(`${IMESSAGE}/sandbox/contacts`, v);
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

export default function MarketingIMessage() {
  const { params, go } = useOrkosi();
  const [tab, setTab] = useState(params?.tab || 'overview');
  const [open, setOpen] = useState(null);
  const [ordering, setOrdering] = useState(false);
  const overview = useLoad(() => api.get(`${IMESSAGE}/overview`), [], { every: 30000 });
  const lines = usePages((page) => api.get(`${IMESSAGE}/lines`, page), [], { every: 30000 });
  const again = () => {
    overview.reload(true);
    lines.reload(true);
  };
  const o = itemOf(overview.data) || {};
  const soon = o.channel?.state === 'soon';
  const canOrder = !soon && o.order?.available && (o.order.lines_held || 0) < (o.order.max_lines ?? 1);
  return (
    <Page
      actions={
        <>
          <button type="button" className="btn btn-sm" onClick={() => go('marketing-inbox')}>
            Open the inbox
          </button>
          {canOrder && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setOrdering(true)}>
              <Icon name="plus" /> Order a line
            </button>
          )}
        </>
      }
    >
      <Tabs
        label="iMessage"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'links', label: 'Links' },
          { id: 'audience', label: 'Audience' },
        ]}
      />
      {tab === 'overview' && (
        <Load state={overview}>
          {() => (
            <>
              {soon && <p className="cm-note">{o.channel.reason || 'iMessage is not open yet.'}</p>}
              <Stats items={audienceTiles(o.audience)} />
              <Panel title="Your lines" hint="A number of your own that writes in Messages with your name." flush>
                <Load
                  state={lines}
                  isEmpty={() => !lines.rows.length}
                  empty={
                    <Empty icon="smartphone" title="No line yet">
                      {soon ? 'You can order one as soon as iMessage opens.' : 'Try the test line first, then order a line of your own.'}
                    </Empty>
                  }
                >
                  {() => (
                    <>
                      <Table
                        label="iMessage lines"
                        rows={lines.rows}
                        onRow={(l) => setOpen(l.id)}
                        cols={[
                          { key: 'name', label: 'Sender', render: (l) => <Two title={l.name} sub={l.account_id} /> },
                          {
                            key: 'number',
                            label: 'Number',
                            render: (l) =>
                              l.number ? (
                                <span className="mono">{prettyAddress(l.number)}</span>
                              ) : (
                                <span className="muted">No number yet</span>
                              ),
                          },
                          {
                            key: 'status',
                            label: 'Status',
                            render: (l) => (
                              <span className="r2-state">
                                <State s={l.status} />
                                {(l.status_reason || l.past_due_since) && (
                                  <span className="r2-blocker">
                                    {[l.status_reason, l.past_due_since && 'Payment is late'].filter(Boolean).join(' · ')}
                                  </span>
                                )}
                              </span>
                            ),
                          },
                          {
                            key: 'link',
                            label: 'Opt-in link',
                            render: (l) =>
                              l.opt_in_link?.url ? (
                                <span onClick={(e) => e.stopPropagation()} role="presentation">
                                  <Copy text={l.opt_in_link.url} label="Copy the link" />
                                </span>
                              ) : null,
                          },
                          {
                            key: 'price',
                            label: 'Price',
                            align: 'right',
                            render: (l) =>
                              l.status === 'cancelled' || !l.monthly_cents ? '' : `${fmt.money(Number(l.monthly_cents))} a month`,
                          },
                        ]}
                      />
                      <More list={lines} />
                      <p className="r2-foot muted">
                        {(() => {
                          const held = lines.rows.filter((l) => l.status !== 'cancelled').length;
                          return `${held} ${held === 1 ? 'line' : 'lines'} of your own`;
                        })()}
                      </p>
                    </>
                  )}
                </Load>
              </Panel>
              {o.sandbox?.available && <TestLine sandbox={o.sandbox} onDone={again} />}
            </>
          )}
        </Load>
      )}
      {tab === 'links' && (
        <Load state={lines}>{() => <Links lines={lines.rows.filter((l) => !['cancelled', 'failed'].includes(l.status))} />}</Load>
      )}
      {tab === 'audience' && <Audience />}
      {open && <Line id={open} onClose={() => setOpen(null)} onDone={again} />}
      {ordering && <Order order={o.order} onClose={() => setOrdering(false)} onDone={again} />}
    </Page>
  );
}
