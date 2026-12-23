/**
 * _parts.jsx — what the windows of the Connections page share: a row of the list, a form of the fields a service asks
 * for, and the wait while the person signs in at a service in their browser.
 */
import { useState } from 'react';
import { call } from '../../../desktop.js';
import { Badge, Field, Icon, Modal, Picture } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import './connections.css';

export const openOut = (url) => call('open:external', url).catch(() => {});

/** One row: its mark (the service's own, `row.mark`, or its picture), its name, its state and the one thing to do. */
export function Row({ row }) {
  const mark = row.picture ? (
    <Picture
      src={row.picture}
      size={30}
      fallback={row.mark ? <NetworkMark id={row.mark} size={18} /> : <Icon name={row.icon} />}
      fit="contain"
    />
  ) : row.mark ? (
    <NetworkMark id={row.mark} tile size={18} label={row.title} />
  ) : (
    <span className="cn-mark">
      <Icon name={row.icon} />
    </span>
  );
  return (
    <li>
      <div className="ok-row cn-row" data-connection={row.id}>
        {mark}
        <span className="ok-row-words">
          <span className="ok-row-title">{row.title}</span>
          {row.sub && <span className="muted">{row.sub}</span>}
        </span>
        <span className="ok-row-right">
          {row.state && <Badge tone={row.state[1]}>{row.state[0]}</Badge>}
          {row.button && (
            <button type="button" className="btn btn-sm" aria-label={`${row.button}: ${row.title}`} onClick={row.onPress}>
              {row.button}
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

/** `values` and the inputs of `fields` (`{ key, label, hint, secret, optional }`). */
export function useFields(fields) {
  const [values, setValues] = useState({});
  const clean = Object.fromEntries(
    Object.entries(values)
      .map(([k, v]) => [k, v.trim()])
      .filter(([, v]) => v),
  );
  const ready = fields.every((f) => f.optional || clean[f.key]);
  const inputs = fields.map((f) => (
    <Field key={f.key} label={f.optional ? `${f.label} (optional)` : f.label} hint={f.hint}>
      <input
        className="input"
        type={f.secret ? 'password' : 'text'}
        autoComplete="off"
        placeholder={f.placeholder || undefined}
        value={values[f.key] || ''}
        onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
      />
    </Field>
  ));
  return { values: clean, ready, inputs };
}

/**
 * Connecting at the service's own page: a button that opens it in the browser, then "I am done, look again".
 * `start()` answers the address; `look()` answers true once it is connected, or the words of what is still missing.
 */
export function SignInAt({ title, hint, children, start, look, busy, disabled, onClose }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState('');
  return (
    <Modal
      title={title}
      hint={hint}
      onClose={onClose}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button
            type="button"
            className={`btn ${open ? '' : 'btn-primary'}`}
            disabled={busy || disabled}
            onClick={async () => {
              const url = await start();
              if (!url) return;
              setSaid('');
              setOpen(true);
              openOut(url);
            }}
          >
            {open ? 'Open it again' : 'Continue in the browser'} <Icon name="external-link" size={12} />
          </button>
          {open && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                const out = await look();
                if (typeof out === 'string') setSaid(out);
              }}
            >
              I am done, look again
            </button>
          )}
        </div>
      }
    >
      {children}
      {open && <p>Finish in your browser, then come back here.</p>}
      {said && (
        <p className="ok-field-error" role="status">
          {said}
        </p>
      )}
    </Modal>
  );
}
