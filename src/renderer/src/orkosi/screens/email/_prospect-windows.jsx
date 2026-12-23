/**
 * _prospect-windows.jsx: one prospect, new or opened with why they were found and what was written to them, and how to
 * reach them (phone, country, consent).
 * Routes (under /marketing/outbound): POST /prospects, GET/PATCH /prospects/:id, PUT /prospects/:id/reach.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Load, Modal, Out, fmt, useAct, useLoad } from '../../kit.jsx';
import { Note, Pick, Text } from './_parts.jsx';
import { MANUAL_STATUSES, MESSAGE_STATUSES, REPLY_INTENTS, prospectName, signalLabel, statusOf } from './_prospect-words.js';
import { prospectBody, prospectForm, prospectProblems } from './_prospect-forms.js';

const OUT = '/marketing/outbound';

export function ProspectWindow({ id, slug, onClose, onSaved }) {
  const state = useLoad(() => api.get(`${OUT}/prospects/${seg(id)}`), [id], { skip: !id });
  if (id && !state.data)
    return (
      <Modal title="Prospect" onClose={onClose}>
        <Load state={state}>{() => null}</Load>
      </Modal>
    );
  return <Form prospect={id ? itemOf(state.data) : null} slug={slug} onClose={onClose} onSaved={onSaved} />;
}

function Form({ prospect, slug, onClose, onSaved }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [form, setForm] = useState(() => prospectForm(prospect));
  const [problems, setProblems] = useState([]);
  const set = (key) => (value) => {
    setForm((was) => ({ ...was, [key]: value }));
    setProblems([]);
  };
  const save = async () => {
    const found = prospectProblems(form);
    setProblems(found);
    if (found.length) return;
    const body = prospectBody(form, { editing: Boolean(prospect), productSlug: slug, was: prospect });
    if (prospect && !Object.keys(body).length) {
      onClose();
      return;
    }
    const ask = () => (prospect ? api.patch(`${OUT}/prospects/${seg(prospect.id)}`, body) : api.post(`${OUT}/prospects`, body));
    if (await run(ask, prospect ? 'Saved.' : 'Prospect added.')) onSaved();
  };
  const signals = prospect?.signals || [];
  const messages = prospect?.messages || [];
  return (
    <Modal
      title={prospect ? prospectName(prospect) : 'Add a prospect'}
      hint={prospect?.company_summary || ''}
      wide={Boolean(prospect && (signals.length || messages.length))}
      onClose={onClose}
      onSubmit={save}
      yes={prospect ? 'Save' : 'Add prospect'}
      busy={busy}
    >
      {problems.map((p) => (
        <Note key={p} tone="bad">
          {p}
        </Note>
      ))}
      <div className={prospect && (signals.length || messages.length) ? 'em-split' : ''}>
        <div className="ok-form">
          <Text label="Name" value={form.full_name} onChange={set('full_name')} maxLength={200} autoFocus />
          <Text label="Job title" value={form.job_title} onChange={set('job_title')} maxLength={200} />
          <Text label="Company" value={form.company_name} onChange={set('company_name')} maxLength={200} />
          <Text
            label="Company website"
            value={form.company_domain}
            onChange={set('company_domain')}
            placeholder="company.com"
            maxLength={253}
          />
          <Text label="Work e-mail address" type="email" value={form.email} onChange={set('email')} maxLength={254} />
          {prospect ? (
            <Pick
              label="Status"
              value={form.status}
              onChange={set('status')}
              options={[...new Set([...MANUAL_STATUSES, prospect.status])].map((s) => [s, statusOf(s).label])}
            />
          ) : (
            <Text
              label="Why them"
              hint="Used when an e-mail is written for them."
              rows={2}
              value={form.note}
              onChange={set('note')}
              maxLength={500}
            />
          )}
        </div>
        {prospect && (signals.length > 0 || messages.length > 0 || prospect.replied_at) && (
          <div className="ok-stack">
            {prospect.replied_at && (
              <Note
                tone="ok"
                title={`Answered on ${fmt.date(prospect.replied_at)}`}
                action={
                  prospect.thread_id && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => go('marketing-inbox', { conversation: prospect.thread_id })}
                    >
                      Open the conversation
                    </button>
                  )
                }
              >
                {REPLY_INTENTS[prospect.reply_intent] ? `Read as: ${REPLY_INTENTS[prospect.reply_intent]}.` : ''}
                {prospect.suggested_reply ? ` A reply you could send: ${prospect.suggested_reply}` : ''}
              </Note>
            )}
            {signals.length > 0 && <strong>Why this prospect</strong>}
            {prospect.score_reason && <p className="muted em-sentence">{prospect.score_reason}</p>}
            {signals.map((s) => (
              <div key={s.id} className="em-cell">
                <span>
                  {signalLabel(s.kind)}
                  {s.title ? `: ${s.title}` : ''}
                </span>
                {s.summary && <span className="muted">{s.summary}</span>}
                {s.url && (
                  <span>
                    <Out href={s.url}>Where this was read</Out>
                  </span>
                )}
              </div>
            ))}
            {messages.length > 0 && <strong>E-mails written for them</strong>}
            {messages.map((m) => {
              const state = MESSAGE_STATUSES[m.status] || { label: fmt.words(m.status), tone: 'muted' };
              return (
                <div key={m.id} className="row between">
                  <span className="em-cell">
                    <span>{m.subject || `Follow-up ${m.step_index}`}</span>
                    <span className="muted">{m.sequence_name}</span>
                  </span>
                  <Badge tone={state.tone}>{state.label}</Badge>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function ReachWindow({ prospect, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [form, setForm] = useState({
    phone: prospect.phone || '',
    country: prospect.country || '',
    email_consent_note: prospect.email_consent_note || '',
  });
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const save = async () => {
    const body = {};
    for (const [key, value] of Object.entries(form)) if (value.trim() !== (prospect[key] || '')) body[key] = value.trim() || null;
    if (!Object.keys(body).length) onClose();
    else if (await run(() => api.put(`${OUT}/prospects/${seg(prospect.id)}/reach`, body), 'Saved.')) onSaved();
  };
  return (
    <Modal
      title={`How to reach ${prospectName(prospect)}`}
      hint="Used for calls, and to know whether an e-mail may be written to them."
      onClose={onClose}
      onSubmit={save}
      busy={busy}
    >
      <div className="ok-form">
        <Text label="Phone number" type="tel" value={form.phone} onChange={set('phone')} maxLength={40} autoFocus />
        <Text
          label="Country they work in"
          hint="Each country has its own rule for a first e-mail. Without a country, no e-mail is written to them."
          value={form.country}
          onChange={set('country')}
          maxLength={80}
          placeholder="Portugal"
        />
        <Text
          label="Consent to e-mail them"
          hint="Only when they agreed to hear from you: say when and how. It is your record if you are ever asked."
          rows={2}
          value={form.email_consent_note}
          onChange={set('email_consent_note')}
          maxLength={500}
        />
      </div>
    </Modal>
  );
}
