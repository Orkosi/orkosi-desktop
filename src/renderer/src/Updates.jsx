/**
 * Updates.jsx — the version of this app in use, in Settings: when the app last looked for a newer one, a look now,
 * what it found (the newer version, what is new in it) and whether it looks once a day by itself (main/updates.js).
 * A copy that can replace itself (main/self-update.js: a signed Mac app, the Windows installer's, the Linux
 * AppImage) downloads the newer version here, shows how far it is, and puts it in place at "Restart to update".
 * One that cannot says why in one line and offers the download as before: the one line that installs it on this
 * system, and the download page.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Setting, Switch } from './SettingRow.jsx';
import { ago } from './Sessions.jsx';
import './customize.css';

/** 1234567 → "1.2 MB" (one decimal under 10 MB, none above). */
export const megabytes = (bytes) => {
  const mb = (Number(bytes) || 0) / 1048576;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
};

/** The download and install of the newer version, for a copy that can. @param {{ self: any, version: string, toast: Function }} props */
function SelfUpdate({ self, version, toast }) {
  const act = (what) => () => call(what).catch((err) => toast(err.message));
  if (self.status === 'downloading') {
    return (
      <div className="updates-progress" aria-label="The download">
        <progress value={self.percent} max={100} aria-label={`Downloading Orkosi ${self.version || version}`} />
        <div className="row between">
          <p className="muted updates-words" role="status">
            Downloading Orkosi {self.version || version}… {self.total ? `${megabytes(self.transferred)} of ${megabytes(self.total)}` : ''}
          </p>
          <button type="button" className="btn btn-sm" onClick={act('updates:cancel')}>
            <Icon name="x" /> Cancel
          </button>
        </div>
      </div>
    );
  }
  if (self.status === 'downloaded') {
    return (
      <div className="row between">
        <p className="updates-words" role="status">
          Orkosi {self.version || version} is downloaded. It is put in place when Orkosi restarts; your folders and conversations are kept.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={act('updates:restart')}>
          <Icon name="rotate-cw" /> Restart to update
        </button>
      </div>
    );
  }
  return (
    <>
      {self.problem ? (
        <p className="updates-problem" role="alert">
          {self.problem}
        </p>
      ) : (
        <p className="muted">Orkosi downloads it and puts it in place when it restarts. Your folders and conversations are kept.</p>
      )}
      <div className="row end">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => call('updates:open', 'notes')}>
          <Icon name="external-link" /> Open the download page
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={act('updates:download')}>
          <Icon name={self.problem ? 'refresh-cw' : 'download'} /> {self.problem ? 'Try again' : 'Download and install'}
        </button>
      </div>
    </>
  );
}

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
    const offReady = desktop.on('update:ready', read);
    // the download as it goes: what the app sends is the whole of `self`
    const offProgress = desktop.on('update:progress', (self) => setLook((l) => (l ? { ...l, self } : l)));
    return () => (offReady(), offProgress());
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
  const self = look?.self || null;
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
              {self?.able ? (
                <SelfUpdate self={self} version={found.version} toast={toast} />
              ) : (
                <>
                  {self?.why && (
                    <p className="muted updates-why" aria-label="Why this copy does not update itself">
                      {self.why}
                    </p>
                  )}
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
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
