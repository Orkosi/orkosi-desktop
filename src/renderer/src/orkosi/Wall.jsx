/**
 * Wall.jsx — what a free workspace meets at a limit of its plan, and the two meters that stay in sight before it.
 *
 * The wall is one dialog for every limit: the limit's title, the server's own sentence, the hour the count starts
 * again when it does, and one button with the server's label that opens the plans on the website in the person's
 * browser (the desktop app sells through the website's checkout, never in its own window). The screen then waits
 * beside it with "I am done, look again", as a payment page does; when the server says the limit is lifted, or
 * the plan is no longer free, the wall closes. A refusal whose `action` is null has no button.
 *
 * `useWall()` is held by the place in front (Place.jsx) and handed to every screen through the context as
 * `wall(err)`: `useAct` calls it for each refusal, so a screen that acts through `run` meets the wall without a
 * line of its own; a screen that catches a refusal itself calls `wall(err)` and shows the words otherwise.
 * `openWall(limit)` opens the wall of a limit the limits answer says is reached (a meter, a row of Billing).
 *
 * The meters (`FrameMeters`) are the chat messages and the credits of the day, read from the one limits answer
 * (use-plan-limits.js) and drawn only while the plan is free; a paid plan has no daily count. Nothing is drawn
 * when the server has no limits answer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../desktop.js';
import { Icon } from '../icons.jsx';
import { useOrkosi } from './context.js';
import { Modal, fmt } from './kit.jsx';
import { frameMeters, hrefOf, lifted, wallFromLimit, wallOf } from './plan-limits.js';
import { bumpPlanLimits, readPlanLimits, usePlanLimits } from './use-plan-limits.js';

/** The one wall: `wall` is what plan-limits.js `wallOf` or `wallFromLimit` answered. */
export function WallDialog({ wall, onClose, onLifted }) {
  const { origin, toast } = useOrkosi();
  const [inBrowser, setInBrowser] = useState(false);
  const [busy, setBusy] = useState(false);
  const [same, setSame] = useState(false);
  const href = hrefOf(wall.action, origin);
  const startsAgain = wall.resetsAt ? fmt.time(wall.resetsAt) : '';
  const open = () =>
    call('open:external', href).then(
      () => setInBrowser(true),
      () => toast('The page could not be opened. Try again.'),
    );
  const look = async () => {
    setBusy(true);
    try {
      const answer = await readPlanLimits({ force: true });
      if (lifted(answer, wall.limit)) {
        onLifted?.(answer);
        onClose();
        return;
      }
      setSame(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={wall.title}
      onClose={onClose}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Close
          </button>
          {href && !inBrowser && (
            <button type="button" className="btn btn-primary" onClick={open} data-testid="wall-action">
              {wall.action.label} <Icon name="external-link" size={12} />
            </button>
          )}
          {inBrowser && (
            <>
              <button type="button" className="btn" onClick={open}>
                Open it again <Icon name="external-link" size={12} />
              </button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={look}>
                {busy && <Icon name="loader-circle" className="spin" />} I am done, look again
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="ok-wall" data-testid="plan-wall" data-limit={wall.limit}>
        <p className="ok-wall-words">{wall.message}</p>
        {startsAgain && <p className="muted">It starts again {startsAgain}.</p>}
        {inBrowser && (
          <p className="muted" role="status">
            The plans are open in your browser. Finish there, then come back here.
          </p>
        )}
        {same && (
          <p className="muted" role="status">
            Your plan is the same as before.
          </p>
        )}
      </div>
    </Modal>
  );
}

/**
 * The wall's state for the place in front. `show(err)` opens it for a refusal at a limit and answers whether it
 * did; `open(limit)` opens the wall of a limit of the answer; `shown` is drawn once, beside the screen.
 */
export function useWall(onLifted) {
  const { answer } = usePlanLimits();
  const known = useRef(answer);
  known.current = answer;
  const after = useRef(onLifted);
  after.current = onLifted;
  const [wall, setWall] = useState(null);
  const show = useCallback((err) => {
    const found = wallOf(err, known.current);
    if (!found) return false;
    setWall(found);
    return true;
  }, []);
  const open = useCallback((limit) => {
    const found = wallFromLimit(limit);
    if (!found) return false;
    setWall(found);
    return true;
  }, []);
  const shown = wall ? (
    <WallDialog
      wall={wall}
      onClose={() => setWall(null)}
      onLifted={(next) => {
        bumpPlanLimits();
        after.current?.(next);
      }}
    />
  ) : null;
  return { show, open, shown };
}

/** The chat messages and the credits of the day, in the frame of every screen of a free workspace. */
export function FrameMeters() {
  const { page, go, openWall } = useOrkosi();
  const { answer } = usePlanLimits();
  // (Orkosi's place opened, or another page in front: the counts may have moved since; an older server is not asked again)
  useEffect(() => {
    bumpPlanLimits();
  }, [page?.id]);
  // The provider panel keeps an expired reading as history. The frame only shows current balances.
  const [clock, setClock] = useState(Date.now);
  const now = Math.max(clock, Date.now());
  const meters = frameMeters(answer).filter(({ limit }) => !(Date.parse(limit.resets_at) <= now));
  const next = Math.min(...meters.map(({ limit }) => Date.parse(limit.resets_at)).filter(Number.isFinite));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => {
        setClock(Date.now());
        if (Date.now() >= next) bumpPlanLimits();
      },
      Math.min(2147483647, Math.max(1, next - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [next, clock]);
  if (!meters.length) return null;
  return (
    <div className="ok-meters no-drag" role="group" aria-label="What your plan has left" data-testid="plan-meters">
      {meters.map((m) => (
        <button
          key={m.key}
          type="button"
          className={`chip ${m.tone ? `chip-${m.tone}` : ''}`}
          data-limit={m.key}
          data-tone={m.tone || undefined}
          title={m.reached ? `${m.label}: what to do` : `${m.label}: see your plan`}
          onClick={() => (m.reached && openWall?.(m.limit)) || go('plan')}
        >
          <span className="ok-meter-label">{m.label}</span> {m.words}
        </button>
      ))}
    </div>
  );
}
