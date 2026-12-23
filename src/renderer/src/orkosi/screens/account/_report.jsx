/**
 * _report.jsx — one problem report: what was said, where the fix stands, its history, and what can be answered.
 *
 *   GET  /api/bug-reports/mine/:id | /api/bug-reports/team/:id    the report with its `timeline`
 *   POST /api/bug-reports/:id/verify       { verified, comment }   "is the problem gone?"
 *   POST /api/bug-reports/:id/disagree     { comment }             a report that was closed is read again by a person
 *   POST /api/bug-reports/team/:id/action  { action, … }           owners and admins: reply, escalate, duplicate, wont_fix
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Columns, Facts, Field, Load, Modal, Out, Page, Panel, Picture, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines, Note, creditWords } from './_parts.jsx';
import { asksToCheck, historyWords, severityOf, stateOf } from './_reports.js';

export function Report({ id, team, onBack }) {
  const state = useLoad(() => api.get(`/bug-reports/${team ? 'team' : 'mine'}/${id}`), [id, team], { every: 30000 });
  const report = itemOf(state.data);
  return (
    <Page
      title={report?.title || `Report #${id}`}
      hint={report ? `Report #${report.id}, ${fmt.time(report.created_at)}` : ''}
      back={{ label: 'Problem reports', onClick: onBack }}
    >
      <Load state={state}>{() => <Body report={report} team={team} reload={() => state.reload(true)} />}</Load>
    </Page>
  );
}

function Body({ report, team, reload }) {
  const status = stateOf(report.status);
  const said = [
    ['Description', report.description],
    ['Steps to reproduce', report.steps_to_reproduce],
    ['Expected', report.expected_behavior],
    ['What happened instead', report.actual_behavior],
  ].filter(([, words]) => words);
  return (
    <>
      {!team && asksToCheck(report) && <Check report={report} reload={reload} />}
      {report.closing && <Closed report={report} team={team} reload={reload} />}
      <Columns wide>
        <div className="ok-stack">
          <Panel title="The report">
            <div className="ac-stack">
              {said.map(([name, words]) => (
                <div key={name}>
                  <strong>{name}</strong>
                  <div className="ac-text">{words}</div>
                </div>
              ))}
              {report.screenshot_url && <Picture src={report.screenshot_url} alt="Screenshot" fit="contain" />}
            </div>
          </Panel>
          {report.fix_description && (
            <Panel title="The fix" hint={report.fix_deployed_at ? `Live since ${fmt.time(report.fix_deployed_at)}` : undefined}>
              <div className="ac-text">{report.fix_description}</div>
            </Panel>
          )}
          <Panel title="History and replies" flush>
            <Lines
              label="Report history"
              empty="No updates yet. Status changes and replies appear here."
              items={(report.timeline || []).map((e) => ({
                id: e.id,
                icon: e.action.startsWith('repl') ? 'message-circle' : e.action === 'credits_granted' ? 'coins' : 'circle-dot',
                title: historyWords(e),
                sub: e.message || (e.status_label && historyWords(e) !== e.status_label ? e.status_label : ''),
                right: fmt.time(e.created_at),
              }))}
            />
          </Panel>
        </div>
        <div className="ok-stack">
          <Panel title="Where it stands">
            <Facts
              items={[
                [
                  'Status',
                  <Badge key="s" tone={status.tone}>
                    {status.label}
                  </Badge>,
                ],
                ['Severity', severityOf(report)],
                ['Level', report.severity_level],
                [
                  'Page',
                  report.page_url && /^https?:/.test(report.page_url) ? (
                    <Out key="p" href={report.page_url}>
                      {report.page_url}
                    </Out>
                  ) : (
                    report.page_url
                  ),
                ],
                team && ['Reported by', report.reporter_name || report.reporter_email],
                ['Credits earned', Number(report.credits_awarded) ? creditWords(report.credits_awarded) : null],
                ['Confirmed fixed', fmt.time(report.verified_at)],
              ]}
            />
          </Panel>
          {team && <TeamActions report={report} reload={reload} />}
        </div>
      </Columns>
    </>
  );
}

function Check({ report, reload }) {
  const [comment, setComment] = useState('');
  const { run, busy } = useAct();
  const say = async (verified) => {
    const done = verified ? 'Thank you. The fix is confirmed.' : 'The report is open again and goes back to the team.';
    if (await run(() => api.post(`/bug-reports/${report.id}/verify`, { verified, comment: comment.trim() || null }), done)) reload();
  };
  return (
    <Panel title="Is the problem gone?" hint="The fix is live. Try it, then say which it is.">
      <div className="ac-stack">
        <Field label="Comment (optional)">
          <textarea className="input" rows={2} maxLength={4000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => say(true)}>
            It works now
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => say(false)}>
            Still broken
          </button>
        </div>
      </div>
    </Panel>
  );
}

function Closed({ report, team, reload }) {
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState('');
  const { run, busy } = useAct();
  const { closing } = report;
  const send = async () => {
    const sent = await run(
      () => api.post(`/bug-reports/${report.id}/disagree`, { comment: comment.trim() || null }),
      'A person on the team reads it again.',
    );
    if (!sent) return;
    setAsking(false);
    reload();
  };
  return (
    <Note
      title="Why this report was closed"
      action={
        closing.can_disagree &&
        !team && (
          <button type="button" className="btn btn-sm" onClick={() => setAsking(true)}>
            I disagree
          </button>
        )
      }
    >
      {closing.reason} {closing.by === 'automatic' ? 'Decided by an automatic check, not by a person.' : 'Decided by a person on our team.'}
      {asking && (
        <Modal
          title="Ask for another look"
          hint="The report is opened again and a person on the team reads it."
          onClose={() => setAsking(false)}
          onSubmit={send}
          yes="Send"
          busy={busy}
        >
          <Field label="What did we get wrong? (optional)">
            <textarea className="input" rows={4} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
        </Modal>
      )}
    </Note>
  );
}

function TeamActions({ report, reload }) {
  const [message, setMessage] = useState('');
  const [other, setOther] = useState('');
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (body, done) => {
    if (!(await run(() => api.post(`/bug-reports/team/${report.id}/action`, body), done))) return;
    setMessage('');
    setOther('');
    reload();
  };
  const note = message.trim() ? { message: message.trim() } : {};
  const refuse = async () => {
    const yes = await confirm({
      title: 'Mark as not planned?',
      body: 'The report is closed and the person who wrote it is told, with your message.',
      yes: 'Not planned',
      danger: true,
    });
    if (yes) act({ action: 'wont_fix', ...note }, 'Closed as not planned.');
  };
  const escalate = async () => {
    const yes = await confirm({
      title: 'Make this report critical?',
      body: 'It moves to the highest level and Orkosi is alerted at once.',
      yes: 'Escalate',
    });
    if (yes) act({ action: 'escalate', ...note }, 'Escalated.');
  };
  return (
    <Panel title="Answer as the team">
      {asking}
      <div className="ac-stack">
        <Field label="Message to the reporter">
          <textarea className="input" rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <div className="row">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || !message.trim()}
            onClick={() => act({ action: 'reply', ...note }, 'Reply sent.')}
          >
            Reply
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={escalate}>
            Escalate
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={refuse}>
            Not planned
          </button>
        </div>
        <Field label="Same problem as report number">
          <input className="input" inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy || !other}
          onClick={() => act({ action: 'duplicate', duplicate_of: Number(other), ...note }, 'Marked as already reported.')}
        >
          Mark as already reported
        </button>
      </div>
    </Panel>
  );
}
