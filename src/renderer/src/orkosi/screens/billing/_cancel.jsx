/**
 * _cancel.jsx — "Cancel subscription": why (the reasons Orkosi asks), what (everything, or one product) and what it
 * does, then the button. Nothing ends at once: a subscription runs to the end of what is paid.
 * Routes: GET /billing/cancel-options, POST /billing/cancel-subscription, POST /billing/products/:id/cancel.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Load, Modal, fmt, useAct, useLoad } from '../../kit.jsx';
import { EVERYTHING, PLAN_OWNER_ONLY, cancelledWords, consequenceOf, nameOf, settledWords, targetOf, viewOf } from './_cancel-words.js';
import { usd } from './_words.js';

const TITLE = 'Cancel your subscription?';

export function CancelPlan({ preselect = null, onClose, onDone }) {
  const state = useLoad(() => api.get('/billing/cancel-options'), []);
  if (state.data === undefined)
    return (
      <Modal title={TITLE} onClose={onClose}>
        <Load state={state}>{() => null}</Load>
      </Modal>
    );
  return <Ask options={itemOf(state.data) || {}} preselect={preselect} onClose={onClose} onDone={onDone} />;
}

function Ask({ options, preselect, onClose, onDone }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const view = viewOf(options);
  const reasons = Array.isArray(options.reasons) ? options.reasons : [];
  const [step, setStep] = useState(reasons.length ? 'why' : 'what');
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const known = view.cancellable.some((p) => String(p.customer_app_id) === String(preselect));
  const [choice, setChoice] = useState(known ? String(preselect) : '');
  const target = targetOf(view, choice);

  const closed = {
    forbidden: 'Only a workspace owner or admin can cancel a subscription.',
    owner_only: PLAN_OWNER_ONLY,
    nothing: 'There is no paid subscription on this workspace, so there is nothing to cancel.',
    scheduled: `Your subscription is already set to end${view.end ? ` on ${fmt.date(view.end)}` : ''}. Nothing more is charged after that.`,
  }[view.mode];
  if (closed)
    return (
      <Modal title={TITLE} onClose={onClose}>
        <p>{closed}</p>
      </Modal>
    );

  if (step === 'why')
    return (
      <Modal title={TITLE} hint="Why are you leaving? It helps us, and you can skip it." onClose={onClose} footer={null}>
        <div className="bl-choices" role="radiogroup" aria-label="Why are you leaving?">
          {reasons.map((r) => (
            <label key={r.code} className="bl-choice">
              <input type="radio" name="why" checked={reason === r.code} onChange={() => setReason(r.code)} />
              <span>{r.label}</span>
            </label>
          ))}
        </div>
        <Field label="Anything else (optional)">
          <textarea
            className="input"
            rows={3}
            value={comment}
            maxLength={options.reason_comment_max || undefined}
            onChange={(e) => setComment(e.target.value)}
          />
        </Field>
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Keep my plan
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setReason('');
              setComment('');
              setStep('what');
            }}
          >
            Skip
          </button>
          <button type="button" className="btn btn-primary" disabled={!reason} onClick={() => setStep('what')}>
            Continue
          </button>
        </div>
      </Modal>
    );

  const cancel = async () => {
    const why = reason ? { reason: { code: reason, ...(comment.trim() ? { comment: comment.trim() } : {}) } } : {};
    const out = await run(() =>
      target.scope === 'subscription'
        ? api.post('/billing/cancel-subscription', { immediately: false, ...why })
        : api.post(`/billing/products/${seg(target.product.customer_app_id)}/cancel`, why),
    );
    if (!out) return;
    toast(cancelledWords(view, target, itemOf(out)), 'ok');
    onDone();
  };
  return (
    <Modal
      title={TITLE}
      onClose={onClose}
      onSubmit={cancel}
      yes="Cancel subscription"
      danger
      busy={busy}
      disabled={!target}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Keep my plan
          </button>
          <button type="submit" className="btn btn-danger" disabled={busy || !target}>
            Cancel subscription
          </button>
        </div>
      }
    >
      {view.mode === 'picker' && (
        <div className="bl-choices" role="radiogroup" aria-label="Which product do you want to cancel?">
          <p>Which product do you want to cancel?</p>
          {view.cancellable.map((p) => (
            <label key={p.customer_app_id} className="bl-choice">
              <input
                type="radio"
                name="what"
                checked={choice === String(p.customer_app_id)}
                onChange={() => setChoice(String(p.customer_app_id))}
              />
              <span>
                <strong>{nameOf(p)}</strong>
                <span className="muted">
                  {p.tier_name ? `${p.tier_name} plan, ` : ''}
                  {Number(p.price_cents) > 0 ? `${usd(p.price_cents)} per month` : 'no charge of its own'}
                </span>
              </span>
            </label>
          ))}
          {view.everything && (
            <label className="bl-choice">
              <input type="radio" name="what" checked={choice === EVERYTHING} onChange={() => setChoice(EVERYTHING)} />
              <span>
                <strong>Everything</strong>
                <span className="muted">The subscription of every product in this workspace</span>
              </span>
            </label>
          )}
          {view.settled.map((p) => (
            <p key={p.customer_app_id} className="muted">
              {nameOf(p)}: {settledWords(p)}
            </p>
          ))}
        </div>
      )}
      <p aria-live="polite">
        {consequenceOf(options, view, target) ||
          (view.everything
            ? 'Choose a product, or everything, to see what changes.'
            : `Choose a product to see what changes. ${PLAN_OWNER_ONLY}`)}
      </p>
    </Modal>
  );
}
