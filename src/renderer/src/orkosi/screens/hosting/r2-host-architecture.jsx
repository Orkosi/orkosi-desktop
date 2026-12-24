/**
 * r2-host-architecture.jsx — the diagram of the Architecture page, drawn as plain SVG from what
 * r2-host-architecture.js computed and nothing else: a box per part of the product, the network and the data, a
 * dashed connector per relation the data states (the router's paths, `edges`, the tie of a database, the machine a
 * part runs on). Every colour is a token of the app, so the drawing follows both looks. The sentences under it are
 * the text alternative of the drawing. A box that opens (a part, a database) is a button.
 */
import { Icon } from '../../../icons.jsx';
import { KINDS, engineOf, storageWords } from './_architecture-part.jsx';
import { SIZE, diagramOf, sentences } from './r2-host-architecture.js';
import './r2-host.css';

const WORDS = {
  engine: engineOf,
  storage: (d) => storageWords(d.storage),
  kind: (c) => KINDS[c.kind]?.label || c.kind,
};
const ICON = { network: 'globe', database: 'database', machine: 'hard-drive' };

function Box({ n, onOpen }) {
  const icon = n.kind === 'part' ? KINDS[n.icon]?.icon || 'boxes' : ICON[n.kind];
  const open = n.opens && onOpen ? () => onOpen(n) : null;
  const clip = `r2h-clip-${n.id.replace(/[^a-z0-9]/gi, '-')}`;
  return (
    <g
      className={`r2h-node is-${n.kind}${open ? ' is-open' : ''}`}
      transform={`translate(${n.x} ${n.y})`}
      data-node={n.id}
      role={open ? 'button' : undefined}
      tabIndex={open ? 0 : undefined}
      aria-label={open ? `Open ${n.kind === 'database' ? `the database ${n.title}` : n.name}` : `${n.title}, ${n.sub}`}
      onClick={open || undefined}
      onKeyDown={open ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open()) : undefined}
    >
      <rect className="r2h-node-box" width={n.w} height={n.h} rx="8" />
      <g transform="translate(12 12)">
        <Icon name={icon} size={15} />
      </g>
      <circle className={`r2h-node-dot is-${n.tone}`} cx={n.w - 12} cy="14" r="4" />
      <clipPath id={clip}>
        <rect x="34" width={n.w - 34 - 20} height={n.h} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <text className="r2h-node-title" x="34" y="24">
          <title>{n.title}</title>
          {n.title}
        </text>
        <text className="r2h-node-sub" x="34" y="42">
          {n.sub}
        </text>
      </g>
    </g>
  );
}

/** `data`: the answer of GET …/hosting/architecture; `onOpen`: ({ part } | { store }). */
export function Diagram({ data, env, onOpen }) {
  const d = diagramOf({ data, env, words: WORDS });
  if (!d.nodes.length) return null;
  const lines = sentences(d);
  const open = (n) => onOpen?.(n.kind === 'database' ? { store: n.ref } : { part: n.ref });
  return (
    <figure className="r2h-diagram" data-diagram-nodes={d.nodes.length} data-diagram-links={d.links.length}>
      <svg
        viewBox={`0 0 ${d.width} ${d.height}`}
        width={d.width}
        height={d.height}
        role="img"
        aria-label={`Diagram of ${env === 'prod' ? 'production' : 'development'}: ${lines.join(' ') || 'nothing is connected yet.'}`}
      >
        <g className="r2h-links">
          {d.links.map((l) => (
            <path key={l.id} className={`r2h-link is-${l.kind}`} d={l.path} data-link={l.id} />
          ))}
        </g>
        {d.nodes.map((n) => (
          <Box key={n.id} n={n} onOpen={open} />
        ))}
        {d.links
          .filter((l) => l.label)
          .map((l) => {
            const a = d.nodes.find((n) => n.id === l.from);
            const wide = l.label.length * 7 + 10;
            const x = a.x + a.w + (SIZE.gapX - wide) / 2;
            const y = a.y + a.h / 2 - 24;
            return (
              <g key={`${l.id}-label`} className="r2h-link-label" transform={`translate(${x} ${y})`}>
                <rect width={wide} height="18" rx="4" />
                <text x="5" y="13">
                  {l.label}
                </text>
              </g>
            );
          })}
      </svg>
      {lines.length > 0 && (
        <figcaption className="r2h-diagram-words">
          {lines.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
