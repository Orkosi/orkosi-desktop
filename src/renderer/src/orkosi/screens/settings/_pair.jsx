import { useEffect, useRef, useState } from 'react';
import { call } from '../../../desktop.js';
import { Panel, Field, fmt, useLoad, Load } from '../../kit.jsx';

const actionNames = {
  status: 'Git status',
  branches: 'Branches',
  history: 'Recent commits',
  changes: 'Changed files',
  terminal: 'Test output',
  test: 'Test request',
  stop: 'Stop tests',
};

export function PairComputer() {
  const owner = useRef(crypto.randomUUID());
  const folders = useLoad(() => call('pair:control', { op: 'folders' }), []);
  const [id, select] = useState('');
  const [pair, setPair] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const active = useRef(new Set());
  const turn = useRef(0);
  function close() {
    turn.current++;
    active.current.clear();
    setStopping(false);
    setPair(null);
    setBusy(true);
    const epoch = turn.current;
    void call('pair:control', { op: 'close', owner: owner.current })
      .then((warning) => {
        if (warning && turn.current === epoch) setError(warning);
      })
      .catch(() => {
        if (turn.current === epoch) setError('Could not confirm disconnection. Check the project on this computer.');
      })
      .finally(() => {
        if (turn.current === epoch) setBusy(false);
      });
  }
  async function ask(op, id) {
    // A background poll can overlap a deliberate click. Main serializes the
    // decision against that poll and handles Stop on an independent path.
    const action = op === 'poll' || op === 'stop' ? op : 'decision';
    if (active.current.has(action) || (action === 'poll' && active.current.size)) return;
    active.current.add(action);
    const epoch = turn.current;
    if (action === 'decision') setBusy(true);
    if (action === 'stop') setStopping(true);
    setError('');
    try {
      const result = await call('pair:control', { op, id, owner: owner.current });
      if (turn.current === epoch) setPair(result);
    } catch (err) {
      if (turn.current === epoch) {
        turn.current++;
        active.current.clear();
        setBusy(false);
        setStopping(false);
        setPair(null);
        setError(err.message);
      }
    } finally {
      if (turn.current === epoch) {
        active.current.delete(action);
        if (action === 'decision') setBusy(false);
        if (action === 'stop') setStopping(false);
      }
    }
  }
  useEffect(() => {
    const key = owner.current;
    const lost = () => close();
    window.addEventListener('pagehide', lost);
    return () => {
      window.removeEventListener('pagehide', lost);
      void call('pair:control', { op: 'close', owner: key }).catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (!pair) return undefined;
    const timer = setTimeout(() => ask('poll'), 3000);
    return () => clearTimeout(timer);
  }, [pair]);
  return (
    <Panel
      title="Paired computer"
      hint="Use Orkosi on the web or your phone to check this computer’s Git folder and request tests. Leaving this page ends sharing."
    >
      <div className="ok-stack">
        {(error || pair?.warning) && <p role="alert">{error || pair.warning}</p>}
        {!pair ? (
          <Load state={folders}>
            {(rows) =>
              rows.length ? (
                <>
                  <Field label="Local Git folder">
                    <select
                      value={id}
                      className="input"
                      aria-label="Local Git folder"
                      disabled={busy}
                      onChange={(event) => select(event.target.value)}
                    >
                      <option value="">Choose a folder</option>
                      {rows.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.dir}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div>
                    <button type="button" className="btn btn-primary" disabled={busy || !id} onClick={() => ask('start', id)}>
                      Create pairing code
                    </button>
                  </div>
                </>
              ) : (
                <p className="muted">Open a local Git folder in Build, then return here to pair it.</p>
              )
            }
          </Load>
        ) : (
          <>
            <strong className="pair-path">{pair.dir}</strong>
            {pair.state === 'waiting' && (
              <>
                <p>On the other device, open Security in the same workspace and enter this one-time code within two minutes.</p>
                <strong className="pair-code" aria-label="Pairing code">
                  {pair.code?.match(/.{1,4}/g)?.join(' ')}
                </strong>
              </>
            )}
            {pair.state === 'pending' && (
              <>
                <p>
                  {pair.device} wants to connect. Only approve a connection you started. For up to 15 minutes it can see file names,
                  branches and commit summaries. Test runs need separate approval.
                </p>
                <div>
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => ask('approve')}>
                    Approve connection
                  </button>
                </div>
              </>
            )}
            {pair.state === 'connected' && (
              <>
                <p role="status">
                  {pair.device} connected until {fmt.time(pair.expiresAt)}
                  {pair.last ? ' · Last request · ' + actionNames[pair.last] : ''}
                </p>
                {pair.approval && (
                  <>
                    <p role="alert">
                      Run npm test in this folder? Only do this for a trusted project. Its test script runs on this computer and the other
                      device can read the output, which may contain private information.
                    </p>
                    <div className="row">
                      <button type="button" className="btn" disabled={busy} onClick={() => ask('decline', pair.approval)}>
                        Decline
                      </button>
                      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => ask('accept', pair.approval)}>
                        Run tests and share output
                      </button>
                    </div>
                  </>
                )}
                {pair.running && (
                  <div>
                    <button type="button" className="btn" disabled={stopping} onClick={() => ask('stop')}>
                      {stopping ? 'Stopping tests…' : 'Stop tests'}
                    </button>
                  </div>
                )}
              </>
            )}
            <div>
              <button type="button" className="btn" onClick={close}>
                Disconnect
              </button>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
