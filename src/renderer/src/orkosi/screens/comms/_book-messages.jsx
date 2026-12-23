/**
 * _book-messages.jsx: what the clients are sent: from which number, in whose words, what did not arrive, and one text
 * to many clients.
 * Routes (`/customer-apps/:app/bookings`): GET /messages/channels, /messages/templates, /messages/undelivered,
 * PUT/DELETE /messages/templates/:kind/:channel, PUT /page, GET/POST/PATCH/DELETE /campaigns, POST /campaigns/audience,
 * /campaigns/:id/send, /campaigns/:id/cancel.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Load, Panel, Rows, Table, fmt, useLoad } from '../../kit.jsx';
import { Bin, Btn, FormModal, Two, useDo } from './_parts.jsx';
import { choices } from './_book-lib.js';

const ABOUT = {
  confirmation: 'Booked',
  reminder: 'Reminder',
  rescheduled: 'New time',
  cancelled: 'Cancelled',
  no_show: 'Did not come',
  review: 'After the visit, asking for a review',
  birthday: 'Birthday',
};
const WAY = { email: 'E-mail', sms: 'Text message', whatsapp: 'WhatsApp' };

function Numbers({ base, page, onDone }) {
  const state = useLoad(() => api.get(`${base}/messages/channels`), [base]);
  const [form, setForm] = useState(null);
  const channels = itemOf(state.data)?.channels || [];
  const sms = channels.filter((c) => c.kind === 'sms');
  const wa = channels.filter((c) => c.kind === 'whatsapp');
  const nameOf = (id) => {
    const c = channels.find((x) => x.id === id);
    return c ? c.display_name || c.number : null;
  };
  const from = (list, none) => [{ id: '', label: none }, ...list.map((c) => ({ id: c.id, label: nameOf(c.id) || 'A number' }))];
  const templates = (id) => [
    { id: '', label: 'Not sent' },
    ...(wa.find((c) => c.id === id)?.templates || []).map((t) => ({ id: t.name, label: fmt.words(t.name) })),
  ];
  return (
    <Panel flush title="Where messages leave from" hint="E-mails always leave from Orkosi with the name of the business.">
      <Load state={state}>
        {() => (
          <Rows
            items={[
              {
                id: 'sms',
                title: 'Text messages',
                sub: page.sms_channel_id
                  ? [
                      nameOf(page.sms_channel_id),
                      page.sms_confirmation && 'when booked',
                      page.sms_reminder && 'reminders',
                      channels.find((c) => c.id === page.sms_channel_id)?.blocked?.message,
                    ]
                      .filter(Boolean)
                      .join(', ')
                  : sms.length
                    ? 'Off'
                    : 'Get a number under Phone & SMS first.',
                right: (
                  <Btn disabled={!sms.length} onClick={() => setForm('sms')}>
                    Set
                  </Btn>
                ),
              },
              {
                id: 'whatsapp',
                title: 'WhatsApp',
                sub: page.whatsapp_channel_id
                  ? nameOf(page.whatsapp_channel_id)
                  : wa.length
                    ? 'Off'
                    : 'Connect a number under WhatsApp first.',
                right: (
                  <Btn disabled={!wa.length} onClick={() => setForm('whatsapp')}>
                    Set
                  </Btn>
                ),
              },
            ]}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title={WAY[form]}
          start={page}
          fields={(v) =>
            form === 'sms'
              ? [
                  { key: 'sms_channel_id', label: 'Number', type: 'select', number: true, options: from(sms, 'No text messages') },
                  v.sms_channel_id && { key: 'sms_confirmation', label: 'When somebody books', type: 'toggle' },
                  v.sms_channel_id && { key: 'sms_reminder', label: 'Reminders', type: 'toggle' },
                ]
              : [
                  { key: 'whatsapp_channel_id', label: 'Number', type: 'select', number: true, options: from(wa, 'No WhatsApp') },
                  v.whatsapp_channel_id && {
                    key: 'whatsapp_confirmation_template',
                    label: 'Template when somebody books',
                    type: 'select',
                    options: templates(v.whatsapp_channel_id),
                  },
                  v.whatsapp_channel_id && {
                    key: 'whatsapp_reminder_template',
                    label: 'Template of the reminder',
                    type: 'select',
                    options: templates(v.whatsapp_channel_id),
                  },
                ]
          }
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await api.put(`${base}/page`, v);
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

function Texts({ base }) {
  const state = useLoad(() => api.get(`${base}/messages/templates`), [base]);
  const [form, setForm] = useState(null);
  const { act, asking } = useDo(() => state.reload(true));
  const at = (t) => `${base}/messages/templates/${t.kind}/${t.channel}`;
  return (
    <Panel flush title="The words" hint="Orkosi's own, until you write yours.">
      {asking}
      <Load state={state}>
        {(body) => (
          <Rows
            items={listOf(body).map((t) => ({
              id: `${t.kind}:${t.channel}`,
              title: (
                <Two
                  title={`${ABOUT[t.kind] || fmt.words(t.kind)}, ${(WAY[t.channel] || t.channel).toLowerCase()}`}
                  sub={(t.own || t.default)?.body}
                />
              ),
              right: (
                <span className="cm-actions">
                  {t.own && <Badge tone="info">Yours</Badge>}
                  <Btn onClick={() => setForm(t)}>Edit</Btn>
                  {t.own && (
                    <Btn
                      onClick={() =>
                        act(() => api.del(at(t)), 'Back to the words of Orkosi.', {
                          title: 'Go back to the words of Orkosi?',
                          body: 'What you wrote is deleted.',
                          yes: 'Go back',
                        })
                      }
                    >
                      Reset
                    </Btn>
                  )}
                </span>
              ),
            }))}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title={ABOUT[form.kind] || fmt.words(form.kind)}
          hint={`These words are replaced by what they stand for: ${(form.placeholders || []).map((p) => (p.startsWith('{') ? p : `{${p}}`)).join(', ')}`}
          wide
          start={form.own || form.default || {}}
          fields={[
            form.channel === 'email' && { key: 'subject', label: 'Subject', max: 200 },
            { key: 'body', label: 'Message', type: 'area', rows: 7, required: true },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await api.put(at(form), v);
            state.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

function Undelivered({ base }) {
  const state = useLoad(() => api.get(`${base}/messages/undelivered`), [base]);
  const u = itemOf(state.data);
  if (!u?.total) return null;
  return (
    <Panel flush title="Did not arrive" hint={`In the last ${u.days} days.`}>
      <Rows
        items={u.reasons.map((r, n) => ({
          id: n,
          title: r.detail || 'No reason was given',
          sub: `${WAY[r.channel] || fmt.words(r.channel)}, the last one ${fmt.ago(r.last_at)}`,
          right: fmt.num(r.count),
        }))}
      />
    </Panel>
  );
}

export const Messages = ({ base, page, onDone }) => (
  <>
    <Undelivered base={base} />
    <Numbers base={base} page={page} onDone={onDone} />
    <Texts base={base} />
  </>
);

const TO = {
  all: 'Everyone who agreed',
  recent: 'Who came lately',
  lapsed: 'Who has not come for a while',
  service: 'Who had a service',
};
const SENT = {
  draft: ['Draft', 'muted'],
  queued: ['Waiting', 'info'],
  scheduled: ['Planned', 'info'],
  sending: ['Being sent', 'info'],
  sent: ['Sent', 'ok'],
  failed: ['Failed', 'bad'],
  cancelled: ['Stopped', 'warn'],
};

export function Campaigns({ base }) {
  const list = useLoad(() => api.get(`${base}/campaigns`), [base], { every: 30000 });
  const services = useLoad(() => api.get(`${base}/services`), [base]);
  const [form, setForm] = useState(null);
  const [plan, setPlan] = useState(null);
  const { act, asking, busy } = useDo(() => list.reload(true));
  const audienceOf = (c) => ({ audience: c.audience, audience_days: c.audience_days, audience_service_id: c.audience_service_id });
  // (how many people get it is asked of the server before the question is put)
  const send = async (c, scheduledAt) => {
    const out = await act(() => api.post(`${base}/campaigns/audience`, { ...audienceOf(c), body: c.body }));
    if (!out) return;
    const n = itemOf(out)?.recipients || 0;
    await act(
      () => api.post(`${base}/campaigns/${c.id}/send`, { scheduled_at: scheduledAt || null }),
      scheduledAt ? 'Planned.' : 'On its way.',
      {
        title: `Send this text to ${fmt.num(n)} ${n === 1 ? 'client' : 'clients'}?`,
        body: `${scheduledAt ? `It leaves ${fmt.time(scheduledAt)}.` : 'It leaves now.'} Every text is charged. Only clients who agreed to get offers receive it.`,
        yes: scheduledAt ? 'Plan it' : 'Send it',
      },
    );
  };
  return (
    <Panel
      flush
      title="One text to many clients"
      hint="Only who agreed to get offers and news receives it, and every text says how to stop."
      actions={
        <Btn primary icon="plus" onClick={() => setForm({})}>
          New campaign
        </Btn>
      }
    >
      {asking}
      <Load
        state={list}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="megaphone" title="No campaign yet">
            Tell your clients about an offer, or bring back who has not come for a while.
          </Empty>
        }
      >
        {(body) => (
          <Table
            label="Campaigns"
            rows={listOf(body)}
            cols={[
              { key: 'name', label: 'Campaign', render: (c) => <Two title={c.name} sub={c.body} /> },
              { key: 'to', label: 'To', render: (c) => TO[c.audience] || fmt.words(c.audience) },
              {
                key: 'state',
                label: 'State',
                render: (c) => (
                  <Two
                    title={<Badge tone={SENT[c.status]?.[1]}>{SENT[c.status]?.[0] || fmt.words(c.status)}</Badge>}
                    sub={
                      c.last_error ||
                      (c.status === 'queued' && c.scheduled_at
                        ? fmt.time(c.scheduled_at)
                        : c.recipients_total
                          ? `${fmt.num(c.sent_count)} of ${fmt.num(c.recipients_total)} sent`
                          : null)
                    }
                  />
                ),
              },
              {
                key: 'do',
                label: '',
                align: 'right',
                render: (c) => (
                  <span className="cm-actions">
                    {c.status === 'draft' && (
                      <>
                        <Btn primary disabled={busy} onClick={() => send(c)}>
                          Send
                        </Btn>
                        <Btn onClick={() => setPlan(c)}>Plan</Btn>
                        <Btn onClick={() => setForm(c)}>Edit</Btn>
                        <Bin
                          label={`Delete ${c.name}`}
                          onClick={() =>
                            act(() => api.del(`${base}/campaigns/${c.id}`), 'Deleted.', {
                              title: `Delete ${c.name}?`,
                              body: 'It was not sent to anyone.',
                              yes: 'Delete',
                              danger: true,
                            })
                          }
                        />
                      </>
                    )}
                    {['queued', 'scheduled', 'sending'].includes(c.status) && (
                      <Btn
                        danger
                        disabled={busy}
                        onClick={() =>
                          act(() => api.post(`${base}/campaigns/${c.id}/cancel`, {}), 'Stopped.', {
                            title: 'Stop this campaign?',
                            body: 'Who already got the text keeps it. Nobody else gets it.',
                            yes: 'Stop it',
                          })
                        }
                      >
                        Stop
                      </Btn>
                    )}
                  </span>
                ),
              },
            ]}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title={form.id ? 'Change the campaign' : 'New campaign'}
          hint="Nothing is sent when you save it."
          start={{ audience_days: 90, ...form }}
          fields={(v) => [
            { key: 'name', label: 'Name (only the team sees it)', required: true, max: 120 },
            { key: 'body', label: 'Text', type: 'area', rows: 4, required: true, max: 480 },
            { key: 'audience', label: 'To', type: 'select', options: Object.entries(TO).map(([id, label]) => ({ id, label })) },
            ['recent', 'lapsed'].includes(v.audience) && {
              key: 'audience_days',
              label: v.audience === 'recent' ? 'Came in the last (days)' : 'Has not come for (days)',
              type: 'number',
              min: 1,
              max: 3650,
              required: true,
            },
            v.audience === 'service' && {
              key: 'audience_service_id',
              label: 'Service',
              type: 'select',
              required: true,
              options: choices(listOf(services.data), 'Choose one'),
            },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id ? api.patch(`${base}/campaigns/${form.id}`, v) : api.post(`${base}/campaigns`, v));
            list.reload(true);
          }}
        />
      )}
      {plan && (
        <FormModal
          title="When does it leave?"
          yes="Next"
          fields={[{ key: 'at', label: 'Date and time, on this computer', type: 'datetime', required: true }]}
          onClose={() => setPlan(null)}
          onSave={(v) => void send(plan, v.at)}
        />
      )}
    </Panel>
  );
}
