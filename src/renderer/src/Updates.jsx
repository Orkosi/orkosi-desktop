/**
 * Updates.jsx — the version of this app in use, in Settings: when the app last looked for a newer one, a look now,
 * what it found (the newer version, what is new in it, the one line that installs it on this system, the download
 * page), and whether it looks once a day by itself (main/updates.js). The app never downloads or installs anything
 * by itself: the person runs the line or opens the page.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Setting, Switch } from './SettingRow.jsx';
import { ago } from './Sessions.jsx';
import './customize.css';

/** @param {{ state: any, onState: (s: any) => void, toast: (words: string, kind?: string) => void }} props */
export default function Updates({ state, onState, toast }) {
  const [look, setLook] = useState(undefined); // undefined: not asked yet; null: this copy does not look
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const read = () =>
    call('updates:state')
      .then(setLook)
      .catch(() => setLook(null));
  useEffect(() => {
    read();
    return desktop.on('update:ready', read);
  }, []);
  const lookNow = async () => {
    setBusy(true);
    try {
      await call('updates:check');
      await read();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(look.install);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Could not copy: select the line and copy it yourself.');
    }
  };
  const on = state.updates !== false;
  const found = look?.found || null;
  return (
    <div className="card" aria-label="Updates">
      <h2>Updates</h2>
      <p className="muted">
        Orkosi for desktop {state.version}.{' '}
        {look === null
          ? 'This copy runs from its source folder and does not look for new versions.'
          : look?.lookedAt
            ? `Last looked ${ago(look.lookedAt)}.`
            : look
              ? 'Not looked yet.'
              : ''}
      </p>
      {look && (
        <>
          <Setting
            name="Look for a new version once a day"
            help="One read of the app’s public release page; nothing about you is sent. A newer version is said once, quietly."
          >
            <Switch
              label="Look for a new version once a day"
              checked={on}
              onChange={(wanted) =>
                call('settings:set', { updates: wanted })
                  .then(onState)
                  .then(read)
                  .catch((err) => toast(err.message))
              }
            />
          </Setting>
          <div className="row between">
            <p className={look.problem && !busy ? 'updates-words' : 'muted updates-words'} role="status">
              {busy
                ? 'Looking…'
                : look.problem
                  ? look.problem
                  : found
                    ? `Orkosi ${found.version} is out.`
                    : look.lookedAt
                      ? 'You have the newest version.'
                      : ''}
            </p>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={lookNow}>
              <Icon name={busy ? 'loader-circle' : 'refresh-cw'} className={busy ? 'spin' : ''} /> Look now
            </button>
          </div>
          {found && (
            <div className="updates-found" aria-label={`Orkosi ${found.version}`}>
              {found.notes && (
                <>
                  <h3 className="updates-title">What is new</h3>
                  <p className="updates-notes">{found.notes}</p>
                </>
              )}
              <h3 className="updates-title">How to get it</h3>
              {look.install ? (
                <>
                  <p className="muted">
                    Quit Orkosi, then run this line in a terminal; your folders and conversations are there when the new version opens.
                  </p>
                  <div className="row updates-line">
                    <code className="mono updates-install" aria-label="The one-line install">
                      {look.install}
                    </code>
                    <button type="button" className="btn btn-sm" onClick={copy}>
                      <Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </>
              ) : (
                // (a Linux copy installed from the .deb or as an AppImage: the same kind of file, not a second copy)
                <p className="muted updates-how">{found.how || 'Quit Orkosi, then download the file and open it.'}</p>
              )}
              {found.file && (
                <p className="muted updates-file">
                  The file for this computer is <code className="mono">{found.file}</code>
                  {found.kind === 'installer' ? ' (an installer)' : found.kind === 'archive' ? ' (the app as it is)' : ''}.
                </p>
              )}
              <div className="row end">
                {found.download && (
                  <button type="button" className="btn btn-sm" onClick={() => call('updates:open', 'download')}>
                    <Icon name="download" /> Download
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => call('updates:open', 'notes')}>
                  <Icon name="external-link" /> Open the download page
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
