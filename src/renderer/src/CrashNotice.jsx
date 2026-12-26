/**
 * CrashNotice.jsx — the quiet card at the foot of the window after the window's process stopped and was opened again
 * (main/diagnostics.js wrote it down and reloaded the window): what happened, in one sentence, and the export of the
 * diagnostics one press away. "Not now" puts it away for that crash; the card is back only after another one.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import './diagnostics.css';

/** @param {{ toast: (words: string, kind?: string) => void }} props */
export default function CrashNotice({ toast }) {
  const [crash, setCrash] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call('diag:state')
      .then((now) => setCrash(now?.crash || null))
      .catch(() => {});
  }, []);
  if (!crash) return null;
  const dismiss = () =>
    call('diag:dismiss')
      .then(() => setCrash(null))
      .catch(() => setCrash(null));
  const exportNow = async () => {
    setBusy(true);
    try {
      const saved = await call('diag:export');
      if (saved) {
        toast(`Diagnostics saved: ${saved.file}`, 'ok');
        await dismiss();
      }
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside className="crash-card" role="status" aria-label="The window stopped working">
      <header>
        <Icon name="circle-alert" size={14} className="warn" />
        <strong>The window stopped working</strong>
        <span className="grow" />
        <button type="button" className="icon-btn" aria-label="Not now" onClick={dismiss}>
          <Icon name="x" size={13} />
        </button>
      </header>
      <p>It was opened again, and your folders and conversations are as they were.</p>
      <p className="muted">
        If it happens again, export the diagnostics and send the file to support@orkosi.com. The file holds the app’s log and settings and
        none of your keys, chats or files.
      </p>
      <div className="row end">
        <button type="button" className="btn btn-sm btn-ghost" onClick={dismiss}>
          Not now
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={exportNow}>
          <Icon name={busy ? 'loader-circle' : 'package'} size={13} className={busy ? 'spin' : ''} /> Export diagnostics
        </button>
      </div>
    </aside>
  );
}
