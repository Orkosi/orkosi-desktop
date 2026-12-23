/**
 * _social-account-settings.jsx: what a connected account still has to choose before it publishes well: the Pinterest
 * board Pins go to, the privacy of YouTube uploads, the language of Google Business posts. The settings and their
 * choices come from the server; a `select` lists the account's own boards, a `text` setting is typed.
 *
 *   GET   /marketing/social/accounts/:id/options   → { account_id, platform, settings: [{ key, label, type, value, options }] }
 *   PATCH /marketing/social/accounts/:id/settings  { settings: { key: value } } → the account
 */
import { useEffect, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Field, Modal, Skeleton, useAct, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { SOCIAL } from './_social-compose.jsx';
import { changedSettings } from './_social-review.js';

export function AccountSettings({ account, onClose, onSaved }) {
  const base = `${SOCIAL}/accounts/${seg(account.id)}`;
  const options = useLoad(() => api.get(`${base}/options`).then(itemOf), [base]);
  const settings = options.data?.settings || [];
  const [values, setValues] = useState({});
  useEffect(() => {
    setValues(Object.fromEntries((options.data?.settings || []).map((s) => [s.key, s.value ?? ''])));
  }, [options.data]);
  const patch = changedSettings(settings, values);
  const { run, busy } = useAct();
  const save = async () => {
    if (await run(() => api.patch(`${base}/settings`, { settings: patch }), 'Saved.')) onSaved();
  };
  return (
    <Modal
      title={`${networkLabel(account.platform)} settings`}
      hint={`Used for every post published through ${account.display_name || account.handle || 'this account'}.`}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!Object.keys(patch).length}
    >
      <div className="ok-stack">
        <div className="row">
          <NetworkMark id={account.platform} size={18} tile />
          <span className="muted">{account.handle || account.display_name}</span>
        </div>
        {options.loading && <Skeleton lines={2} />}
        {options.error && (
          <p className="cm-note is-bad" role="alert">
            {options.error.message}{' '}
            <button type="button" className="sa-link" onClick={() => options.reload()}>
              Try again
            </button>
          </p>
        )}
        {!options.loading && !options.error && !settings.length && <p className="muted">This account has nothing to set.</p>}
        {settings.map((s) => (
          <Field key={s.key} label={s.label}>
            {s.type === 'select' ? (
              <select
                className="select"
                value={String(values[s.key] ?? '')}
                aria-label={s.label}
                onChange={(e) => setValues((cur) => ({ ...cur, [s.key]: e.target.value }))}
              >
                <option value="">{s.options?.length ? 'Choose…' : 'Nothing to choose from yet'}</option>
                {(s.options || []).map((o) => (
                  <option key={o.id} value={String(o.id)}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="input"
                value={values[s.key] ?? ''}
                aria-label={s.label}
                onChange={(e) => setValues((cur) => ({ ...cur, [s.key]: e.target.value }))}
              />
            )}
          </Field>
        ))}
      </div>
    </Modal>
  );
}
