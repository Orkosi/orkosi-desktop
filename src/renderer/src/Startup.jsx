import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call, desktop } from './desktop.js';
import { Mark } from './icons.jsx';
import { unsavedDrafts } from './unsaved.js';
import './startup.css';

// Keep the window mounted on retry. It may already hold a pending app link or a draft from a previous workspace.
export function useStartup(setDrafts) {
  const [state, setState] = useState(null);
  const [session, setSession] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState(null);
  const stageKey = state ? `${state.environment.id}:${state.environment.origin}` : null;
  const who = session?.stage === stageKey ? session.who : null;
  // Other screens also pass setWho to asynchronous actions. A result from the old environment
  // must never replace a newer session after the user switches environments.
  const activeStage = useRef(stageKey);
  useLayoutEffect(() => {
    activeStage.current = stageKey;
  }, [stageKey]);
  const setWho = useCallback(
    (next) => {
      if (stageKey === activeStage.current) setSession({ stage: stageKey, who: next });
    },
    [stageKey],
  );
  const refresh = useCallback(
    () =>
      call('app:state')
        .then(setState)
        .catch(() => {}), // A background refresh can keep the last good settings.
    [],
  );
  useEffect(() => desktop.on('app:tab', (tab) => setState((s) => (s ? { ...s, tab } : s))), []);

  useEffect(() => {
    let current = true;
    const stop = stageKey
      ? desktop.on('session:changed', (next) => {
          current = false; // A sign-in or workspace change supersedes the pending session read.
          if (next.workspaceChanged || !next.signedIn) {
            const edits = unsavedDrafts();
            if (edits.length) setDrafts((existing) => [...existing, ...edits]);
          }
          setWho(next);
          refresh();
        })
      : null;
    call(stageKey ? 'session:state' : 'app:state')
      .then((value) => {
        if (!current) return;
        if (stageKey) {
          setWho(value);
          refresh();
        } else {
          setState(value);
        }
      })
      .catch(() => {
        if (current) setFailure({ stageKey, attempt });
      });
    return () => {
      current = false;
      stop?.();
    };
  }, [stageKey, attempt, refresh, setWho, setDrafts]);

  const failed = failure?.stageKey === stageKey && failure.attempt === attempt;
  const retry = () => setAttempt((n) => n + 1);
  return { state, setState, who, setWho, refresh, stageKey, failed, retry, attempt };
}

export function Startup({ settingsReady, failed, retry }) {
  // A slow connection can still recover on its own. Offer a retry without starting a loop of new requests.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (failed) return;
    const timer = setTimeout(() => setSlow(true), 10000);
    return () => clearTimeout(timer);
  }, [failed]);
  const progress = settingsReady ? 'Checking your session…' : 'Opening Orkosi…';
  const problem = settingsReady ? 'Orkosi couldn’t check your session.' : 'Orkosi couldn’t read your settings.';
  return (
    <div className="boot drag">
      <Mark size={48} />
      <h2 role="status">{failed ? problem : progress}</h2>
      {slow && !failed && <p className="muted">This is taking longer than usual. You can wait or try again.</p>}
      {(failed || slow) && (
        <button type="button" className="btn btn-primary" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
