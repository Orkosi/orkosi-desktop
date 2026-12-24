/**
 * _parts.jsx — what the three billing screens share: a payment page opened in the person's browser (and the way to
 * look again when they come back), turning the pages of a long list, a note, a choice.
 */
import { useState } from 'react';
import { call } from '../../../desktop.js';
import { useOrkosi } from '../../context.js';
import { Icon, useAct } from '../../kit.jsx';
import { count } from './_words.js';
import './billing.css';

/** A line that says something about the page: `tone` info, ok, warn or bad. */
export const Note = ({ tone = 'info', title, children, action }) => (
  <div className={`bl-note is-${tone}`} role="note">
    <Icon name={tone === 'ok' ? 'circle-check' : tone === 'info' ? 'info' : 'circle-alert'} />
    <div>
      {title && <strong>{title}</strong>}
      {children && <span>{children}</span>}
    </div>
    {action}
  </div>
);

export const Pick = ({ value, onChange, options, label, disabled }) => (
  <select className="input select" value={value} aria-label={label} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
    {options.map(([id, words, off]) => (
      <option key={id} value={id} disabled={off || undefined}>
        {words}
      </option>
    ))}
  </select>
);

/** Newer and older rows of a list the server gives page by page. */
export function Pager({ page, size, total, onPage, one, many = `${one}s` }) {
  if (total === null || total === undefined) return null;
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="bl-pager">
      <span className="muted">
        {count(total)} {total === 1 ? one : many}
      </span>
      {pages > 1 && (
        <span className="row">
          <button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => onPage(page - 1)}>
            Previous
          </button>
          <span className="muted">
            Page {page + 1} of {pages}
          </span>
          <button type="button" className="btn btn-sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
            Next
          </button>
        </span>
      )}
    </div>
  );
}

/**
 * Paying is a page of the payment provider: it opens in the person's browser, and the screen waits beside it with
 * "I am done, look again". `ask` answers the address (`{ url, sessionId? }`); `look` reads everything again.
 *   const pay = usePayPage(look);
 *   pay.open(() => api.post('/billing/portal', {}), 'the billing page');  …  {pay.waiting}
 * @param {(sessionId: string|null) => Promise<unknown>} look
 */
export function usePayPage(look) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [open, setOpen] = useState(null); // { url, sessionId, what }
  const start = async (ask, what) => {
    const out = await run(async () => {
      const body = await ask();
      const data = body?.data ?? body;
      if (data?.url) await call('open:external', data.url);
      return data;
    });
    if (out?.url) setOpen({ url: out.url, sessionId: out.sessionId || null, what });
    else if (out && out !== true && !out.effective) toast('Orkosi gave no page to open. Try again.');
    return out;
  };
  const done = async () => {
    if (await run(() => look(open?.sessionId || null).then(() => true))) setOpen(null);
  };
  const waiting = open ? (
    <Note
      title={`${open.what} is open in your browser.`}
      action={
        <span className="row">
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => call('open:external', open.url).catch(() => {})}>
            Open it again <Icon name="external-link" size={12} />
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={done}>
            I am done, look again
          </button>
        </span>
      }
    >
      Finish there, then come back here.
    </Note>
  ) : null;
  return { open: start, busy, waiting };
}
