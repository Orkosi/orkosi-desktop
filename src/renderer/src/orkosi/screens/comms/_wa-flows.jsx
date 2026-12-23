/**
 * _wa-flows.jsx: flows, the forms people fill in without leaving WhatsApp: the list, one of them with its answers, and
 * sending it. The builder is `_wa-flow-builder.jsx`.
 * Routes (`/marketing/whatsapp/flows`): GET list, /builder, /:id, /:id/answers and /:id/answers.csv, POST, POST /:id/save,
 * /publish, /refresh, /deprecate, /duplicate and /send, DELETE /:id.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Empty, Load, Out, Panel, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, More, Two, useDo, usePages, useSave } from './_parts.jsx';
import { FlowBuilder } from './_wa-flow-builder.jsx';
import { WHATSAPP } from './_wa-senders.jsx';

export const FLOWS = `${WHATSAPP}/flows`;
const STATUS = {
  draft: ['Draft', 'muted'],
  published: ['Published', 'ok'],
  throttled: ['Slowed down by WhatsApp', 'warn'],
  blocked: ['Blocked', 'bad'],
  deprecated: ['Retired', 'muted'],
};
const State = ({ s }) => <Badge tone={STATUS[s]?.[1]}>{STATUS[s]?.[0] || fmt.words(s)}</Badge>;

function Answers({ flow }) {
  const save = useSave();
  const list = usePages((page) => api.get(`${FLOWS}/${flow.id}/answers`, page), [flow.id], { every: 30000 });
  return (
    <Panel
      flush
      title="Answers"
      actions={
        <Btn
          icon="download"
          disabled={!list.rows.length}
          onClick={() => save(`${FLOWS}/${flow.id}/answers.csv`, undefined, `${flow.name}.csv`)}
        >
          Export
        </Btn>
      }
    >
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="clipboard-list" title="No answer yet">
            Each filled in form shows here, and in the conversation of who sent it.
          </Empty>
        }
      >
        {() => (
          <>
            {list.rows.map((a) => (
              <div key={a.id} className="cm-rule">
                <div className="ok-row-words">
                  <strong>{a.contact_name || a.contact_phone || 'Someone'}</strong>
                  {(a.readable || []).map((r) => (
                    <span key={r.key} className="cm-text">
                      <span className="muted">{r.label}:</span> {r.value}
                    </span>
                  ))}
                </div>
                <span className="muted">{fmt.time(a.received_at)}</span>
              </div>
            ))}
            <More list={list} />
          </>
        )}
      </Load>
    </Panel>
  );
}

function OneFlow({ id, builder, onBack }) {
  const one = useLoad(() => api.get(`${FLOWS}/${id}`), [id]);
  const [send, setSend] = useState(false);
  const { act, asking, busy } = useDo(() => one.reload(true));
  const f = itemOf(one.data);
  if (!f) return <Load state={one}>{() => null}</Load>;
  const base = `${FLOWS}/${id}`;
  return (
    <>
      {asking}
      <Panel
        title={f.name}
        hint={(f.categories || []).map((k) => builder.categories.find((c) => c.key === k)?.label || fmt.words(k)).join(', ')}
        actions={
          <>
            <Btn icon="arrow-left" onClick={onBack}>
              All flows
            </Btn>
            {f.status === 'draft' && (
              <Btn disabled={busy} onClick={() => act(() => api.post(`${base}/save`, {}), 'Saved at WhatsApp.')}>
                Save at WhatsApp
              </Btn>
            )}
            {f.saved_at_meta && (
              <Btn disabled={busy} onClick={() => act(() => api.post(`${base}/refresh`, { preview: true }), 'Read again.')}>
                Read from WhatsApp
              </Btn>
            )}
            {(f.status === 'published' || (f.status === 'draft' && f.saved_at_meta)) && <Btn onClick={() => setSend(true)}>Send it</Btn>}
            {f.status === 'draft' && (
              <Btn
                primary
                disabled={busy}
                onClick={() =>
                  act(() => api.post(`${base}/publish`, {}), 'Published.', {
                    title: 'Publish this flow?',
                    body: 'Anyone can be sent it from then on, and it can no longer be changed.',
                    yes: 'Publish',
                  })
                }
              >
                Publish
              </Btn>
            )}
            {f.status === 'published' && (
              <Btn
                disabled={busy}
                onClick={() =>
                  act(() => api.post(`${base}/deprecate`, {}), 'Retired.', {
                    title: 'Retire this flow?',
                    body: 'It cannot be sent any more, and this cannot be taken back.',
                    yes: 'Retire it',
                    danger: true,
                  })
                }
              >
                Retire
              </Btn>
            )}
          </>
        }
      >
        <div className="cm-line">
          <State s={f.status} />
          {f.unsaved_changes && f.status === 'draft' && <span className="muted">Not saved at WhatsApp yet.</span>}
          {f.preview_url && <Out href={f.preview_url}>See WhatsApp&apos;s own preview</Out>}
        </div>
        {f.last_error && <p className="cm-note is-bad">{f.last_error}</p>}
      </Panel>
      <FlowBuilder key={f.updated_at} flow={f} builder={builder} onSaved={() => one.reload(true)} />
      <Answers flow={f} />
      {send && (
        <FormModal
          title="Send the flow"
          hint={f.status === 'draft' ? 'A draft can only be sent to try it.' : 'It arrives as a message with a button that opens the form.'}
          yes="Send it"
          start={{ cta: 'Open the form' }}
          fields={[
            { key: 'to', label: 'Phone number', required: true, placeholder: '+351 912 000 000' },
            { key: 'body', label: 'Message', type: 'area', rows: 3, required: true, max: 1024 },
            { key: 'cta', label: 'Words on the button', required: true, max: 20 },
            { key: 'header', label: 'Title', max: 60 },
            { key: 'footer', label: 'Small print', max: 60 },
          ]}
          onClose={() => setSend(false)}
          onSave={(v) => api.post(`${base}/send`, v)}
        />
      )}
    </>
  );
}

export function Flows({ sender }) {
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);
  const builder = useLoad(() => api.get(`${FLOWS}/builder`), []);
  const list = usePages((page) => api.get(FLOWS, { ...page, channel_id: sender.id }), [sender.id]);
  const { act, asking, busy } = useDo(() => list.reload(true));
  const b = itemOf(builder.data);
  if (!b) return <Load state={builder}>{() => null}</Load>;
  if (open)
    return (
      <OneFlow
        id={open}
        builder={b}
        onBack={() => {
          setOpen(null);
          list.reload(true);
        }}
      />
    );
  return (
    <Panel
      flush
      title="Flows"
      hint="Forms people fill in inside WhatsApp: a request, a booking, a survey."
      actions={
        <Btn primary icon="plus" onClick={() => setForm(true)}>
          New flow
        </Btn>
      }
    >
      {asking}
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="clipboard-list" title="No flow yet">
            Start from a ready made one and change its words.
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Flows"
              rows={list.rows}
              cols={[
                {
                  key: 'name',
                  label: 'Flow',
                  render: (f) => (
                    <Two
                      title={
                        <button type="button" className="cm-link" onClick={() => setOpen(f.id)}>
                          {f.name}
                        </button>
                      }
                      sub={f.last_error || (f.problems ? `${fmt.num(f.problems)} things to fix` : null)}
                    />
                  ),
                },
                { key: 'status', label: 'State', render: (f) => <State s={f.status} /> },
                { key: 'screens', label: 'Screens', align: 'right', render: (f) => fmt.num(f.screens || 0) },
                { key: 'answers', label: 'Answers', align: 'right', render: (f) => fmt.num(f.answers || 0) },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (f) => (
                    <span className="cm-actions">
                      <Btn onClick={() => setOpen(f.id)}>Open</Btn>
                      <Btn disabled={busy} onClick={() => act(() => api.post(`${FLOWS}/${f.id}/duplicate`, {}), 'Duplicated.')}>
                        Duplicate
                      </Btn>
                      {f.status === 'draft' && (
                        <Btn
                          disabled={busy}
                          onClick={() =>
                            act(() => api.del(`${FLOWS}/${f.id}`), 'Deleted.', {
                              title: `Delete "${f.name}"?`,
                              body: 'The draft is gone for good.',
                              yes: 'Delete',
                              danger: true,
                            })
                          }
                        >
                          Delete
                        </Btn>
                      )}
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
          title="New flow"
          yes="Make it"
          fields={(v) => [
            { key: 'name', label: 'Name', required: true, max: 120 },
            {
              key: 'example',
              label: 'Start from',
              type: 'select',
              options: [...b.examples.map((e) => ({ id: e.key, label: e.name })), { id: '', label: 'An empty flow' }],
              hint: b.examples.find((e) => e.key === v.example)?.summary,
            },
            !v.example && {
              key: 'category',
              label: 'What it is for',
              type: 'select',
              options: b.categories.map((c) => ({ id: c.key, label: c.label })),
            },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            const example = b.examples.find((e) => e.key === v.example);
            const out = await api.post(FLOWS, {
              channel_id: Number(sender.id),
              name: v.name,
              categories: [example?.category || v.category || 'OTHER'],
              ...(example ? { example: example.key } : { definition: b.blank }),
            });
            list.reload(true);
            setOpen(itemOf(out).id);
          }}
        />
      )}
    </Panel>
  );
}
