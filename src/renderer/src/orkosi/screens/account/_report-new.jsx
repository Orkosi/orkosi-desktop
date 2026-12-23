/**
 * _report-new.jsx — writing a problem report, and finishing one that was started and not sent.
 *
 *   POST /api/bug-reports                              { title, description, user_severity, page_url, steps_to_reproduce, … }
 *   POST /api/bug-reports/intake                       { app_id, page_url, source, surface: 'form' } → { report_id }
 *   POST /api/bug-reports/intake/:id/screenshots       a picture, as `file`
 *   POST /api/bug-reports/intake/:id/submit            { description }
 *
 * The form files a report in one step. Pictures go with a report only through its intake (the other door hands out
 * an address of the file store, which the app does not write to), so a report with pictures is filed that way.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Icon, Modal, useAct } from '../../kit.jsx';
import { SEVERITIES, asOneText, missingOf } from './_reports.js';

const EMPTY = { title: '', description: '', severity: 'major', page: '', steps: '', expected: '', actual: '' };

export function NewReport({ appId, onClose, onSent }) {
  const [form, setForm] = useState(EMPTY);
  const [pictures, setPictures] = useState([]);
  const [draft, setDraft] = useState(null); // the intake already opened: a second try after a refusal goes on with it
  const { run, busy } = useAct();
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const missing = missingOf(form);
  const send = async () => {
    const sent = await run(async () => {
      if (!pictures.length)
        return api.post('/bug-reports', {
          title: form.title.trim(),
          description: form.description.trim(),
          user_severity: form.severity,
          page_url: form.page.trim() || null,
          steps_to_reproduce: form.steps.trim() || null,
          expected_behavior: form.expected.trim() || null,
          actual_behavior: form.actual.trim() || null,
          app_id: appId,
          source: 'form',
          context: {},
        });
      let intake = draft;
      if (!intake) {
        const body = { app_id: appId, page_url: form.page.trim() || null, source: 'form', surface: 'form' };
        intake = { id: itemOf(await api.post('/bug-reports/intake', body)).report_id, sent: 0 };
      }
      for (const file of pictures.slice(intake.sent)) {
        await api.upload(`/bug-reports/intake/${intake.id}/screenshots`, [{ field: 'file', file }]);
        intake = { ...intake, sent: intake.sent + 1 };
        setDraft(intake);
      }
      return api.post(`/bug-reports/intake/${intake.id}/submit`, { description: asOneText(form) });
    }, 'Report received. You can follow the fix here.');
    if (sent) onSent();
  };
  return (
    <Modal
      title="Report a problem"
      hint="Free. Reporting a bug never costs credits."
      wide
      onClose={onClose}
      onSubmit={send}
      yes="Send the report"
      busy={busy}
      disabled={Boolean(missing)}
    >
      <Field label="Title">
        <input className="input" value={form.title} maxLength={200} onChange={set('title')} placeholder="The booking form does not send" />
      </Field>
      <Field label="What happened?">
        <textarea className="input" rows={4} value={form.description} maxLength={8000} onChange={set('description')} />
      </Field>
      <div className="ok-form-row">
        <Field label="Severity">
          <select className="input select" value={form.severity} onChange={set('severity')}>
            {SEVERITIES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Page" hint="The address where it happens, if there is one.">
          <input className="input" value={form.page} onChange={set('page')} placeholder="https://" />
        </Field>
      </div>
      <Field label="Steps to reproduce" hint="Steps that show the problem add 3 credits to what a confirmed report earns.">
        <textarea className="input" rows={3} value={form.steps} onChange={set('steps')} />
      </Field>
      <div className="ok-form-row">
        <Field label="What did you expect?">
          <input className="input" value={form.expected} onChange={set('expected')} />
        </Field>
        <Field label="What happened instead?">
          <input className="input" value={form.actual} onChange={set('actual')} />
        </Field>
      </div>
      <Field label="Screenshots">
        <input
          className="input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          disabled={Boolean(draft)}
          onChange={(e) => setPictures([...e.target.files])}
        />
      </Field>
      {missing && (form.title || form.description) && (
        <p className="muted">
          <Icon name="info" size={13} /> {missing}
        </p>
      )}
    </Modal>
  );
}

/** A report that was started and never sent: its words, and the way to send it. */
export function DraftReport({ draft, onClose, onSent }) {
  const [words, setWords] = useState(draft.description || draft.title || '');
  const { run, busy } = useAct();
  const send = async () => {
    if (await run(() => api.post(`/bug-reports/intake/${draft.id}/submit`, { description: words.trim() }), 'Report received.')) onSent();
  };
  return (
    <Modal
      title="Finish the report"
      onClose={onClose}
      onSubmit={send}
      yes="Send the report"
      busy={busy}
      disabled={words.trim().length < 12}
    >
      <Field label="What happened?" hint="At least a sentence.">
        <textarea className="input" rows={5} maxLength={4000} value={words} onChange={(e) => setWords(e.target.value)} />
      </Field>
    </Modal>
  );
}
