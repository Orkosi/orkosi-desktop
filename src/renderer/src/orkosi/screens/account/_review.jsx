/**
 * _review.jsx — one review: the verdict, each finding with what it rests on, the improved version, and the decision
 * on a file that was held.
 *
 *   GET  /api/customer-apps/:appId/reviews/:id           { review, grader, verdict_words }
 *   POST /api/customer-apps/:appId/reviews/:id/approve   publish a held file as it is
 */
import { api, itemOf } from '../../api.js';
import { Badge, Copy, Load, Modal, useAct, useConfirm, useLoad, fmt } from '../../kit.jsx';
import { SEVERITY, askerOf, kindOf, verdictOf, waitsForPerson } from './_library.js';

export function Review({ base, id, canEdit, onClose, onDecided }) {
  const state = useLoad(() => api.get(`${base}/reviews/${id}`), [base, id]);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const { review, grader, verdict_words: words } = itemOf(state.data) || {};
  const approve = async () => {
    const yes = await confirm({
      title: 'Publish this file as it is?',
      body: 'The review stays here with your decision. The file is no longer held.',
      yes: 'Approve',
    });
    if (!yes || !(await run(() => api.post(`${base}/reviews/${id}/approve`), 'Approved. The file is no longer held.'))) return;
    state.reload(true);
    onDecided();
  };
  return (
    <Modal
      title={review ? review.subject || kindOf(review.kind) : 'Review'}
      hint={review ? `${kindOf(review.kind)}, ${askerOf(review)}, ${fmt.time(review.created_at)}` : undefined}
      wide
      onClose={onClose}
    >
      {asking}
      <Load state={state}>
        {() => (
          <div className="ac-stack">
            <div className="row">
              <Badge tone={verdictOf(review).tone}>{verdictOf(review).label}</Badge>
              {grader && <span className="muted">{grader.independent ? 'Independent grader' : 'Not independent: a second opinion'}</span>}
            </div>
            <p>{words}</p>
            {review.summary && <p className="ac-text">{review.summary}</p>}
            {canEdit && waitsForPerson(review) && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={approve}>
                Publish it as it is
              </button>
            )}
            {(review.findings || []).length ? (
              review.findings.map((f, n) => <Finding key={n} finding={f} />)
            ) : (
              <p className="muted">The grader found nothing to change.</p>
            )}
            {review.improved && (
              <div>
                <div className="row between">
                  <strong>Improved version</strong>
                  <Copy text={review.improved} />
                </div>
                <div className="ac-text">{review.improved}</div>
              </div>
            )}
          </div>
        )}
      </Load>
    </Modal>
  );
}

function Finding({ finding: f }) {
  const [label, tone] = SEVERITY[f.severity] || ['Worth fixing', 'muted'];
  const [where, seen] = f.quote ? ['In the text', f.quote] : f.missing ? ['Missing', f.missing] : f.where ? [f.where, f.seen] : [];
  return (
    <div>
      <Badge tone={tone}>{label}</Badge> <strong>{f.issue}</strong>
      {where && (
        <div className="ac-quote">
          {where}: {seen}
        </div>
      )}
      {f.fix && <p>Fix: {f.fix}</p>}
    </div>
  );
}
