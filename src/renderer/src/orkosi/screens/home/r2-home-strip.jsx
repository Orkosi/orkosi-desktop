/**
 * r2-home-strip.jsx — the journey on the Overview as ONE strip, as the website lays it (dashboard/SetupStrip): the
 * one count of the setup with its bar, every stop of the four waves with its mark and its door, the one solid button
 * for the stop the product is at, and the door to the whole map. Gone once every step is behind the product.
 *
 *   GET /api/customer-apps/:appId/journey     { data: { waves: [{ id, number, title, status, steps }], next, setup, done, total, percent } }
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Meter, Panel, Skeleton, useLoad } from '../../kit.jsx';
import { pageOf } from './_words.js';
import { LOOK_WORDS, countLine, journeyStrip, stepTarget } from './r2-home-model.js';
import './r2-home.css';

const ICON = {
  done: 'check',
  next: 'circle',
  running: 'loader-circle',
  attention: 'circle-alert',
  open: 'circle',
  skipped: 'circle-check',
};

export function SetupStrip({ base }) {
  const { go } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/journey`), [base]);
  if (read.data === undefined && read.loading) return <Skeleton height={120} />;
  if (read.error)
    return (
      <Panel title="Your journey">
        <div className="row between">
          <p className="muted">Your journey could not be read just now. The map still opens.</p>
          <button type="button" className="btn btn-sm" onClick={() => go('journey')}>
            Open the journey
          </button>
        </div>
      </Panel>
    );
  const strip = journeyStrip(itemOf(read.data));
  if (!strip.waves.length || strip.count?.complete) return null;
  const open = (step) => {
    const to = stepTarget(step);
    if (to?.kind === 'task') return go('tasks', { task: to.id });
    const page = to?.kind === 'section' ? pageOf(to.section) : null;
    return go(page || 'journey');
  };
  return (
    <Panel
      title="Your journey"
      hint={strip.count?.known ? countLine(strip.count) : undefined}
      label="Your journey"
      actions={
        <>
          {strip.next && (
            <button type="button" className="btn btn-sm btn-primary" data-step={strip.next.key} onClick={() => open(strip.next)}>
              Next: {strip.next.title}
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => go('journey')}>
            See the whole map
          </button>
        </>
      }
    >
      <div className="ok-stack" data-testid="r2-setup-strip" data-percent={strip.count?.percent ?? 0}>
        {strip.count?.known && <Meter value={strip.count.done} of={strip.count.total} tone="ok" />}
        <ol className="r2-waves" aria-label="Every stop of the journey">
          {strip.waves.map((w) => (
            <li key={w.id} className="r2-wave" data-wave={w.id} data-state={w.state}>
              <p className="r2-wave-name">
                {w.number} {w.title}
                {w.state === 'done' ? ': done' : w.state === 'current' ? ': you are here' : ''}
              </p>
              <ol className="r2-stops">
                {w.stops.map((s) => (
                  <li key={s.key}>
                    <button
                      type="button"
                      className={`r2-stop is-${s.look}`}
                      aria-current={s.look === 'next' ? 'step' : undefined}
                      aria-label={`${s.title}: ${LOOK_WORDS[s.look]}`}
                      title={s.hint || s.note || undefined}
                      data-look={s.look}
                      onClick={() => open(s)}
                    >
                      <Icon name={ICON[s.look] || 'circle'} size={12} />
                      <span>{s.title}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  );
}
