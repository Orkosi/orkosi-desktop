/**
 * StatusBar.jsx — the line at the foot of the window: what waits for the person and what is at work on this
 * computer, whether the computer is kept awake, how busy it is (and the other computers the person works on), the
 * ports of the folder in front, and a newer version of the app when one is out. Everything on it is a button to the
 * thing it counts. (After the status bar and the resource view of Orca: stablyai/orca, MIT: NOTICE.md.)
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import UsageMeter from './UsageMeter.jsx';
import { call, desktop } from './desktop.js';

const percent = (share) => `${Math.round((share || 0) * 100)}%`;
/** 57874000000 → "53.9" (GB, as the systems count it). */
const gb = (bytes) => {
  const n = bytes / 1024 ** 3;
  return n >= 100 ? String(Math.round(n)) : n.toFixed(1);
};

/** The last minutes of a figure between 0 and 1, as a small line. */
function Spark({ values, label }) {
  const w = 220;
  const h = 26;
  const list = values.length > 1 ? values : [values[0] || 0, values[0] || 0];
  const step = w / (list.length - 1);
  const points = list.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - Math.max(0, Math.min(1, v)) * (h - 4)).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} preserveAspectRatio="none">
      <polyline points={points} fill="none" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const busy = (m) => (m.cpu ?? 0) >= 0.9 || (m.memory?.total ? m.memory.used / m.memory.total >= 0.92 : false);

/** One computer: its name, how it is, its processors and its memory. */
function Computer({ name, where, m, history = null, version = null, error = null }) {
  const memory = m?.memory?.total ? m.memory.used / m.memory.total : null;
  return (
    <section className="computer" aria-label={name}>
      <header>
        <Icon name="monitor" size={15} />
        <span className="computer-name">{name}</span>
        <span className="computer-where">{where}</span>
        <span className="grow" />
        {m && <span className={`computer-state ${busy(m) ? 'is-busy' : ''}`}>{busy(m) ? 'Busy' : 'OK'}</span>}
      </header>
      {error && <p className="computer-error">{error}</p>}
      {m && (
        <div className="computer-figures">
          <div>
            <span className="computer-label">{history ? 'Processors' : 'Load'}</span>
            <strong>{m.cpu === null || m.cpu === undefined ? 'not said' : percent(m.cpu)}</strong>
            {m.cores ? <small>{m.cores === 1 ? '1 core' : `${m.cores} cores`}</small> : null}
            {history && <Spark values={history.map((s) => s.cpu)} label="The processors in use over the last minutes" />}
          </div>
          <div>
            <span className="computer-label">Memory</span>
            <strong>{memory === null ? 'not said' : percent(memory)}</strong>
            {memory !== null && (
              <small>
                {gb(m.memory.used)} / {gb(m.memory.total)} GB
              </small>
            )}
            {history && <Spark values={history.map((s) => s.memory)} label="The memory in use over the last minutes" />}
          </div>
        </div>
      )}
      {version && <footer>Orkosi {version}</footer>}
    </section>
  );
}

/** The computers: this one, read every two seconds while it is looked at, and the others, asked through ssh. */
function Computers({ first }) {
  const [now, setNow] = useState(first);
  const [others, setOthers] = useState({});
  useEffect(() => {
    let live = true;
    const look = () =>
      call('machine:get')
        .then((m) => live && setNow(m))
        .catch(() => {});
    look();
    const timer = setInterval(look, 2000);
    return () => ((live = false), clearInterval(timer));
  }, []);
  const hosts = (now?.others || []).join('\n');
  useEffect(() => {
    if (!hosts) return undefined;
    let live = true;
    const ask = () =>
      hosts.split('\n').forEach((host) =>
        call('machine:other', host)
          .then((m) => live && setOthers((o) => ({ ...o, [host]: { m } })))
          .catch((err) => live && setOthers((o) => ({ ...o, [host]: { error: err.message } }))),
      );
    ask();
    const timer = setInterval(ask, 8000);
    return () => ((live = false), clearInterval(timer));
  }, [hosts]);
  if (!now) return null;
  return (
    <div className="computers" role="dialog" aria-label="Computers">
      <h3>Computers</h3>
      <Computer name={now.name} where="This computer" m={now} history={now.history} version={now.version} />
      {now.others.map((host) => (
        <Computer
          key={host}
          name={host}
          where="Through ssh"
          m={others[host]?.m || null}
          error={others[host]?.error || (others[host] ? null : 'Asking…')}
        />
      ))}
      {!now.others.length && (
        <p className="computers-none">
          No other computer yet. A folder on another computer (the plug over the list of folders) is worked on through your own ssh, and
          that computer is listed here.
        </p>
      )}
    </div>
  );
}

