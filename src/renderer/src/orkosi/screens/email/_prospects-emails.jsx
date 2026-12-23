/**
 * _prospects-emails.jsx: the e-mails written for prospects: read, change, approve, take back, skip.
 * Routes (under /marketing/outbound): GET /messages, PATCH /messages/:id, POST /messages/decide.
 */
import { useState } from 'react';
import { api, listOf, seg, totalOf } from '../../api.js';
import { Badge, Empty, Icon, Load, Modal, Panel, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { MailText, Note, Pager, Text, count } from './_parts.jsx';
import { MESSAGE_FILTERS, MESSAGE_STATUSES, messageOpen, prospectLine, prospectName } from './_prospect-words.js';
import { messageProblems } from './_prospect-forms.js';

const OUT = '/marketing/outbound';
const LIMIT = 10;
const NOTHING = {
  draft: ['Nothing is waiting for you', 'Add prospects to a sequence: their e-mails are written and wait here.'],
  approved: ['Nothing is scheduled', 'An e-mail you approve waits here until its time.'],
  sent: ['Nothing was sent yet', 'E-mails that went out are kept here.'],
  failed: ['Nothing failed', 'An e-mail that could not be delivered shows here, with the reason.'],
  skipped: ['Nothing was skipped', 'E-mails you decide not to send are kept here.'],
};
const when = (m) =>
  ({
    sent: `Sent ${fmt.time(m.sent_at)}.`,
    approved: `Goes out from ${fmt.time(m.due_at)}.`,
    draft: `Would go out from ${fmt.time(m.due_at)}.`,
  })[m.status] || '';

export default function Emails({ changed }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [status, setStatus] = useState('draft');
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(null);
  const state = useLoad(() => api.get(`${OUT}/messages`, { status, limit: LIMIT, offset }), [status, offset]);
  const rows = listOf(state.data);
  const again = () => {
    state.reload(true);
    changed();
  };
  const decide = async (action, list) => {
    if (action === 'approve') {
      const n = count(list.length, 'e-mail', 'e-mails');
      const yes = await confirm({
        title: `Approve ${n}?`,
        body:
          list.length === 1
            ? `It goes to 1 person, ${list[0].email || prospectName(list[0])}, in the sending hours of its sequence. You can take it back until then.`
            : `They go to ${count(new Set(list.map((m) => m.email || m.prospect_id)).size, 'person', 'people')}, in the sending hours of their sequence. You can take them back until then.`,
        yes: `Approve ${n}`,
      });
      if (!yes) return;
    }
    const said = { approve: 'Approved.', unapprove: 'Taken back.', skip: 'Skipped. It is not sent.' }[action];
    if (await run(() => api.post(`${OUT}/messages/decide`, { action, ids: list.map((m) => m.id) }), said)) again();
  };
  return (
    <div className="ok-stack">
      {asking}
      {editing && (
        <EditMail
          mail={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            again();
          }}
        />
      )}
      <div className="row between">
        <Tabs
          items={MESSAGE_FILTERS.map((id) => ({ id, label: MESSAGE_STATUSES[id].label }))}
          value={status}
          onChange={(id) => {
            setStatus(id);
            setOffset(0);
          }}
          label="Which e-mails to show"
        />
        {status === 'draft' && rows.length > 1 && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => decide('approve', rows)}>
            <Icon name="check" /> Approve the {rows.length} shown
          </button>
        )}
      </div>
      <Load
        state={state}
        isEmpty={(b) => !listOf(b).length && !offset}
        empty={
          <Empty icon="mail-check" title={NOTHING[status][0]}>
            {NOTHING[status][1]}
          </Empty>
        }
      >
        {(body) => (
          <>
            {rows.map((m) => {
              const word = MESSAGE_STATUSES[m.status] || { label: fmt.words(m.status), tone: 'muted' };
              return (
                <Panel
                  key={m.id}
                  label={`E-mail to ${prospectName(m)}`}
                  title={
                    <>
                      {prospectName(m)} <Badge tone={word.tone}>{word.label}</Badge>
                    </>
                  }
                  hint={[
                    [prospectLine(m), m.email].filter(Boolean).join(', '),
                    `${m.step_index ? `Follow-up ${m.step_index}` : 'First e-mail'} of ${m.sequence_name}. ${when(m)}`,
                  ].join('. ')}
                  actions={
                    messageOpen(m) && (
                      <>
                        {m.status === 'draft' ? (
                          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => decide('approve', [m])}>
                            Approve
                          </button>
                        ) : (
                          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => decide('unapprove', [m])}>
                            Take back
                          </button>
                        )}
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setEditing(m)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => decide('skip', [m])}>
                          Skip
                        </button>
                      </>
                    )
                  }
                >
                  {m.signal && <p className="muted em-sentence">Why this person: {m.signal}</p>}
                  {m.status === 'sent' && m.test_recipient && (
                    <Note tone="warn">
                      Sent to the test mailbox {m.test_recipient}, not to {m.email || 'the prospect'}: this is a test workspace, so nobody
                      outside received it.
                    </Note>
                  )}
                  {m.error && <Note tone="bad">{m.error}</Note>}
                  <MailText subject={m.subject} text={m.body} />
                </Panel>
              );
            })}
            <Pager offset={offset} limit={LIMIT} shown={rows.length} total={totalOf(body)} onOffset={setOffset} />
          </>
        )}
      </Load>
    </div>
  );
}

function EditMail({ mail, onClose, onSaved }) {
  const { run, busy } = useAct();
  const first = !mail.step_index;
  const [form, setForm] = useState({ subject: mail.subject || '', body: mail.body || '' });
  const problems = messageProblems(form, { first });
  const save = async () => {
    const body = { body: form.body, ...(first || form.subject ? { subject: form.subject } : {}) };
    if (await run(() => api.patch(`${OUT}/messages/${seg(mail.id)}`, body), 'Saved.')) onSaved();
  };
  return (
    <Modal title={`E-mail to ${prospectName(mail)}`} onClose={onClose} onSubmit={save} busy={busy} disabled={problems.length > 0}>
      <div className="ok-form">
        <Text
          label="Subject"
          hint={first ? undefined : 'A follow-up answers in the same conversation, so it can go without one.'}
          value={form.subject}
          onChange={(subject) => setForm({ ...form, subject })}
          maxLength={250}
        />
        <Text
          label="Message"
          rows={12}
          value={form.body}
          onChange={(body) => setForm({ ...form, body })}
          maxLength={5000}
          error={problems[0]}
        />
      </div>
    </Modal>
  );
}
