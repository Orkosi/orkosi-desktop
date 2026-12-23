/**
 * _blog-runs.jsx — the articles Orkosi is writing right now, on top of the list: each with its title, the phase it
 * is in and how far it is (the run's own count of steps, never a clock). The draft takes its place in the list when
 * it is done. A run that ended without an article stays here with the reason until it is dismissed (kept on this
 * computer): nothing was charged for it. Nothing is drawn when nothing is being written and nothing failed.
 *
 *   GET /api/marketing/blog/jobs?product_slug   `{ jobs }`, asked again every 4 s only while one is queued or running
 *
 *   const runs = useBlogRuns(productSlug, { reloadKey, onWritten });   { jobs, active, error, reload }
 *   <Runs jobs={runs.jobs} />
 *   <RunBar job={job} />   the bar and the figure alone (the run stage of the generate window uses it too)
 */
import { useEffect, useRef, useState } from 'react';
import { api, listOf } from '../../api.js';
import { Badge, Icon, Meter, useLoad } from '../../kit.jsx';
import { FREE_FROM_ORKOSI, SOURCE_WORDS, isActive, isFreeFromOrkosi, runView, writingLine } from './_blog-model.js';

const POLL_MS = 4000;
const DISMISSED_KEY = 'orkosi.blog.runs.dismissed';
const NONE = Object.freeze([]);

function readDismissed() {
  try {
    const list = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]');
    return Array.isArray(list) ? list.map(Number) : [];
  } catch {
    return [];
  }
}

/**
 * @param {string} productSlug
 * @param {{ reloadKey?: number, onWritten?: (job: object) => void }} [o]
 *   `onWritten` is called once for a run this page saw being written when its article is there
 */
export function useBlogRuns(productSlug, { reloadKey = 0, onWritten } = {}) {
  const [active, setActive] = useState(false);
  const read = useLoad(() => api.get('/marketing/blog/jobs', { product_slug: productSlug }), [productSlug, reloadKey], {
    every: active ? POLL_MS : 0,
  });
  const jobs = read.data === undefined ? NONE : listOf(read.data, 'jobs');
  const going = jobs.some(isActive);
  useEffect(() => setActive(going), [going]);

  const seen = useRef(new Map());
  const written = useRef(onWritten);
  written.current = onWritten;
  useEffect(() => {
    for (const job of jobs) {
      const before = seen.current.get(job.id);
      seen.current.set(job.id, job.status);
      if ((before === 'queued' || before === 'running') && job.status === 'done') written.current?.(job);
    }
  }, [jobs]);
  return { jobs, active: going, error: read.error, reload: read.reload };
}

export function RunBar({ job }) {
  const view = runView(job);
  return (
    <div className="bl-run-bar">
      <Meter value={view.percent} of={100} tone={view.state === 'done' ? 'ok' : 'info'} />
      <span>{view.percent}%</span>
    </div>
  );
}

function Run({ job, onDismiss }) {
  const view = runView(job);
  const failed = view.state === 'failed';
  const title = job.title || 'An article without a title yet';
  return (
    <li className="bl-run" data-run={view.state}>
      <div className="bl-run-head">
        <Icon name={failed ? 'triangle-alert' : 'loader'} />
        <strong>{title}</strong>
        <Badge tone={failed ? 'warn' : 'info'} status={job.status}>
          {failed ? 'Not written' : view.phase || (view.state === 'waiting' ? 'Waiting its turn' : 'Writing')}
        </Badge>
        {failed && (
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Dismiss: ${title}`} onClick={() => onDismiss(job)}>
            <Icon name="x" />
          </button>
        )}
      </div>
      <span className="muted">
        {failed ? view.words : [isFreeFromOrkosi(job) ? FREE_FROM_ORKOSI : SOURCE_WORDS[job.source], view.words].filter(Boolean).join(', ')}
      </span>
      {!failed && <RunBar job={job} />}
    </li>
  );
}

/** @param {{ jobs: object[] }} props the runs of the product, as the API lists them */
export function Runs({ jobs }) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const shown = (jobs || []).filter((job) => isActive(job) || (job.status === 'failed' && !dismissed.includes(Number(job.id))));
  if (!shown.length) return null;
  const writing = writingLine(shown);
  const dismiss = (job) => {
    const next = [...dismissed, Number(job.id)].slice(-50);
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      /* the choice just does not survive a reload */
    }
  };
  return (
    <section className="ok-panel is-flush" aria-label="Articles being written">
      {writing && (
        <p className="bl-runs-note muted" role="status">
          {writing} in the background. You can leave this page: the draft appears here when it is done.
        </p>
      )}
      <ul className="bl-runs">
        {shown.map((job) => (
          <Run key={job.id} job={job} onDismiss={dismiss} />
        ))}
      </ul>
    </section>
  );
}
