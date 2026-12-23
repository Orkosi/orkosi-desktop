/**
 * r2-brand-type.jsx — "Type that was read" on a design reference (round two, branch r2-brand): the headings and the
 * running text of the other site as samples drawn at the weight and in the kind that were read, each with its facts
 * under it. The other site's typeface is painted only inside the `.r2t-sample` preview box (the kit's LookSample rule).
 */
import { SAMPLE_NOTE, typeSamplesOf } from './r2-brand-type-model.js';
import './r2-brand-brand.css';

export function TypeRead({ measures }) {
  const rows = typeSamplesOf(measures);
  if (!rows.length) return null;
  return (
    <div className="r2t-type" data-samples={rows.length}>
      <h4 className="r2t-heading">Type that was read</h4>
      <ul className="r2t-rows">
        {rows.map((r) => (
          <li key={r.key} className="r2t-row" data-type={r.key}>
            <span
              className="r2t-sample"
              data-scale={r.scale}
              aria-hidden="true"
              style={{ fontFamily: r.family, fontWeight: r.weight, textTransform: r.uppercase ? 'uppercase' : undefined }}
            >
              {r.sample}
            </span>
            <span className="r2t-facts">
              <strong>{r.label}:</strong> {r.facts}
            </span>
          </li>
        ))}
      </ul>
      <p className="muted r2t-note">{SAMPLE_NOTE}</p>
    </div>
  );
}
