/**
 * ScheduleRuns.jsx — the last runs of one schedule: when each was, what became of the tool it started, and the way to
 * its terminal while that is open (or to the folder that was made for the run).
 */
import { momentOf } from './ScheduleWhen.jsx';

/** What became of a run's tool, in words. */
export const CAME = { asks: 'asks for you', finished: 'finished', waits: 'waits for you', ended: 'its terminal ended' };

function wordsOf(run) {
  if (run.state === 'missed') return 'Skipped: the app was closed at its time';
  if (run.state === 'failed') return `Could not start: ${run.why || 'no reason given'}`;
  return `Started${run.came ? `, ${CAME[run.came]}` : ''}${run.branch ? ` · ${run.branch}` : ''}`;
}

/** @param {{ runs: any[], onShow: (run: any) => void }} props */
export default function ScheduleRuns({ runs, onShow }) {
  return (
    <ul className="sched-runs" aria-label="Its last runs">
      {runs.map((run) => (
        <li key={`${run.at}-${run.terminal || run.state}`}>
          <span className="sched-run-at">{momentOf(run.at)}</span>
          <span className="sched-run-what">{wordsOf(run)}</span>
          {run.open && (
            <button type="button" className="link" onClick={() => onShow(run)}>
              Show
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
