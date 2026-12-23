/**
 * r2-host-deploy.jsx — a deployment drawn as a timeline, as the website draws it: the strip of its steps
 * (Queued › Build › Push › Roll out › Verify › Live) with where it stands, the line under a row (why it failed, or
 * what a queued one waits for), and the recent versions of production, each a press away from being live again.
 * The rules are r2-host-deploy.js.
 */
import { Badge, Icon, fmt } from '../../kit.jsx';
import { Btn } from './_parts.jsx';
import { TRIGGERS, versionName } from './_words.js';
import { deploymentSteps, errorLine, queueWaitWords, recentLine, rollbackHint } from './r2-host-deploy.js';
import './r2-host.css';

/** The steps of one deployment and where it stands. `small`: inside a row of a table. */
export function Steps({ d, small = false }) {
  const { steps, end } = deploymentSteps(d);
  return (
    <ol className={`r2h-steps ${small ? 'is-small' : ''}`} aria-label="Steps of the deployment">
      {steps.map((s) => (
        <li key={s.key}>
          <span className={`r2h-step is-${s.state}`} data-step={s.key} data-state={s.state}>
            {s.state === 'now' && <Icon name="loader-circle" size={11} className="spin" />}
            {s.state === 'done' && <Icon name="check" size={11} />}
            {s.label}
          </span>
        </li>
      ))}
      {end && (
        <li>
          <Badge tone={end === 'Cancelled' ? 'muted' : 'bad'}>{end}</Badge>
        </li>
      )}
    </ol>
  );
}

/** The line under a version in the list: why it failed, or what it waits for while it is queued. */
export function RowNote({ d }) {
  if (d.error)
    return (
      <span className="r2h-row-note is-bad" title={d.error}>
        {errorLine(d.error)}
      </span>
    );
  const words = queueWaitWords(d.queue);
  return words ? (
    <span className="r2h-row-note" data-queue-state={d.queue?.state || 'unknown'}>
      {words}
    </span>
  ) : null;
}

/**
 * The recent versions of production as cards: the one that is live, and the others with their way back.
 * `versions`: recentVersions() of r2-host-deploy.js; `onRollback(d)` asks first; `held`: a version is on its way.
 */
export function RecentVersions({ versions, onRollback, busy = false, held = false, canAct = true }) {
  if (!versions.length) return null;
  return (
    <section className="ok-panel" aria-label="Recent production versions">
      <header className="ok-panel-head">
        <div>
          <h2>Recent production versions</h2>
          <p className="muted">{recentLine(versions.length)}</p>
        </div>
      </header>
      <div className="ok-panel-body">
        <ol className="r2h-recent">
          {versions.map((d) => (
            <li key={d.id} className={`r2h-recent-card ${d.live ? 'is-live' : ''}`} data-deployment={d.id}>
              <span className="row between">
                <span className="mono muted">#{d.id}</span>
                {d.live ? <Badge tone="ok">Live</Badge> : <Badge>{TRIGGERS[d.trigger] || fmt.words(d.trigger)}</Badge>}
              </span>
              <strong title={versionName(d)}>{versionName(d)}</strong>
              <span className="mono muted" title={d.image_digest || ''}>
                {d.commit_short?.slice(0, 7) || ''}
                {d.digest_short ? ` @${d.digest_short.slice(0, 7)}` : ''}
              </span>
              <span className="muted">
                <Icon name="clock" size={11} /> {fmt.ago(d.finished_at || d.created_at)}
              </span>
              {!d.live && canAct && (
                <span className="ok-actions">
                  <Btn
                    icon={d.instant_rollback ? 'zap' : 'undo-2'}
                    busy={busy || held}
                    title={rollbackHint(d)}
                    onClick={() => onRollback(d)}
                  >
                    {d.instant_rollback ? 'Roll back, instant' : 'Roll back'}
                  </Btn>
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
