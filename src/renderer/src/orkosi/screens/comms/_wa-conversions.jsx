/**
 * _wa-conversions.jsx: telling Meta which WhatsApp conversations became a lead or a sale, so its ads can be measured:
 * the dataset, what was sent, the rules that send by themselves, sending one by hand.
 * Routes (`/marketing/whatsapp/conversions`): GET /options, /summary and /conversations, GET/POST/PATCH/DELETE /dataset,
 * GET/POST /events, POST /events/:id/retry, GET/POST /rules, PATCH/DELETE /rules/:id; GET /marketing/whatsapp/flows.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Facts, Load, Panel, Stats, Table, Toggle, fmt, useLoad } from '../../kit.jsx';
import { Bin, Btn, FormModal, More, Pick, Two, pressKey, useDo, usePages } from './_parts.jsx';
import { WHATSAPP } from './_wa-senders.jsx';

const BASE = `${WHATSAPP}/conversions`;
const SENT = { queued: ['Waiting', 'info'], sent: ['Sent', 'ok'], refused: ['Refused', 'bad'] };
/** The amounts of this service are whole units and not cents. */
const amount = (e) => (e.value === null || e.value === undefined ? '' : fmt.money(Math.round(e.value * 100), e.currency));
const moneyFields = (options, v) =>
  options.events.find((e) => e.name === v.event_name)?.money
    ? [
        { key: 'value', label: 'Amount', type: 'number', step: '0.01', min: 0, required: v.event_name === 'Purchase' },
        { key: 'currency', label: 'Currency', max: 3, placeholder: 'EUR', hint: 'Its three letters.', required: Boolean(v.value) },
      ]
    : [];
const eventChoices = (options) => options.events.map((e) => ({ id: e.name, label: e.label }));

