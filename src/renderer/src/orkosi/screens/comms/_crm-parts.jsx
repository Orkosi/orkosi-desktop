/**
 * _crm-parts.jsx: the blocks of a record of the CRM: what to do about it, who it is linked to, times to meet, and
 * everything that happened.
 * Routes (`/customer-apps/:app/crm`): GET /timeline, POST /activities, DELETE /activities/:id, GET/POST /commitments,
 * PATCH/DELETE /commitments/:id, POST /relationships, DELETE /relationships/:id, GET/POST /meetings/offer.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Copy, Icon, Load, Panel, Rows, Skeleton, fmt, useAct, useLoad } from '../../kit.jsx';
import { FormModal, Pick, dayOf } from './_parts.jsx';
import { dueOf, recordKey } from './_crm-forms.jsx';

const ICON = { note: 'sticky-note', call: 'phone', email: 'mail', meeting: 'calendar', chat: 'message-square', booking: 'calendar-check' };
const LINK = { works_at: 'works at', referred: 'referred', parent_of: 'is the parent of', knows: 'knows' };
const SOURCES = {
  crm: 'the CRM',
  mailbox: 'the mailbox',
  inbox: 'the inbox',
  chats: 'chats',
  campaigns: 'campaigns',
  bookings: 'bookings',
};
/** The badge of a timeline entry: where it lives (the website's sourceName). */
const WHERE = { crm: 'Logged here', mailbox: 'E-mail', inbox: 'Inbox', chats: 'Site chat', campaigns: 'Campaign', bookings: 'Appointment' };
/** Who and with whom, under an entry: the one who logged it here, or the person the conversation was with. */
const byline = (e) => {
  const who = e.source === 'crm' ? e.actor?.name || (e.actor?.kind === 'agent' ? 'The assistant' : '') : '';
  const about = e.person?.name || e.person?.email || '';
  return [who, about && e.source !== 'crm' ? `with ${about}` : ''].filter(Boolean).join(' · ');
};

export function FollowUps({ base, record, onChanged }) {
  const list = useLoad(() => api.get(`${base}/commitments`, { ...recordKey(record), limit: 50 }), [base, record.type, record.id]);
  const [form, setForm] = useState(null);
  const { run, busy } = useAct();
  const act = async (work, done) => {
    if (await run(work, done)) {
      list.reload(true);
      onChanged();
    }
  };
  return (
    <Panel
      flush
      title="Follow-ups"
      hint="What you said you would do, and by when."
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setForm({ due_on: dayOf() })}>
          <Icon name="plus" /> Add
        </button>
      }
    >
      <Load state={list} skeleton={<Skeleton rows={2} cols={3} />}>
        {(body) => (
          <Rows
            empty="Nothing to follow up."
            items={listOf(body).map((c) => ({
              id: c.id,
              title: c.title,
              sub: c.owner?.name,
              right: (
                <>
                  <Badge tone={dueOf(c)[1]}>{dueOf(c)[0]}</Badge>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => act(() => api.patch(`${base}/commitments/${c.id}`, { status: c.status === 'done' ? 'open' : 'done' }))}
                  >
                    {c.status === 'done' ? 'Reopen' : 'Done'}
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Change ${c.title}`} onClick={() => setForm(c)}>
                    <Icon name="pencil" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete ${c.title}`}
                    disabled={busy}
                    onClick={() => act(() => api.del(`${base}/commitments/${c.id}`), 'Follow-up removed.')}
                  >
                    <Icon name="trash-2" />
                  </button>
                </>
              ),
            }))}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title={form.id ? 'Change the follow-up' : 'New follow-up'}
          start={form}
          fields={[
            { key: 'title', label: 'What to do', required: true, max: 600, placeholder: 'Send the price for 40 people' },
            { key: 'due_on', label: 'By', type: 'date', required: true },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id
              ? api.patch(`${base}/commitments/${form.id}`, v)
              : api.post(`${base}/commitments`, { ...recordKey(record), ...v }));
            list.reload(true);
            onChanged();
          }}
        />
      )}
    </Panel>
  );
}

