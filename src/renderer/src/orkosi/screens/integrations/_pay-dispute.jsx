/**
 * _pay-dispute.jsx — the answer to a disputed payment: the recorded facts, a draft the person corrects and saves, and
 * the one answer the bank accepts, sent only after it is asked.
 *
 *   GET  /api/customer-apps/:appId/seller-payments/disputes/:id/evidence
 *   POST …/evidence/draft { rewrite? }   PUT …/evidence { fields, version }   POST …/evidence/submit { confirm, version }
 */
import { useEffect, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Load, Modal, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note } from './_app.jsx';
import * as D from './_pay-dispute-model.js';
import { deadlineText } from './_pay-model.js';

const LINE_MAX = 300; // above this a part of the answer is a paragraph, not a line
const ALWAYS = ['uncategorized_text', 'product_description'];

function Parts({ evidence, form, setForm, disabled }) {
  const [all, setAll] = useState(false);
  const wanted = new Set((evidence.still_needed || []).map((f) => f.key));
  const fields = evidence.fields || [];
  const shown = fields.filter((f) => all || ALWAYS.includes(f.key) || wanted.has(f.key) || form[f.key]?.trim());
  return (
    <>
      {shown.map((f) => {
        const text = form[f.key] || '';
        const long = text.trim().length;
        const Box = f.max > LINE_MAX ? 'textarea' : 'input';
        return (
          <Field
            key={f.key}
            label={f.label}
            error={long > f.max && `Too long for the bank: ${fmt.num(long)} characters, the limit is ${fmt.num(f.max)}.`}
            hint={
              f.hint ||
              (f.fact
                ? 'Filled in from the record of the payment.'
                : wanted.has(f.key)
                  ? 'A bank expects this for this kind of dispute.'
                  : undefined)
            }
          >
            <Box
              className={`input ${f.max > LINE_MAX ? 'in-area' : ''}`}
              name={f.key}
              value={text}
              disabled={disabled}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
            />
          </Field>
        );
      })}
      {(all || shown.length < fields.length) && (
        <button type="button" className="ok-out" onClick={() => setAll(!all)}>
          {all ? 'Show only the parts in use' : `Show every part of an answer (${fields.length - shown.length} more)`}
        </button>
      )}
    </>
  );
}

export function Dispute({ seller, id, onClose, onSent }) {
  const { toast } = useOrkosi();
  const path = `${seller.base}/disputes/${seg(id)}/evidence`;
  const state = useLoad(() => api.get(path), [path]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [form, setForm] = useState({});
  const [note, setNote] = useState('');
  const evidence = itemOf(state.data);
  // the editor always starts from what is stored: after a read, a draft, a save and a send
  useEffect(() => {
    if (evidence) setForm(D.draftForm(evidence));
  }, [evidence]);

  const draft = evidence?.draft;
  const editable = Boolean(draft) && !draft.submitted_at && evidence.dispute.needs_answer === true;
  const changed = editable && D.draftChanged(form, evidence);
  const missing = draft ? D.draftMissing(form, evidence) : [];
  const take = async (act, done) => {
    const out = await run(act, done);
    if (out) state.setData(out);
    return itemOf(out);
  };
  const write = async (rewrite) => {
    if (
      rewrite &&
      !(await confirm({
        title: 'Replace your text with a new draft?',
        body: 'Everything in the fields is written again from the record. Your edits are lost.',
        yes: 'Replace my text',
        danger: true,
      }))
    )
      return;
    const next = await take(() => api.post(`${path}/draft`, rewrite ? { rewrite: true } : {}));
    if (next) setNote(next.written === false ? '' : D.NOT_BY_MODEL[next.not_by_model] || '');
  };
  const save = () => take(() => api.put(path, { fields: D.draftFields(form), version: draft.version }), 'Draft saved.');
  const send = async () => {
    const yes = await confirm({
      title: 'Send this answer to the bank?',
      body: (
        <>
          {evidence.send_warning}
          {missing.length > 0 && ` Still empty, and a bank expects it: ${missing.map((m) => m.label).join(', ')}.`}
        </>
      ),
      yes: 'Send the answer to the bank',
      danger: true,
    });
    if (!yes || !(await take(() => api.post(`${path}/submit`, { confirm: true, version: draft.version })))) return;
    toast('Your answer is with the bank.', 'ok');
    onSent();
  };
  return (
    <>
      <Modal
        wide
        title={evidence ? `Dispute of ${seller.money(evidence.dispute.amount, evidence.dispute.currency)}` : 'Answer a dispute'}
        hint="A draft is yours to correct. Nothing is sent to the bank until you press Send and confirm."
        busy={busy}
        onClose={onClose}
        footer={
          <div className="row end">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
              Close
            </button>
            {editable && (
              <>
                <button type="button" className="btn" disabled={busy} onClick={() => write(true)}>
                  Write it again
                </button>
                <button type="button" className="btn" disabled={busy || !changed || Boolean(D.draftTooLong(form, evidence))} onClick={save}>
                  Save draft
                </button>
                <button type="button" className="btn btn-primary" disabled={busy || changed || !evidence.can_send} onClick={send}>
                  Send to the bank
                </button>
              </>
            )}
          </div>
        }
      >
        <Load state={state}>
          {() => (
            <>
              {draft?.submitted_at && (
                <Note tone="ok" icon="circle-check">
                  Sent to the bank on {fmt.date(draft.submitted_at)}.{' '}
                  {evidence.sent_words || 'A bank takes one answer: it cannot be changed or sent again.'}
                </Note>
              )}
              {evidence.dispute.what_happened && <p>{evidence.dispute.what_happened}</p>}
              {deadlineText(evidence.dispute) && <p className="is-warn">{deadlineText(evidence.dispute)}</p>}
              <ul className="in-list">
                {D.factLines(evidence, seller.money).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {draft ? (
                <>
                  <p className="muted">
                    {D.draftByline(draft)} {note}
                  </p>
                  <Parts evidence={evidence} form={form} setForm={setForm} disabled={!editable || busy} />
                  {editable && missing.length > 0 && (
                    <Note tone="warn" icon="triangle-alert">
                      A bank expects these too: {missing.map((m) => m.label).join(', ')}.
                    </Note>
                  )}
                  {changed && (
                    <p className="is-warn">
                      You have changes that are not saved. Save the draft before sending: the stored text is what goes to the bank.
                    </p>
                  )}
                  {editable && (
                    <p className="muted">
                      Files (a receipt, a screenshot, a signed contract) are not sent from here: add them to the dispute in Stripe before
                      you send this answer.
                    </p>
                  )}
                </>
              ) : evidence.dispute.needs_answer ? (
                <div className="row">
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => write(false)}>
                    Write the draft
                  </button>
                  <span className="muted">Written from the record above. You correct it, then you decide whether to send it.</span>
                </div>
              ) : (
                <p className="muted">No answer was written here, and this dispute is not waiting for one.</p>
              )}
            </>
          )}
        </Load>
      </Modal>
      {asking}
    </>
  );
}
