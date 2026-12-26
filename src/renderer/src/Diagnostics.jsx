/**
 * Diagnostics.jsx — the card of Settings for the day something breaks: the log the app keeps on this computer (how
 * big, what it last said), "Export diagnostics" (one zip saved where the person chooses, to send to support), the
 * folder of the log, and the log emptied. The switch that would post a crash report to Orkosi is drawn only when
 * the app knows a route for it (main/diagnostics.js SEND_ROUTE): there is none yet.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Setting, Switch } from './SettingRow.jsx';
import { ago } from './Sessions.jsx';
import './diagnostics.css';

/** 0 → "nothing yet", 900 → "900 bytes", 34000 → "33 KB", 2500000 → "2.4 MB". */
export const sizeWords = (bytes) => {
  if (!bytes) return 'nothing yet';
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

/** @param {{ state: any, onState: (s: any) => void, toast: (words: string, kind?: string) => void }} props */
export default function Diagnostics({ state, onState, toast }) {
  const [diag, setDiag] = useState(null);
  const [busy, setBusy] = useState(false);
  const read = useCallback(
    () =>
      call('diag:state')
        .then(setDiag)
        .catch(() => setDiag(null)),
    [],
  );
  useEffect(() => {
    read();
  }, [read]);
  const exportNow = async () => {
    setBusy(true);
    try {
      const saved = await call('diag:export');
      if (saved) toast(`Diagnostics saved: ${saved.file}`, 'ok');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const clear = () =>
    call('diag:clear')
      .then((next) => (setDiag(next), toast('The log was emptied.', 'ok')))
      .catch((err) => toast(err.message));
  return (
    <div className="card" aria-label="Diagnostics">
      <h2>Diagnostics</h2>
      <p className="muted">
        When something goes wrong, the app writes it down on this computer: errors of the app, of its window and of its terminals. Nothing
        in it leaves this computer unless you export it and send it yourself.
      </p>
      <Setting
        name="Export diagnostics"
        help="One zip to send to support: the app's version and system, the log, and your settings. Without any key, token, e-mail address, chat or file of yours."
      >
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !diag} onClick={exportNow}>
          <Icon name={busy ? 'loader-circle' : 'package'} className={busy ? 'spin' : ''} /> Export diagnostics
        </button>
      </Setting>
      <Setting
        name="The log on this computer"
        help={
          diag ? (
            <span className="diag-words" role="status">
              {diag.bytes
                ? `${sizeWords(diag.bytes)} in ${diag.files === 1 ? 'one file' : `${diag.files} files`}.`
                : 'Nothing written yet.'}{' '}
              {diag.last ? `Last line ${ago(diag.last.at)}: ${diag.last.message}` : ''}
              {diag.lastCrashAt ? ` The window last stopped working ${ago(diag.lastCrashAt)}.` : ''}
            </span>
          ) : (
            'Looking…'
          )
        }
      >
        <span className="row">
          <button type="button" className="btn btn-sm" onClick={() => call('diag:reveal').catch((err) => toast(err.message))}>
            <Icon name="folder-open" /> Show the folder
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={!diag?.bytes} onClick={clear}>
            <Icon name="trash-2" /> Empty the log
          </button>
        </span>
      </Setting>
      {diag?.sendRoute && (
        <Setting
          name="Send crash reports to Orkosi"
          help="After the window stops working, the same report as the export, with the same things left out, is sent to Orkosi. Off unless you turn it on."
        >
          <Switch
            label="Send crash reports to Orkosi"
            checked={state.crashReports === true}
            onChange={(on) =>
              call('settings:set', { crashReports: on })
                .then(onState)
                .then(read)
                .catch((err) => toast(err.message))
            }
          />
        </Setting>
      )}
    </div>
  );
}
