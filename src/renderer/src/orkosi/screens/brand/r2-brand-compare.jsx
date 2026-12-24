/**
 * r2-brand-compare.jsx — Now and With <look>, side by side, in the dialog that changes the look of the site (round
 * two, branch r2-brand). Each scene is a LookSample (a preview box: the only place a look's colours and typefaces are
 * painted); the words under them say what changes. While the estimate is read, two bones stand in their place.
 */
import { Skeleton } from '../../kit.jsx';
import { LookSample } from './_parts.jsx';
import { changedWords, confidenceWords, scenesOf } from './r2-brand-compare-model.js';
import './r2-brand-brand.css';

export function Compare({ look, picked, estimate, keeping, loading }) {
  if (loading)
    return (
      <div className="r2c-compare" data-state="loading">
        <Skeleton tiles={2} />
      </div>
    );
  const scenes = scenesOf(look, picked, estimate, keeping);
  const changed = changedWords(scenes);
  return (
    <>
      <div className="r2c-compare">
        {scenes.map((s) => (
          <figure key={s.id} className="r2c-scene" data-scene={s.id}>
            <LookSample
              tokens={s.tokens}
              heading={s.heading}
              body={s.body}
              weight={s.weight}
              radius={s.radius}
              words={s.words || 'A headline in this look'}
            />
            <figcaption className="r2c-caption">
              <strong>{s.label}</strong>
              <span className="muted">{[s.heading, s.body].filter(Boolean).join(' / ') || 'The typefaces of the kit'}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {changed && <p className="bk-note">{changed}</p>}
    </>
  );
}

export { confidenceWords };
