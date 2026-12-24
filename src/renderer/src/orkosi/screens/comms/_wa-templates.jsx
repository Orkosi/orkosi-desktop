/**
 * _wa-templates.jsx: the messages a business may start a WhatsApp conversation with. Each is written here, sent to
 * Meta for approval, tried on a phone.
 * Routes (`/marketing/whatsapp/templates`): GET list and /rules, POST, PATCH/DELETE /:id, POST /sync, /:id/submit,
 * /:id/test, /:id/duplicate; POST /marketing/social/media for the sample of a header.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Empty, Load, Modal, Panel, SearchBox, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, More, Pick, Two, useDo, usePages } from './_parts.jsx';
import { WHATSAPP } from './_wa-senders.jsx';
import { CATEGORIES, LANGUAGES, TemplateForm, TemplateLook, languageName } from './_wa-template-form.jsx';
import { qualityOf, templatesFooter } from './r2-msg-wa.js';
import './r2-msg.css';

const BASE = `${WHATSAPP}/templates`;
const STATUS = {
  draft: ['Draft', 'muted'],
  in_review: ['In review', 'info'],
  approved: ['Approved', 'ok'],
  rejected: ['Rejected', 'bad'],
  paused: ['Paused', 'warn'],
  disabled: ['Disabled', 'muted'],
  in_appeal: ['In appeal', 'info'],
  pending_deletion: ['Being deleted', 'muted'],
  limit_exceeded: ['Limit reached', 'warn'],
  archived: ['Archived', 'muted'],
};
const catName = (id) => CATEGORIES.find((c) => c.id === id)?.label || fmt.words(id);

function One({ t, onClose, onEdit, onDone }) {
  const [test, setTest] = useState(false);
  const [copy, setCopy] = useState(false);
  const { act, asking, busy } = useDo(() => {
    onDone();
    onClose();
  });
  return (
    <Modal title={t.name} hint={`${catName(t.category)}, ${languageName(t.language)}`} wide onClose={onClose} footer={null}>
      {asking}
      <div className="ok-stack">
        <span>
          <Badge tone={STATUS[t.status]?.[1]}>{STATUS[t.status]?.[0]}</Badge>
        </span>
        {t.rejected_reason && <p className="cm-note is-bad">{t.rejected_reason}</p>}
        {t.not_editable_reason && <p className="cm-note">{t.not_editable_reason}</p>}
        <TemplateLook content={t.content} category={t.category} />
        <div className="row end ok-modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          {t.editable && (
            <Btn primary={t.status === 'rejected'} onClick={() => onEdit(t)}>
              Edit
            </Btn>
          )}
          {(t.status === 'draft' || t.status === 'rejected' || t.unsent_changes) && (
            <Btn
              primary={t.status === 'draft'}
              disabled={busy}
              onClick={() =>
                act(() => api.post(`${BASE}/${t.id}/submit`, {}), 'Sent to Meta. The answer usually comes within a day.', {
                  title: 'Send it to Meta for approval?',
                  body: 'Meta reads it and answers. While it is being read it cannot be changed.',
                  yes: 'Send for approval',
                })
              }
            >
              Send for approval
            </Btn>
          )}
          {t.can_send && <Btn onClick={() => setTest(true)}>Send a test</Btn>}
          <Btn onClick={() => setCopy(true)}>Duplicate</Btn>
          <Btn
            danger
            disabled={busy}
            onClick={() =>
              act(() => api.del(`${BASE}/${t.id}`), 'Deleted.', {
                title: `Delete ${t.name}?`,
                body: t.meta_template_id
                  ? 'It is deleted at Meta too, and its name cannot be used again for 30 days.'
                  : 'The draft is gone for good.',
                yes: 'Delete',
                danger: true,
              })
            }
          >
            Delete
          </Btn>
        </div>
      </div>
      {test && (
        <FormModal
          title="Send a test"
          hint="A real message goes to this phone. Meta bills it like any other."
          yes="Send it"
          fields={[
            { key: 'to', label: 'Phone number', required: true, placeholder: '+351 912 000 000' },
            ...(t.values_needed || []).map((v) => ({ key: `v:${v.key}`, label: v.label, required: true })),
          ]}
          onClose={() => setTest(false)}
          onSave={(v) =>
            api.post(`${BASE}/${t.id}/test`, {
              to: v.to,
              values: Object.fromEntries((t.values_needed || []).map((n) => [n.key, v[`v:${n.key}`] || ''])),
            })
          }
        />
      )}
      {copy && (
        <FormModal
          title="Duplicate the template"
          hint="Another language of the same message keeps its name."
          yes="Duplicate"
          start={{ name: `${t.name}_copy`, language: t.language }}
          fields={[
            { key: 'name', label: 'Name', required: true, max: 512 },
            { key: 'language', label: 'Language', type: 'select', options: LANGUAGES },
          ]}
          onClose={() => setCopy(false)}
          onSave={async (v) => {
            await api.post(`${BASE}/${t.id}/duplicate`, v);
            onDone();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

export function Templates({ sender }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [language, setLanguage] = useState('');
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);
  const [synced, setSynced] = useState(null);
  const list = usePages(
    (page) =>
      api.get(BASE, {
        ...page,
        channel_id: sender.id,
        q: q.trim() || undefined,
        status: status || undefined,
        category: category || undefined,
        language: language || undefined,
      }),
    [sender.id, q.trim(), status, category, language],
    { every: 30000 },
  );
  const rules = useLoad(() => api.get(`${BASE}/rules`), []);
  const reload = () => list.reload(true);
  const { act, asking, busy } = useDo(reload);
  const filtered = Boolean(q || status || category || language);
  // the languages the account has templates in (the list's own summary), else the ones of the rows read
  const languages = list.meta.languages || [...new Set(list.rows.map((t) => t.language))];
  return (
    <Panel
      flush
      title="Templates"
      hint="WhatsApp takes only an approved template for a message you start. Meta bills each one, Orkosi adds nothing."
      actions={
        <>
          <Btn
            icon="refresh-cw"
            disabled={busy}
            onClick={async () => {
              const out = await act(() => api.post(`${BASE}/sync`, { channel_id: Number(sender.id) }), 'Read again from Meta.');
              if (out) setSynced(itemOf(out) || out);
            }}
          >
            Read from Meta
          </Btn>
          <Btn primary icon="plus" onClick={() => setForm({})}>
            New template
          </Btn>
        </>
      }
    >
      {asking}
      <div className="cm-filters">
        <SearchBox value={q} onChange={setQ} placeholder="Search templates" />
        <Pick
          label="State"
          value={status}
          onChange={setStatus}
          options={[{ id: '', label: 'Any state' }, ...Object.entries(STATUS).map(([id, [label]]) => ({ id, label }))]}
        />
        <Pick label="Kind" value={category} onChange={setCategory} options={[{ id: '', label: 'Any kind' }, ...CATEGORIES]} />
        {languages.length > 1 && (
          <Pick
            label="Language"
            value={language}
            onChange={setLanguage}
            options={[{ id: '', label: 'Any language' }, ...languages.map((id) => ({ id, label: languageName(id) }))]}
          />
        )}
      </div>
      {synced && typeof synced.synced === 'number' && (
        <p className="cm-note" role="status" data-r2="synced">
          Read {fmt.num(synced.synced)} {synced.synced === 1 ? 'template' : 'templates'} from Meta.
        </p>
      )}
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="file-text" title={filtered ? 'Nothing matches' : 'No template yet'}>
            {filtered ? 'Try another search.' : 'Write one here, or read the ones this number already has at Meta.'}
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Templates"
              rows={list.rows}
              onRow={setOpen}
              cols={[
                {
                  key: 'name',
                  label: 'Template',
                  render: (t) => <Two title={t.name} sub={t.unsent_changes ? 'Changes not sent to Meta yet' : t.content?.body?.text} />,
                },
                { key: 'category', label: 'Kind', render: (t) => catName(t.category) },
                { key: 'language', label: 'Language', render: (t) => languageName(t.language) },
                {
                  key: 'status',
                  label: 'State',
                  render: (t) => (
                    <span className="r2-state" data-status={t.status}>
                      <Badge tone={STATUS[t.status]?.[1]} status={t.status}>
                        {STATUS[t.status]?.[0] || fmt.words(t.status)}
                      </Badge>
                      {t.status === 'rejected' && t.rejected_reason && <span className="r2-blocker">{t.rejected_reason}</span>}
                    </span>
                  ),
                },
                {
                  key: 'quality',
                  label: 'Quality',
                  render: (t) => {
                    const quality = qualityOf(t.quality);
                    return quality ? <Badge tone={quality.tone}>{quality.label}</Badge> : <span className="muted">Not rated yet</span>;
                  },
                },
                { key: 'updated', label: 'Changed', align: 'right', render: (t) => fmt.ago(t.updated_at) },
              ]}
            />
            <More list={list} />
            <p className="r2-foot muted" data-r2="templates-foot">
              {templatesFooter(list.total, list.meta.synced_at, fmt.time)}
            </p>
          </>
        )}
      </Load>
      {open && (
        <One
          t={open}
          onClose={() => setOpen(null)}
          onDone={reload}
          onEdit={(t) => {
            setOpen(null);
            setForm(t);
          }}
        />
      )}
      {form && (
        <TemplateForm
          item={form}
          rules={itemOf(rules.data) || {}}
          onClose={() => setForm(null)}
          onSave={async (body) => {
            await (form.id ? api.patch(`${BASE}/${form.id}`, body) : api.post(BASE, { ...body, channel_id: Number(sender.id) }));
            reload();
          }}
        />
      )}
    </Panel>
  );
}
