/**
 * NetworkMark.jsx — the real mark of a network, provider or channel, beside its name wherever a screen names one:
 * Instagram's glyph, the X, Meta's loop, Google's G… in the owner's own colours (network-marks.js has the drawings
 * and the ids each answers to).
 *
 *   <NetworkMark id="instagram" size={18} />        the mark alone, the size of an icon
 *   <NetworkMark id="meta_ads" tile />              the mark on a small rounded tile: the head of a row or a card
 *   <NetworkMark id="x" label="X" />                with an accessible name, where no visible name stands beside it
 *
 * Decorative by default (aria-hidden): the name is printed next to it. A black mark is painted in the text colour,
 * so it reads in the dark look too; a maker's colour too dark for that look is lightened just as far as it takes. An id nobody listed draws the first letter of its name on a tile: never nothing,
 * never an error. A mark belongs to its owner and is here only to name the service.
 */
import { useId } from 'react';
import { MARKS, darkFillOf, markKeyOf, networkLabel } from './network-marks.js';

/**
 * @param {{ id: string|null|undefined, size?: number, tile?: boolean, label?: string, className?: string }} props
 * `size` is the mark's side in px (16 by default); a tile is 12 px wider than the mark it holds.
 */
export function NetworkMark({ id, size = 16, tile = false, label, className = '' }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const key = markKeyOf(id);
  const mark = key ? MARKS[key] : null;
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  const paint = (fill) => (fill && fill.startsWith('gradient:') ? `url(#nm${uid}-${fill.slice(9)})` : fill);
  // (a maker's colour too dark for the dark look: the same colour, lightened as far as it takes to be read there)
  const dark = darkFillOf(mark);
  const drawn = mark ? (
    <svg
      className={`ok-mark ${dark ? 'has-dark' : ''} ${tile ? '' : className}`}
      style={dark ? { '--mark-dark': dark } : undefined}
      data-mark={key}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={mark.fill || 'currentColor'}
      fillRule={mark.evenodd ? 'evenodd' : undefined}
      clipRule={mark.evenodd ? 'evenodd' : undefined}
      focusable="false"
      {...(tile ? { 'aria-hidden': true } : a11y)}
    >
      {mark.gradients && (
        <defs>
          {mark.gradients.map((g) => (
            <radialGradient key={g.id} id={`nm${uid}-${g.id}`} cx={g.cx} cy={g.cy} r={g.r} gradientTransform={g.transform}>
              {g.stops.map((s) => (
                <stop key={s.offset} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
              ))}
            </radialGradient>
          ))}
        </defs>
      )}
      {mark.paths.map((p, i) => (
        <path key={i} d={p.d} fill={paint(p.fill)} />
      ))}
    </svg>
  ) : (
    // no mark known: the first letter of the name, on a tile of its own when none is asked for
    <span
      className={`ok-mark ok-mark-letter ${tile ? '' : className}`}
      data-mark="letter"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.6) }}
      {...(tile ? { 'aria-hidden': true } : a11y)}
    >
      {(label || networkLabel(id) || '?').trim().slice(0, 1).toUpperCase()}
    </span>
  );
  if (!tile) return drawn;
  const side = size + 12;
  return (
    <span className={`ok-mark-tile ${className}`} style={{ width: side, height: side }} data-mark-tile={key || 'letter'} {...a11y}>
      {drawn}
    </span>
  );
}

export default NetworkMark;