/** The ports the folder in front listens on. */
function Ports({ folder, ports, toast }) {
  return (
    <div className="computers" role="dialog" aria-label="Ports">
      <h3>Ports of this folder</h3>
      {!ports.length && <p className="computers-none">Nothing started in this folder is listening on a port.</p>}
      {ports.map((p) => (
        <div key={p.port} className="port-line">
          <span className="mono">localhost:{p.port}</span>
          <span className="computer-where">{p.name || ''}</span>
          <span className="grow" />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => call('ports:open', { id: folder, port: p.port }).catch((err) => toast(err.message))}
          >
            Open
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * @param {{ state: any, folder: string|null, onState: (s: any) => void, onWork: () => void, toast: (m: string) => void }} props
 *   `folder`: the folder in front in the work on this computer (null on a page of Orkosi)
 */
export default function StatusBar({ state, folder, onState, onWork, toast }) {
  const [terms, setTerms] = useState([]);
  const [machine, setMachine] = useState(null);
  const [ports, setPorts] = useState([]);
  const [update, setUpdate] = useState(null);
  const [hidden, setHidden] = useState(''); // the version whose notice was put away (kept by the app: updates.js)
  const [self, setSelf] = useState(null); // whether this copy puts the newer version in place itself (self-update.js)
  const [open, setOpen] = useState(null); // 'usage' | 'computers' | 'ports' | null
  const bar = useRef(null);

  // the coding tools: read again a moment after any of them says something
  useEffect(() => {
    let live = true;
    let timer = null;
    const load = () =>
      call('term:list')
        .then((list) => live && setTerms(list))
        .catch(() => {});
    const soon = () => (clearTimeout(timer), (timer = setTimeout(load, 200)));
    load();
    const off = ['terminal:activity', 'terminal:exit', 'terminal:started'].map((event) => desktop.on(event, soon));
    return () => ((live = false), clearTimeout(timer), off.forEach((stop) => stop()));
  }, []);
  // this computer: a look every few seconds while the window is in front
  useEffect(() => {
    let live = true;
    const look = () =>
      !document.hidden &&
      call('machine:get')
        .then((m) => live && setMachine(m))
        .catch(() => {});
    look();
    const timer = setInterval(look, 5000);
    return () => ((live = false), clearInterval(timer));
  }, [state.keepAwake]);
  useEffect(() => {
    if (!folder) return setPorts([]);
    let live = true;
    const look = () =>
      !document.hidden &&
      call('ports:list', folder)
        .then((r) => live && setPorts(r?.ports || []))
        .catch(() => live && setPorts([]));
    look();
    const timer = setInterval(look, 6000);
    return () => ((live = false), clearInterval(timer));
  }, [folder]);
  useEffect(() => {
    const read = () =>
      call('updates:state')
        .then((now) => (setUpdate(now?.found || null), setHidden(now?.dismissed || ''), setSelf(now?.self || null)))
        .catch(() => {});
    read();
    const offReady = desktop.on('update:ready', read);
    const offProgress = desktop.on('update:progress', setSelf);
    return () => (offReady(), offProgress());
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => !bar.current?.contains(event.target) && setOpen(null);
    const key = (event) => event.key === 'Escape' && setOpen(null);
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    return () => (window.removeEventListener('mousedown', away), window.removeEventListener('keydown', key));
  }, [open]);

  const tools = terms.filter((t) => t.kind === 'agent' && t.running !== false);
  const working = tools.filter((t) => t.activity === 'working').length;
  const waiting = terms.filter((t) => t.kind === 'agent' && t.activity === 'waiting').length;
  const awake = state.keepAwake === true;
  const toggle = (what) => setOpen((o) => (o === what ? null : what));
  const hide = () => {
    setHidden(update.version);
    call('updates:dismiss', update.version).catch(() => {});
  };
  // the download starts, and Settings opens on the Updates card where it is followed
  const updateNow = () => {
    call('updates:download').catch((err) => toast(err.message));
    call('updates:open', 'settings').catch(() => {});
  };
  return (
    <footer className="status-bar no-drag" ref={bar} aria-label="Status">
      <button type="button" className="status-item" title="The coding tools on this computer: open the work" onClick={onWork}>
        <Icon name="list-todo" size={13} />
        <span>
          {working === 1 ? '1 at work' : `${working} at work`}
          {waiting > 0 && <strong className="status-you"> · {waiting} for you</strong>}
        </span>
      </button>
      <span className="grow" />
      <UsageMeter
        open={open === 'usage'}
        onToggle={() => toggle('usage')}
        onClose={() => setOpen(null)}
        onDetails={() => window.dispatchEvent(new Event('orkosi:usage'))}
        state={state}
        onState={onState}
        toast={toast}
      />
      <button
        type="button"
        className={`status-item ${awake ? 'is-on' : ''}`}
        aria-label="Keep the computer awake while a coding tool works"
        aria-pressed={awake}
        title={
          awake
            ? `The computer is kept awake while a coding tool works${machine?.awake?.held ? ' (held now)' : ''}. Press to turn that off.`
            : 'Keep the computer awake while a coding tool works (the screen may still turn off)'
        }
        onClick={() =>
          call('settings:set', { keepAwake: !awake })
            .then(onState)
            .catch((err) => toast(err.message))
        }
      >
        <Icon name="coffee" size={13} />
      </button>
      <button
        type="button"
        className="status-item"
        aria-label="Computers"
        aria-labelledby="machine-counts"
        aria-expanded={open === 'computers'}
        title="How busy this computer is, and the others you work on"
        onClick={() => toggle('computers')}
      >
        <span hidden id="machine-counts">
          Computers · CPU {machine ? percent(machine.cpu) : 'unavailable'} · {machine?.others?.length || 0} other computers
        </span>
        <Icon name="activity" size={13} />
        <span>{machine ? percent(machine.cpu) : ''}</span>
        <Icon name="server" size={13} />
        <span>{machine?.others?.length || 0}</span>
      </button>
      <button
        type="button"
        className="status-item"
        id="ports-toggle"
        aria-label="Ports"
        aria-labelledby="ports-toggle port-count"
        aria-expanded={open === 'ports'}
        title="The ports the folder in front listens on"
        disabled={!folder}
        onClick={() => toggle('ports')}
      >
        <Icon name="plug" size={13} />
        <span id="port-count">{ports.length}</span>
      </button>
      {update && (
        <button
          type="button"
          className="status-item is-on"
          aria-label="A newer version"
          title={`Orkosi ${update.version} is out`}
          onClick={() => setHidden('')}
        >
          <Icon name="download" size={13} />
          <span>1</span>
        </button>
      )}
      <span className="status-version" title="The version of this app">
        v{state.version}
      </span>
      {open === 'computers' && <Computers first={machine} />}
      {open === 'ports' && <Ports folder={folder} ports={ports} toast={toast} />}
      {update && hidden !== update.version && (
        <aside className="update-card" role="status" aria-label="A newer version">
          <header>
            <strong>A newer version is out</strong>
            <span className="grow" />
            <button type="button" className="icon-btn" aria-label="Not now" onClick={hide}>
              <Icon name="x" size={13} />
            </button>
          </header>
          <p>
            Orkosi {update.version} is{' '}
            {self?.status === 'downloaded' ? 'downloaded' : self?.able ? 'ready to install' : 'ready to download'}.{' '}
            <button type="button" className="link" onClick={() => call('updates:open', 'notes')}>
              Release notes
            </button>
          </p>
          <p className="muted">
            {self?.able
              ? 'Your folders and conversations are kept: they are there when Orkosi opens again as the new version.'
              : 'Your folders and conversations are kept: they are there when the new version opens. Close this one before you open the file.'}
          </p>
          <div className="row end">
            {self?.status === 'downloaded' ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => call('updates:restart').catch((err) => toast(err.message))}
              >
                <Icon name="rotate-cw" size={13} /> Restart to update
              </button>
            ) : self?.able ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={updateNow}>
                <Icon name="download" size={13} /> {self.status === 'downloading' ? 'Downloading…' : 'Update now'}
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => call('updates:open', 'download')}>
                <Icon name="download" size={13} /> {update.download ? 'Download' : 'Open the release'}
              </button>
            )}
          </div>
        </aside>
      )}
    </footer>
  );
}
