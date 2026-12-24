/**
 * The box that heads the Journey page, as the website's journey/JourneyHero.jsx: the rank reached, the one setup
 * count with its meter and the XP read, the ranks as a trail, and the ONE next step with its door. The figures are
 * r2-home-model.js journeyHero(): the server's words, nothing invented.
 */
import { useOrkosi } from '../../context.js';
import { Icon, Meter, Panel, fmt } from '../../kit.jsx';
import { pageOf } from './_words.js';
import { journeyHero } from './r2-home-model.js';

/** The one stop the box asks for, or the closing line once nothing is left. */
function NextStep({ hero }) {
  const { go } = useOrkosi();
  const step = hero.next;
  if (!step) {
    if (!hero.complete) return null;
    return (
      <div className="r2-next is-complete" data-testid="r2-journey-next" data-state="complete">
        <div className="r2-next-head r2-small">
          <span>Journey complete</span>
        </div>
        <strong>Every step is behind you.</strong>
        <p className="muted r2-small">A name, a face, a page people find, users and a way to pay. What comes next is on the task board.</p>
        <button type="button" className="btn btn-sm" onClick={() => go('tasks')}>
          Open the task board <Icon name="arrow-right" size={12} />
        </button>
      </div>
    );
  }
  const open = () => {
    if (step.status === 'in_progress' && Number(step.task_id) > 0) return go('tasks', { task: Number(step.task_id) });
    const page = pageOf(step.section);
    return page ? go(page) : go('journey');
  };
  return (
    <div
      className={`r2-next ${step.status === 'attention' ? 'is-attention' : ''}`}
      data-testid="r2-journey-next"
      data-key={step.key}
      data-status={step.status}
    >
      <div className="r2-next-head r2-small">
        <span>{step.waiting ? 'Orkosi is on it' : 'Next step'}</span>
        <span className="muted">+{fmt.num(step.xp || 0)} XP</span>
      </div>
      <strong>{step.title}</strong>
      <p className="muted r2-small">{step.note || step.hint}</p>
      <button type="button" className="btn btn-sm btn-primary" onClick={open}>
        {step.cta} <Icon name="arrow-right" size={12} />
      </button>
    </div>
  );
}

/** @param {{ journey: object }} props journey = GET …/journey */
export function JourneyHero({ journey }) {
  const hero = journeyHero(journey);
  if (!hero) return null;
  return (
    <Panel title="Where you stand" label="Where you stand on the journey">
      <div className="ok-stack">
        <div className="r2-hero" data-testid="r2-journey-hero" data-complete={hero.complete ? 'true' : undefined}>
          <div className="ok-stack">
            {hero.rank ? (
              <div className="r2-hero-rank" data-rank={hero.rank.id}>
                <span className="muted r2-small">
                  Rank {hero.rank.number} of {hero.rank.of}
                </span>
                <strong>{hero.rank.title}</strong>
              </div>
            ) : (
              <p className="muted r2-small">No rank yet: the first step earns one.</p>
            )}
            <div className="ok-stack">
              <strong data-testid="r2-journey-count">{hero.countLine}</strong>
              <Meter value={hero.count?.percent || 0} of={100} tone="ok" />
              <p className="r2-hero-xp muted r2-small">
                <span data-testid="r2-journey-xp">
                  {hero.xp === null || hero.xpTotal === null ? 'XP not counted yet' : `${fmt.num(hero.xp)} / ${fmt.num(hero.xpTotal)} XP`}
                </span>
                <span>{hero.rankLine}</span>
              </p>
            </div>
          </div>
          <NextStep hero={hero} />
        </div>
        {hero.ranks.length > 0 && (
          <ol className="r2-ranks" aria-label="The ranks of the journey">
            {hero.ranks.map((r) => (
              <li
                key={r.id}
                className={r.reached ? 'is-reached' : ''}
                data-rank={r.id}
                data-reached={r.reached ? 'true' : 'false'}
                aria-current={r.current ? 'step' : undefined}
                aria-label={`${r.title}, ${r.xp} XP, ${r.current ? 'your rank now' : r.reached ? 'reached' : 'not reached yet'}`}
              >
                <Icon name={r.reached ? 'check' : 'lock'} size={11} />
                <span>{r.title}</span>
                <span className="muted">{r.xp} XP</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Panel>
  );
}
