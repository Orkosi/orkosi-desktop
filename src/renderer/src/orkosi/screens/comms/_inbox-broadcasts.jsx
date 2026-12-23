/**
 * _inbox-broadcasts.jsx: one message to many contacts, from a texting, WhatsApp or iMessage number. How many people it
 * reaches is asked before it goes out, and what has not been sent yet can be stopped.
 * Routes (`/marketing/inbox/broadcasts`): GET list, POST, PATCH/DELETE /:id, GET /:id/estimate and /:id/recipients,
 * POST /:id/schedule and /:id/cancel.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Meter, Modal, Panel, Rows, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal, More, Pick, localInput, usePages, wordsOf } from './_parts.jsx';
import { INBOX, channelName } from './_threads.jsx';
import { TemplateFields, useTemplates } from './_template.jsx';

const BASE = `${INBOX}/broadcasts`;
const STATUS = {
  draft: ['Draft', 'warn'],
  scheduled: ['Scheduled', 'info'],
  sending: ['Sending', 'info'],
  sent: ['Sent', 'ok'],
  cancelled: ['Stopped', 'muted'],
  failed: ['Stopped by a problem', 'bad'],
};
const GOT = { pending: 'Waiting', sending: 'Sending', sent: 'Sent', failed: 'Not sent', skipped: 'Skipped' };
const people = (n) => `${fmt.num(n || 0)} ${Number(n) === 1 ? 'person' : 'people'}`;

function whoGets(a = {}) {
  if (a.all) return 'Everyone with a phone number';
  const parts = [];
  if (a.labels?.length) parts.push(`People labelled ${a.labels.join(', ')}`);
  if (a.contact_ids?.length) parts.push(`${fmt.num(a.contact_ids.length)} chosen contacts`);
  return parts.join(' and ') || 'Nobody chosen yet';
}
function howFar(b) {
  if (b.status === 'draft') return '';
  if (b.status === 'scheduled') return `${people(b.total_count)}, goes out ${fmt.time(b.scheduled_at) || 'soon'}`;
  return [
    `${fmt.num(b.sent_count || 0)} of ${fmt.num(b.total_count || 0)} sent`,
    b.failed_count > 0 && `${fmt.num(b.failed_count)} not sent`,
    b.skipped_count > 0 && `${fmt.num(b.skipped_count)} skipped`,
  ]
    .filter(Boolean)
    .join(', ');
}

function Editor({ item, senders, catalogue, onClose, onDone }) {
  const { product } = useOrkosi();
  const a = item.audience || {};
  const [template, setTemplate] = useState(item.template || { name: '', language: '', variables: [] });
  const [from, setFrom] = useState(String(item.channel_id || senders[0]?.id || ''));
  const caps = catalogue.find((c) => c.id === senders.find((s) => String(s.id) === from)?.kind)?.capabilities || {};
  const needs = Boolean(caps.window_hours && caps.templates);
  const templates = useTemplates(from, !needs);
  return (
    <FormModal
      title={item.id ? 'Change the broadcast' : 'New broadcast'}
      hint="It is kept as a draft. Nobody gets it until you send it."
      yes="Save draft"
      wide
      start={{ ...item, who: a.all ? 'all' : 'labels', labels: (a.labels || []).join(', ') }}
      fields={(v) => [
        { key: 'name', label: 'Name (only you see it)', required: true, max: 200 },
        {
          key: 'who',
          label: 'Who gets it',
          type: 'select',
          options: [
            { id: 'labels', label: 'People with a label' },
            { id: 'all', label: 'Everyone with a phone number' },
          ],
        },
        v.who !== 'all' && { key: 'labels', label: 'Labels', hint: 'Separated by commas.', required: !a.contact_ids?.length },
        !needs && { key: 'body', label: 'Message', type: 'area', required: true },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        const body = {
          name: v.name,
          audience:
            v.who === 'all'
              ? { all: true }
              : { labels: wordsOf(v.labels), ...(a.contact_ids?.length ? { contact_ids: a.contact_ids } : {}) },
          ...(needs ? { template } : { body: v.body, template: null }),
        };
        if (needs && !template.name) throw new Error('Pick an approved template: WhatsApp takes only those for a message you start.');
        await (item.id
          ? api.patch(`${BASE}/${item.id}`, body)
          : api.post(BASE, { ...body, channel_id: Number(from), product_slug: product.slug }));
        onDone();
      }}
    >
      <Field label="From">
        <Pick
          label="From"
          value={from}
          disabled={Boolean(item.id)}
          onChange={setFrom}
          options={senders.map((s) => ({ id: String(s.id), label: `${channelName(s.kind)}: ${s.display_name || s.address}` }))}
        />
      </Field>
      {needs && <TemplateFields state={templates} value={template} onChange={setTemplate} />}
    </FormModal>
  );
}

function Send({ item, onClose, onDone }) {
  const estimate = useLoad(() => api.get(`${BASE}/${item.id}/estimate`), [item.id]);
  const [later, setLater] = useState('');
  const { run, busy } = useAct();
  const n = Number(itemOf(estimate.data)?.recipients || 0);
  return (
    <Modal
      title={`Send "${item.name}"`}
      yes={later ? 'Schedule it' : `Send it to ${people(n)} now`}
      busy={busy}
      disabled={!estimate.data || !n}
      onClose={onClose}
      onSubmit={async () => {
        const out = await run(
          () => api.post(`${BASE}/${item.id}/schedule`, later ? { at: new Date(later).toISOString() } : {}),
          later ? 'Scheduled.' : 'It is going out.',
        );
        if (!out) return;
        onDone();
        onClose();
      }}
    >
      <Load state={estimate}>
        {() => (
          <p>
            {n
              ? `It reaches ${people(n)}. Each message uses credits, and a message that was sent cannot be taken back.`
              : 'It reaches nobody: no contact matches, or they asked not to be written to.'}
          </p>
        )}
      </Load>
      <Field label="When" hint="Left empty, it goes out now.">
        <input className="input" type="datetime-local" min={localInput()} value={later} onChange={(e) => setLater(e.target.value)} />
      </Field>
    </Modal>
  );
}

function Recipients({ item, onClose }) {
  const [status, setStatus] = useState('');
  const list = usePages((page) => api.get(`${BASE}/${item.id}/recipients`, { ...page, status: status || undefined }), [item.id, status]);
  return (
    <Modal title={item.status === 'scheduled' ? 'Who gets it' : 'Who got it'} wide onClose={onClose}>
      <Pick
        label="Show"
        value={status}
        onChange={setStatus}
        options={[{ id: '', label: 'Everyone' }, ...Object.entries(GOT).map(([id, label]) => ({ id, label }))]}
      />
      <Load state={list}>
        {() => (
          <>
            <Rows
              empty="Nobody here."
              items={list.rows.map((r) => ({
                id: r.id,
                title: r.display_name || r.contact_name || r.address || 'Someone',
                sub: r.error || r.address,
                right: (
                  <Badge tone={r.status === 'sent' ? 'ok' : r.status === 'failed' ? 'bad' : 'muted'}>
                    {GOT[r.status] || fmt.words(r.status)}
                  </Badge>
                ),
              }))}
            />
            <More list={list} />
          </>
        )}
      </Load>
    </Modal>
  );
}

export function Broadcasts({ channels }) {
  const { product, go } = useOrkosi();
  const list = usePages((page) => api.get(BASE, { ...page, product_slug: product.slug }), [product.slug], { every: 15000 });
  const [form, setForm] = useState(null);
  const [send, setSend] = useState(null);
  const [who, setWho] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const senders = (channels.channels || []).filter(
    (c) => c.status === 'active' && channels.catalogue.find((k) => k.id === c.kind && k.can_send)?.capabilities?.start_conversation,
  );
  const reload = () => list.reload(true);
  const act = async (question, work, done) => (await confirm(question)) && (await run(work, done)) && reload();
  return (
    <>
      {asking}
      <Panel
        flush
        title="Broadcasts"
        hint="One message to many people who agreed to hear from you."
        actions={
          <button type="button" className="btn btn-sm btn-primary" disabled={!senders.length} onClick={() => setForm({})}>
            <Icon name="plus" /> New broadcast
          </button>
        }
      >
        <Load
          state={list}
          isEmpty={() => !list.rows.length}
          empty={
            <Empty
              icon="megaphone"
              title="No broadcast yet"
              action={
                !senders.length && (
                  <button type="button" className="btn btn-sm" onClick={() => go('marketing-phone')}>
                    Get a number
                  </button>
                )
              }
            >
              {senders.length
                ? 'Write one and send it to everyone, or to the people with a label.'
                : 'A broadcast goes out from a messaging number of your own. Once a number is connected and active, you can write one here.'}
            </Empty>
          }
        >
          {() => (
            <>
              {list.rows.map((b) => (
                <div key={b.id} className="cm-rule">
                  <div className="ok-row-words">
                    <strong>
                      {b.name} <Badge tone={STATUS[b.status]?.[1]}>{STATUS[b.status]?.[0]}</Badge>
                    </strong>
                    <span className="muted">
                      {[
                        `From ${channelName(b.channel_kind)}${b.channel_address ? `: ${b.channel_address}` : ''}`,
                        whoGets(b.audience),
                        howFar(b),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {b.status === 'sending' && <Meter value={b.sent_count} of={b.total_count} tone="ok" />}
                    {b.last_error && <span className="ok-field-error">{b.last_error}</span>}
                  </div>
                  <span className="cm-actions">
                    {b.status === 'draft' ? (
                      <>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => setSend(b)}>
                          Send
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => setForm(b)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Delete ${b.name}`}
                          disabled={busy}
                          onClick={() =>
                            act(
                              { title: `Delete "${b.name}"?`, body: 'The draft is gone for good.', yes: 'Delete', danger: true },
                              () => api.del(`${BASE}/${b.id}`),
                              'Deleted.',
                            )
                          }
                        >
                          <Icon name="trash-2" />
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-sm" onClick={() => setWho(b)}>
                        {b.status === 'scheduled' ? 'Who gets it' : 'Who got it'}
                      </button>
                    )}
                    {(b.status === 'scheduled' || b.status === 'sending') && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() =>
                          act(
                            {
                              title: 'Stop this broadcast?',
                              body: 'What was already sent stays sent. Nobody else gets it.',
                              yes: 'Stop it',
                            },
                            () => api.post(`${BASE}/${b.id}/cancel`),
                            'Stopped.',
                          )
                        }
                      >
                        Stop
                      </button>
                    )}
                  </span>
                </div>
              ))}
              <More list={list} />
            </>
          )}
        </Load>
      </Panel>
      {form && <Editor item={form} senders={senders} catalogue={channels.catalogue} onClose={() => setForm(null)} onDone={reload} />}
      {send && <Send item={send} onClose={() => setSend(null)} onDone={reload} />}
      {who && <Recipients item={who} onClose={() => setWho(null)} />}
    </>
  );
}