export function Timeline({ base, record }) {
  const list = useLoad(() => api.get(`${base}/timeline`, { ...recordKey(record), limit: 50 }), [base, record.type, record.id]);
  const [kind, setKind] = useState('note');
  const [text, setText] = useState('');
  const { run, busy } = useAct();
  const log = async (e) => {
    e.preventDefault();
    if (await run(() => api.post(`${base}/activities`, { ...recordKey(record), kind, body: text.trim() }), 'Written on the timeline.')) {
      setText('');
      list.reload(true);
    }
  };
  return (
    <Panel title="Timeline" hint="What was logged here and the conversations you already have.">
      <form className="ok-stack" onSubmit={log}>
        <textarea
          className="textarea input"
          rows={2}
          aria-label="What happened"
          placeholder="What happened?"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="cm-filters">
          <Pick
            label="Kind"
            value={kind}
            onChange={setKind}
            options={[
              { id: 'note', label: 'Note' },
              { id: 'call', label: 'Call' },
              { id: 'email', label: 'E-mail' },
              { id: 'meeting', label: 'Meeting' },
            ]}
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !text.trim()}>
            Log it
          </button>
        </div>
        <Load state={list} skeleton={<Skeleton rows={4} cols={3} />}>
          {(body) => {
            const failed = Object.entries(body.meta?.sources || {}).filter(([, v]) => v === 'failed');
            return (
              <>
                <Rows
                  empty="Nothing happened yet."
                  items={listOf(body).map((e, n) => ({
                    id: `${e.source}${e.kind}${e.at}${n}`,
                    icon: ICON[e.kind] || 'circle-dot',
                    title: (
                      <>
                        <Badge tone={e.source === 'crm' ? 'info' : 'muted'} status={e.source}>
                          {WHERE[e.source] || 'Elsewhere'}
                        </Badge>{' '}
                        {e.title}
                      </>
                    ),
                    sub: [e.detail, byline(e)].filter(Boolean).join(' · '),
                    right: (
                      <>
                        {fmt.time(e.at)}
                        {e.activity_id && (
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Delete ${e.title}`}
                            disabled={busy}
                            onClick={async () =>
                              (await run(() => api.del(`${base}/activities/${e.activity_id}`), 'Removed.')) && list.reload(true)
                            }
                          >
                            <Icon name="trash-2" />
                          </button>
                        )}
                      </>
                    ),
                  }))}
                />
                {failed.length > 0 && (
                  <p className="cm-note is-warn">
                    Could not be read just now: {failed.map(([k]) => SOURCES[k] || fmt.words(k)).join(', ')}.
                  </p>
                )}
              </>
            );
          }}
        </Load>
      </form>
    </Panel>
  );
}

export function Meeting({ base, record }) {
  const [offer, setOffer] = useState(null);
  const { run, busy } = useAct();
  return (
    <Panel title="Times to meet" hint="Free times of your booking page. They are offered, not reserved.">
      <div className="ok-stack">
        {offer && !offer.available && <p className="muted">{offer.message}</p>}
        {offer?.available && (
          <>
            <p className="muted">
              {offer.service?.name} ({offer.service?.duration_minutes} min), times in {offer.timezone}. {offer.message}
            </p>
            <div className="cm-checks">
              {offer.times.map((t) => (
                <span key={t.starts_at} className="chip">
                  {fmt.date(t.date)} at {t.time}
                </span>
              ))}
            </div>
          </>
        )}
        <div className="cm-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={async () => {
              const out = await run(() => api.get(`${base}/meetings/offer`, recordKey(record)));
              if (out) setOffer(itemOf(out));
            }}
          >
            {offer ? 'Look again' : 'Find times to meet'}
          </button>
          {offer?.available && (
            <>
              {offer.booking_url && <Copy text={offer.booking_url} label="Copy the booking link" />}
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => run(() => api.post(`${base}/meetings/offer`, recordKey(record)), 'Written on the timeline.')}
              >
                Write it on the timeline
              </button>
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

export function Links({ base, row, record, onOpen, reload }) {
  const people = useLoad(
    () => api.get(`${base}/${record.type === 'account' ? 'people' : 'accounts'}`, { limit: 100 }),
    [base, record.type],
  );
  const { run, busy } = useAct();
  const links = row.relationships || [];
  const add = async (id) => {
    const body =
      record.type === 'account'
        ? { kind: 'works_at', from_id: Number(id), to_id: row.id }
        : { kind: 'works_at', from_id: Number(record.id), to_id: Number(id) };
    if (await run(() => api.post(`${base}/relationships`, body), 'Linked.')) reload();
  };
  const other = (l) => (l.from.type === record.type && l.from.id === Number(record.id) ? l.to : l.from);
  return (
    <Panel
      flush
      title={record.type === 'account' ? 'People' : 'Links'}
      actions={
        <Pick
          label={record.type === 'account' ? 'Add a person who works here' : 'Add where they work'}
          value=""
          disabled={busy}
          onChange={(v) => v && add(v)}
          options={[
            { id: '', label: record.type === 'account' ? 'Add a person' : 'Add where they work' },
            ...listOf(people.data).map((p) => ({ id: String(p.contact_id ?? p.id), label: p.name || p.email })),
          ]}
        />
      }
    >
      <Rows
        empty="Nobody is linked yet."
        items={links.map((l) => ({
          id: l.id,
          icon: other(l).type === 'account' ? 'building-2' : 'user',
          title: (
            <button type="button" className="cm-link" onClick={() => onOpen({ type: other(l).type, id: other(l).id })}>
              {other(l).label}
            </button>
          ),
          sub: `${l.from.label} ${LINK[l.kind] || fmt.words(l.kind).toLowerCase()} ${l.to.label}`,
          right: (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={async () => (await run(() => api.del(`${base}/relationships/${l.id}`), 'Unlinked.')) && reload()}
            >
              Unlink
            </button>
          ),
        }))}
      />
    </Panel>
  );
}