function Dataset({ sender, dataset, onDone }) {
  const known = useLoad(() => api.get(`${BASE}/dataset`, { channel_id: sender.id }), [sender.id]);
  const [form, setForm] = useState('');
  const { act, asking, busy } = useDo(() => {
    known.reload(true);
    onDone();
  });
  const channel_id = Number(sender.id);
  const use = (body) => act(() => api.post(`${BASE}/dataset`, { channel_id, ...body }), 'Connected.');
  const change = (body, done = 'Saved.') => act(() => api.patch(`${BASE}/dataset`, { channel_id, ...body }), done);
  return (
    <Panel title="Dataset" hint="Where Meta keeps what happened after an ad (it used to be called a pixel).">
      {asking}
      {dataset ? (
        <div className="ok-stack">
          <Facts
            items={[
              ['Dataset', dataset.dataset_id],
              ['Facebook page', dataset.page_id],
              ['Test events', dataset.test_mode ? `On, with the code ${dataset.test_event_code || ''}` : 'Off'],
            ]}
          />
          {dataset.last_error && <p className="cm-note is-bad">{dataset.last_error}</p>}
          <div className="cm-actions">
            {dataset.test_mode ? (
              <Btn disabled={busy} onClick={() => change({ test_event_code: null }, 'Test events are off.')}>
                Switch off test events
              </Btn>
            ) : (
              <Btn onClick={() => setForm('test')}>Switch on test events</Btn>
            )}
            <Btn onClick={() => setForm('page')}>Set the Facebook page</Btn>
            <Btn
              danger
              disabled={busy}
              onClick={() =>
                act(() => api.del(`${BASE}/dataset`, { channel_id }), 'Disconnected.', {
                  title: 'Disconnect the dataset?',
                  body: 'Nothing more is told to Meta about this number.',
                  yes: 'Disconnect',
                  danger: true,
                })
              }
            >
              Disconnect
            </Btn>
          </div>
        </div>
      ) : (
        <div className="cm-actions">
          <Btn primary disabled={busy} onClick={() => use({ mode: 'meta' })}>
            Use the dataset of this business account
          </Btn>
          {(itemOf(known.data)?.tracking_datasets || []).map((t) => (
            <Btn key={t.id} disabled={busy} onClick={() => use({ mode: 'tracking', tracking_pixel_id: t.id })}>
              Use {t.name || 'dataset'} ({t.dataset_id})
            </Btn>
          ))}
          <Btn onClick={() => setForm('typed')}>Paste a dataset ID</Btn>
        </div>
      )}
      {form && (
        <FormModal
          title={{ typed: 'Paste a dataset ID', test: 'Switch on test events', page: 'The Facebook page' }[form]}
          hint={
            {
              typed: 'You find it in Events Manager. It has only digits.',
              test: 'What is sent shows under Test events in Events Manager and is not counted for your ads.',
              page: 'The page the ads that open WhatsApp belong to.',
            }[form]
          }
          start={{ value: form === 'page' ? dataset?.page_id : '' }}
          fields={[{ key: 'value', label: { typed: 'Dataset ID', test: 'Test code', page: 'Page ID' }[form], required: form !== 'page' }]}
          onClose={() => setForm('')}
          onSave={async ({ value }) => {
            await (form === 'typed'
              ? api.post(`${BASE}/dataset`, { channel_id, mode: 'typed', dataset_id: value })
              : api.patch(`${BASE}/dataset`, { channel_id, ...(form === 'test' ? { test_event_code: value } : { page_id: value }) }));
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

function Rules({ sender, options }) {
  const channel_id = Number(sender.id);
  const list = usePages((page) => api.get(`${BASE}/rules`, { ...page, channel_id }), [channel_id]);
  const flows = useLoad(() => api.get(`${WHATSAPP}/flows`, { channel_id, limit: 100 }), [channel_id]);
  const [form, setForm] = useState(null);
  const { act, asking, busy } = useDo(() => list.reload(true));
  return (
    <Panel
      flush
      title="Sent by themselves"
      hint="When a label is put on a conversation, or a flow is filled in, Meta is told."
      actions={
        <Btn icon="plus" onClick={() => setForm({})}>
          New rule
        </Btn>
      }
    >
      {asking}
      <Load state={list}>
        {() => (
          <>
            <Table
              label="Rules"
              empty="No rule yet."
              rows={list.rows}
              cols={[
                {
                  key: 'name',
                  label: 'Rule',
                  render: (r) => (
                    <Two
                      title={r.name}
                      sub={
                        r.trigger === 'label_added'
                          ? `When the label "${r.label}" is added`
                          : `When ${r.flow_name || 'any flow'} is filled in`
                      }
                    />
                  ),
                },
                { key: 'event', label: 'Tells', render: (r) => [r.event_label, amount(r)].filter(Boolean).join(', ') },
                { key: 'fired', label: 'Times', align: 'right', render: (r) => fmt.num(r.fired || 0) },
                {
                  key: 'on',
                  label: '',
                  align: 'right',
                  render: (r) => (
                    <span className="cm-actions">
                      <Toggle
                        checked={r.enabled}
                        label={r.enabled ? 'On' : 'Off'}
                        disabled={busy}
                        onChange={(enabled) => act(() => api.patch(`${BASE}/rules/${r.id}`, { enabled }))}
                      />
                      <Btn onClick={() => setForm(r)}>Edit</Btn>
                      <Bin
                        label={`Delete ${r.name}`}
                        onClick={() =>
                          act(() => api.del(`${BASE}/rules/${r.id}`), 'Deleted.', {
                            title: `Delete "${r.name}"?`,
                            body: 'It stops telling Meta from now on.',
                            yes: 'Delete',
                            danger: true,
                          })
                        }
                      />
                    </span>
                  ),
                },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {form && (
        <FormModal
          title={form.id ? 'Change the rule' : 'New rule'}
          start={{ ...form }}
          fields={(v) => [
            { key: 'name', label: 'Name', required: true, max: 120 },
            {
              key: 'trigger',
              label: 'When',
              type: 'select',
              options: [
                { id: 'label_added', label: 'A label is put on the conversation' },
                { id: 'flow_completed', label: 'A flow is filled in' },
              ],
            },
            v.trigger === 'flow_completed'
              ? {
                  key: 'flow_id',
                  label: 'Flow',
                  type: 'select',
                  number: true,
                  options: [{ id: '', label: 'Any flow' }, ...listOf(flows.data).map((f) => ({ id: f.id, label: f.name }))],
                }
              : { key: 'label', label: 'Label', required: true, max: 60 },
            { key: 'event_name', label: 'Tell Meta', type: 'select', options: eventChoices(options) },
            ...moneyFields(options, v),
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id ? api.patch(`${BASE}/rules/${form.id}`, v) : api.post(`${BASE}/rules`, { ...v, channel_id }));
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

export function Conversions({ sender }) {
  const channel_id = Number(sender.id);
  const options = useLoad(() => api.get(`${BASE}/options`), []);
  const summary = useLoad(() => api.get(`${BASE}/summary`, { channel_id }), [channel_id]);
  const talks = useLoad(() => api.get(`${BASE}/conversations`, { channel_id, limit: 100 }), [channel_id]);
  const [status, setStatus] = useState('');
  const list = usePages((page) => api.get(`${BASE}/events`, { ...page, channel_id, status: status || undefined }), [channel_id, status]);
  const [form, setForm] = useState(null);
  const again = () => {
    summary.reload(true);
    list.reload(true);
  };
  const { act, asking, busy } = useDo(again);
  const o = itemOf(options.data);
  if (!o) return <Load state={options}>{() => null}</Load>;
  return (
    <Load state={summary}>
      {(body) => {
        const s = itemOf(body);
        return (
          <>
            {asking}
            <Stats
              items={[
                {
                  label: 'Conversations from ads',
                  value: fmt.num(s.conversations_from_ads?.last_30_days || 0),
                  hint: `${fmt.num(s.conversations_from_ads?.last_7_days || 0)} in the last 7 days`,
                },
                { label: 'Told to Meta', value: fmt.num(s.events_sent?.last_30_days || 0), hint: 'In the last 30 days' },
                { label: 'Waiting', value: fmt.num(s.waiting || 0) },
                { label: 'Refused', value: fmt.num(s.refused || 0), tone: s.refused ? 'bad' : undefined },
              ]}
            />
            <Dataset sender={sender} dataset={s.dataset} onDone={again} />
            <Panel
              flush
              title="What was told"
              actions={
                <>
                  <Pick
                    label="State"
                    value={status}
                    onChange={setStatus}
                    options={[{ id: '', label: 'Everything' }, ...Object.entries(SENT).map(([id, [label]]) => ({ id, label }))]}
                  />
                  <Btn primary icon="plus" disabled={!s.dataset} onClick={() => setForm(pressKey())}>
                    Tell Meta about a sale
                  </Btn>
                </>
              }
            >
              <Load
                state={list}
                isEmpty={() => !list.rows.length}
                empty={
                  <Empty icon="chart-line" title="Nothing yet">
                    {s.dataset ? 'Tell Meta about a lead or a sale, or make a rule that does.' : 'Connect a dataset first.'}
                  </Empty>
                }
              >
                {() => (
                  <>
                    <Table
                      label="Conversions"
                      rows={list.rows}
                      cols={[
                        { key: 'what', label: 'What', render: (e) => <Two title={e.event_label} sub={e.reason || e.source} /> },
                        { key: 'who', label: 'Who', render: (e) => e.contact },
                        { key: 'value', label: 'Amount', align: 'right', render: amount },
                        {
                          key: 'status',
                          label: 'State',
                          render: (e) => (
                            <Badge tone={SENT[e.status]?.[1]}>{e.test ? 'Test' : SENT[e.status]?.[0] || fmt.words(e.status)}</Badge>
                          ),
                        },
                        { key: 'at', label: 'When', align: 'right', render: (e) => fmt.ago(e.sent_at || e.created_at) },
                        {
                          key: 'do',
                          label: '',
                          align: 'right',
                          render: (e) =>
                            e.status !== 'sent' && (
                              <Btn disabled={busy} onClick={() => act(() => api.post(`${BASE}/events/${e.id}/retry`, {}), 'Sent again.')}>
                                Try again
                              </Btn>
                            ),
                        },
                      ]}
                    />
                    <More list={list} />
                  </>
                )}
              </Load>
            </Panel>
            <Rules sender={sender} options={o} />
            {form && (
              <FormModal
                title="Tell Meta about a sale"
                yes="Tell Meta"
                fields={(v) => [
                  {
                    key: 'thread_id',
                    label: 'Conversation',
                    type: 'select',
                    number: true,
                    required: true,
                    options: listOf(talks.data).map((t) => ({ id: t.thread_id, label: [t.contact, t.source].filter(Boolean).join(', ') })),
                    hint: 'Only conversations that began with an ad or a post.',
                  },
                  { key: 'event_name', label: 'What happened', type: 'select', options: eventChoices(o) },
                  ...moneyFields(o, v),
                ]}
                onClose={() => setForm(null)}
                onSave={async (v) => {
                  await api.post(`${BASE}/events`, { ...v, channel_id, idempotency_key: form });
                  again();
                }}
              />
            )}
          </>
        );
      }}
    </Load>
  );
}
