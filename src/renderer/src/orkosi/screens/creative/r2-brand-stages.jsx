/**
 * r2-brand-stages.jsx — the run of a piece being made, drawn: the stages as a rail (done, live, to come), the share of
 * the way as a meter, the words of the stage and what to expect. The list of pieces says what it holds above its
 * tiles. r2-brand-generating.js says the stages, the hint and the counts; this only draws them.
 */
import { Icon, Meter, Skeleton } from '../../kit.jsx';
import { resultCounts, stagesOf, summaryLine, waitHint } from './r2-brand-generating.js';
import './r2-brand-creative.css';

const GLYPH = { done: 'circle-check', live: 'loader-circle', todo: 'circle-dashed' };

/** Every stage of the run with its mark; the live one is named for a screen reader as the current step. */
export function StageRail({ kind, row, small = false }) {
  const stages = stagesOf(kind, row);
  return (
    <ol className={`r2-stages ${small ? 'is-small' : ''}`} aria-label="Stages of the run">
      {stages.map((s) => (
        <li key={s.id} className="r2-stage" data-state={s.state} aria-current={s.state === 'live' ? 'step' : undefined}>
          <Icon name={GLYPH[s.state]} size={small ? 11 : 13} className={s.state === 'live' ? 'spin' : ''} />
          {s.label}
        </li>
      ))}
    </ol>
  );
}

/**
 * The whole run on a piece's own page: the meter, the stage words, the rail and the hint.
 * @param {{ kind: 'image'|'video', row: any, progress: { words: string, part: number } }} props
 */
export function RunPanel({ kind, row, progress }) {
  return (
    <div className="r2-run" role="status" aria-live="polite">
      <Meter value={progress.part} of={100} tone="ok" />
      <p className="r2-run-words">
        <strong>{progress.words}</strong> <span className="muted">· {waitHint(kind, row)}</span>
      </p>
      <StageRail kind={kind} row={row} />
    </div>
  );
}

/** "31 pictures, 2 in progress · 24 shown" over the tiles. */
export function ResultsSummary({ kind, rows, total }) {
  const counts = resultCounts(rows, total);
  return (
    <p className="r2-summary">
      <strong>{summaryLine(kind, counts)}</strong>
      {counts.shown < counts.total && <span className="muted"> · {counts.shown} shown</span>}
    </p>
  );
}

/** The tiles before they arrive: a few frames in the shape the pieces take. */
export function PiecesSkeleton({ count = 6 }) {
  return (
    <div className="cr-grid r2-pieces-skeleton" data-state="loading" aria-busy="true" aria-label="Reading" role="status">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={i % 3 === 1 ? 236 : 176} />
      ))}
    </div>
  );
}
