/**
 * _parts.jsx — what the settings screens share: one setting on a line (its words at the left, what changes it at the
 * right), a password typed and forgotten, a word typed to confirm, and leaving a session that has ended.
 */
import { useState } from 'react';
import { call } from '../../../desktop.js';
import { api, itemOf } from '../../api.js';
import { Field, Modal } from '../../kit.jsx';
import './settings.css';

export { Note, Pager, Pick } from '../billing/_parts.jsx';
export { count, credits, plural } from '../billing/_words.js';

/** One setting: what it is, a line about it, and the control at the right. */
export const Setting = ({ label, hint, children }) => (
  <div className="st-row">
    <div className="st-words">
      <span>{label}</span>
      {hint && <span className="muted">{hint}</span>}
    </div>
    {children && <div className="st-control">{children}</div>}
  </div>
);

/** A field for a password: never shown, never kept by the app. */
export const Password = ({ value, onChange, name, label, fresh = false }) => (
  <input
    className="input"
    type="password"
    name={name}
    aria-label={label}
    autoComplete={fresh ? 'new-password' : 'current-password'}
    value={value}
    onChange={(e) => onChange(e.target.value)}
  />
);

/**
 * Asks for the words of the thing before it is deleted: the button works only once they are typed as they are shown.
 * @param {{ title: string, words: string, yes: string, busy?: boolean, anyCase?: boolean, onYes: () => void, onClose: () => void, children?: any }} props
 */
export function TypeToConfirm({ title, words, yes, busy = false, anyCase = false, onYes, onClose, children }) {
  const [typed, setTyped] = useState('');
  const plain = (s) => (anyCase ? s.trim().replace(/\s+/g, ' ').toLowerCase() : s.trim());
  return (
    <Modal title={title} onClose={onClose} onSubmit={onYes} yes={yes} danger busy={busy} disabled={!words || plain(typed) !== plain(words)}>
      {children}
      <Field label={`Type "${words}" to confirm`}>
        <input className="input" value={typed} placeholder={words} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      </Field>
    </Modal>
  );
}

/** The session has ended at Orkosi (every device signed out, the account left): the app goes back to its sign-in. */
export const leaveSession = () => call('session:sign-out').catch(() => {});

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** The id of a product's own app, which some routes want in place of its address: the billing lines carry it. */
export async function appIdOf(product) {
  const lines = itemOf(await api.get('/billing/products'))?.lines || [];
  return lines.find((l) => l.slug === product?.slug)?.customer_app_id ?? null;
}
