/**
 * icons.jsx — Orkosi's own pixel icons: each a drawing of 15 x 15 square cells, painted as whole cells in the colour
 * of the text around it. glyphs-web.json is the web app's whole icon set by name (scripts/sync-nav.mjs copies it);
 * glyphs.json holds the few this app drew for itself.
 */
import glyphs from './glyphs.json';
import web from './glyphs-web.json';

const pathOf = (rows) => {
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      if (row[x] !== '#') {
        x += 1;
        continue;
      }
      let w = 1;
      while (row[x + w] === '#') w += 1;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w;
    }
  });
  return d;
};
// (a drawing becomes a path the first time it is shown: the icon set has several hundred, a screen uses a few)
const paths = new Map();
// (a name the server uses for a drawing the set keeps under another)
const ALSO = { fingerprint: 'fingerprint-pattern', 'scan-face': 'scan' };
const rowsOf = (name) => glyphs[name] || web[name] || glyphs[ALSO[name]] || web[ALSO[name]];
const drawn = (name) => {
  if (!paths.has(name)) paths.set(name, pathOf(rowsOf(name) || []));
  return paths.get(name);
};
/** Whether the icon set has a drawing of that name. */
export const hasIcon = (name) => Boolean(rowsOf(name));

/** @param {{ name: string, size?: number, className?: string, label?: string }} props */
export function Icon({ name, size = 16, className = '', label }) {
  return (
    <svg
      className={`px-icon ${className}`}
      width={size}
      height={size}
      viewBox="-0.5 -0.5 16 16"
      shapeRendering="crispEdges"
      fill="currentColor"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={drawn(name)} />
    </svg>
  );
}

/** The Orkosi mark: the pixel drawing of assets/logos/logo-mark.svg. */
export function Mark({ size = 28 }) {
  return <img className="mark" src={new URL('./logo-mark.svg', import.meta.url).href} width={size} height={size} alt="Orkosi" />;
}
