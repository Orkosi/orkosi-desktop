/** _log.jsx — the lines a server wrote, each with its moment; one that reports an error is in red. */
import { readLine } from './_log-lines.js';

const clock = (t) =>
  new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** `events`: `[{ at, message }]` as the server answered them. */
export function Log({ events, empty, label }) {
  const lines = events.map(readLine).filter(Boolean);
  if (!lines.length) return <p className="ok-none muted">{empty}</p>;
  return (
    <ol className="an-log" aria-label={label}>
      {lines.map((line, n) => (
        <li key={`${line.t}${n}`} className={line.level === 'error' ? 'is-error' : ''}>
          <span className="muted">{clock(line.t)}</span>
          <span>{line.words}</span>
        </li>
      ))}
    </ol>
  );
}
