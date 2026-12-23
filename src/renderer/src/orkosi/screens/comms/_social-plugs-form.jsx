/**
 * _social-plugs-form.jsx: writing a plug or changing one: what is counted, the number to reach, in how much time,
 * and what happens then (a comment under the post, or a repost from another account of the same network).
 * A standing rule watches every post of one account; a saved plug keeps what it watches and only its trigger and
 * its action change. What a network cannot do is never offered silently: the action is shown off with the
 * network's own reason under it (`options`: GET /plugs/options).
 */
import { useState } from 'react';
import { networkLabel } from '../../network-marks.js';
import { Field, Modal } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import {
  PLUG_ACTIONS,
  WINDOW_UNITS,
  actionUnavailableReason,
  defaultAction,
  handleOf,
  plugBody,
  plugCapable,
  plugForm,
  plugFormProblem,
  plugUnavailableReason,
  repostCandidates,
  startingPlugForm,
} from './_social-automation.js';
import { Choices, accountChoices } from './_social-auto-parts.jsx';

/** `onSave(body)` does the saving; `plug` is the one being changed, or null for a new standing rule. */
export function PlugDialog({ plug = null, accounts = [], options, onSave, onClose }) {
  const networks = options?.networks || [];
  const metrics = options?.metrics || [];
  const byPlatform = Object.fromEntries(networks.map((n) => [n.platform, n]));
  const active = accounts.filter((a) => !a.status || a.status === 'active');
  const [form, setForm] = useState(() => (plug ? plugForm(plug) : startingPlugForm({ mode: 'account', accounts, networks })));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (value) => setForm((cur) => ({ ...cur, [key]: value }));

  const account = active.find((a) => String(a.id) === form.accountId) || null;
  const platform = plug?.platform || account?.platform || '';
  const option = byPlatform[platform];
  const watchedId = plug?.account_id || form.accountId || null;
  const candidates = repostCandidates(accounts, platform, watchedId);
  const actionReason = (action) => {
    if (!option) return null;
    const refused = actionUnavailableReason(option, action);
    if (refused) return refused;
    if (action === 'repost' && candidates.length === 0)
      return `Connect a second ${option.label} account to repost from: an account cannot repost its own post.`;
    return null;
  };
  // Watching another account: keep the action when its network has it, else take the first one it has.
  const watch = (id) => {
    const next = byPlatform[active.find((a) => String(a.id) === id)?.platform];
    setForm((cur) => ({
      ...cur,
      accountId: id,
      action: actionUnavailableReason(next, cur.action) || !cur.action ? defaultAction(next) : cur.action,
      repostAccountId: '',
    }));
  };
  const filled = { ...form, platform };
  const needsAccount = !plug;
  const problem =
    plugFormProblem(filled, option, { needsAccount, maxWindowHours: options?.max_window_hours }) ||
    (form.action === 'repost' ? actionReason('repost') : null);
  const capable = active.filter((a) => plugCapable(byPlatform[a.platform]));
  const unavailable = [...new Set(active.map((a) => a.platform))]
    .filter((id) => !plugCapable(byPlatform[id]))
    .map((id) => ({ id, reason: plugUnavailableReason(byPlatform[id]) }));
  const commentMax = option?.comment_max_chars || null;
  const submit = async () => {
    setTouched(true);
    if (problem) return;
    setBusy(true);
    setError('');
    try {
      await onSave(plug ? plugBody(filled) : { ...plugBody(filled), platform, account_id: Number(form.accountId) });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={plug ? 'Change the plug' : 'New plug'}
      hint="When a post of this account does well, a comment or a repost follows by itself. It applies to posts published from now on, once per post."
      yes="Save plug"
      busy={busy}
      disabled={touched && Boolean(problem)}
      onClose={onClose}
      onSubmit={submit}
    >
      {plug ? (
        <Field label="Watches">
          <span>
            {plug.scope === 'post' ? 'One post on' : 'Every post of'} {networkLabel(plug.platform)}{' '}
            {handleOf(plug.account_handle, plug.account_name)}
          </span>
        </Field>
      ) : (
        <Field
          label="Watch every post of"
          hint={unavailable.length ? unavailable.map((n) => `${networkLabel(n.id)} is not offered: ${n.reason}`).join(' ') : undefined}
        >
          {capable.length ? (
            <select className="select" value={form.accountId} onChange={(e) => watch(e.target.value)}>
              <option value="">Choose an account</option>
              {accountChoices(capable).map((o) => (
                <option key={o.id} value={String(o.id)}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="muted">No account a plug can work on.</span>
          )}
        </Field>
      )}
      <fieldset className="ok-field sa-fieldset">
        <span className="ok-field-label">When a post reaches</span>
        <div className="sa-two">
          <Field label="How many">
            <input className="input" type="number" min={1} value={form.threshold} onChange={(e) => set('threshold')(e.target.value)} />
          </Field>
          <Field label="Of what">
            <Pick
              label="Of what"
              value={form.metric}
              onChange={set('metric')}
              options={metrics.map((m) => ({ id: m.id, label: m.label }))}
            />
          </Field>
          <Field label="Within">
            <input className="input" type="number" min={1} value={form.windowValue} onChange={(e) => set('windowValue')(e.target.value)} />
          </Field>
          <Field label="Hours or days">
            <Pick
              label="Hours or days"
              value={form.windowUnit}
              onChange={set('windowUnit')}
              options={WINDOW_UNITS.map((u) => ({ id: u.value, label: u.label }))}
            />
          </Field>
        </div>
        <span className="muted">The time counts from the moment the post is published.</span>
      </fieldset>
      <fieldset className="ok-field sa-fieldset">
        <span className="ok-field-label">Then</span>
        <Choices
          name="Then"
          value={form.action}
          onChange={set('action')}
          disabled={!option}
          options={PLUG_ACTIONS.map((a) => ({ value: a.value, label: a.label, off: actionReason(a.value) }))}
        />
      </fieldset>
      {form.action === 'comment' && (
        <Field
          label="Comment"
          hint={commentMax ? `${form.commentText.trim().length} of ${commentMax} characters on ${option.label}.` : undefined}
          error={
            commentMax && form.commentText.trim().length > commentMax
              ? `Too long for ${option.label}: at most ${commentMax} characters.`
              : undefined
          }
        >
          <textarea
            className="textarea input"
            rows={3}
            value={form.commentText}
            placeholder="The link is here: https://…"
            onChange={(e) => set('commentText')(e.target.value)}
          />
        </Field>
      )}
      {form.action === 'repost' && candidates.length > 0 && (
        <Field label="Repost from">
          <select className="select" value={form.repostAccountId} onChange={(e) => set('repostAccountId')(e.target.value)}>
            <option value="">Choose an account</option>
            {accountChoices(candidates).map((o) => (
              <option key={o.id} value={String(o.id)}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Name (optional)">
        <input
          className="input"
          maxLength={120}
          value={form.name}
          placeholder="Link in the comments"
          onChange={(e) => set('name')(e.target.value)}
        />
      </Field>
      {touched && problem && (
        <p className="cm-note is-bad" role="alert">
          {problem}
        </p>
      )}
      {error && (
        <p className="cm-note is-bad" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
