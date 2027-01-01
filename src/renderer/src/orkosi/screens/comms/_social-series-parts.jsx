/**
 * _social-series-parts.jsx: the small parts of the series setup (`_social-series-form.jsx`): a titled group with
 * its glyph, a field with its label and its help or error, the subjects the model suggests for this product when
 * asked, and the estimate of a draft, asked again a moment after what it depends on changed.
 *
 *   POST /marketing/social/series/estimate      the draft → what a piece and a week cost
 *   POST /marketing/social/series/suggestions   { product_slug, form_id, context, language } → { suggestions: [{ subject, why }] }
 * Nothing here is a list of topics: a suggestion is written for this product from its own record, and the owner
 * picks one or writes their own.
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, useAct } from '../../kit.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { bodyOf, estimateKey } from './_social-series.js';

const ESTIMATE_WAIT_MS = 400;

/** A titled group of the setup, with its glyph. */
export const Group = ({ icon, title, hint, children, ...rest }) => (
  <section className="ss-group" {...rest}>
    <header>
      <span className="ss-tile" aria-hidden="true">
        <Icon name={icon} size={16} />
      </span>
      <div>
        <h3>{title}</h3>
        {hint && <p className="muted">{hint}</p>}
      </div>
    </header>
    {children}
  </section>
);

/** A field with its label above, its help or its error under it. */
export const Line = ({ label, hint, error, children }) => (
  <label className="ok-field">
    <span className="ok-field-label">{label}</span>
    {children}
    {error ? (
      <span className="ok-field-error" role="alert">
        {error}
      </span>
    ) : hint ? (
      <span className="muted">{hint}</span>
    ) : null}
  </label>
);

/** A few subjects for this product, written by the model from the product's own record when asked. */
export function Suggestions({ form, draft, set, disabled }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [found, setFound] = useState(null);
  const ask = async () => {
    const body = { product_slug: product.slug, form_id: form.id, context: draft.context.trim(), language: draft.language || null };
    const answer = await run(() => api.post(`${SOCIAL}/series/suggestions`, body, undefined, { slow: true }));
    if (answer) setFound(itemOf(answer)?.suggestions || []);
  };
  return (
    <div className="ss-suggest">
      <button type="button" className="btn btn-sm" onClick={ask} disabled={disabled || busy} aria-busy={busy} data-series="suggest">
        <Icon name={busy ? 'loader-circle' : 'sparkles'} className={busy ? 'spin' : ''} />{' '}
        {busy ? 'Reading your product' : found?.length ? 'Suggest others' : 'Suggest subjects for this product'}
      </button>
      {!busy && found && found.length === 0 && (
        <p className="muted" role="status">
          Nothing to suggest from what the product says about itself. Write the subject in your own words.
        </p>
      )}
      {found?.length > 0 && (
        <ul className="ss-rows" data-series="suggestions">
          {found.map((s) => (
            <li key={s.subject}>
              <span className="ss-words">
                <strong>{s.subject}</strong>
                {s.why && <span className="muted">{s.why}</span>}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => set('subject', s.subject)}
                disabled={disabled}
                aria-label={`Use this subject: ${s.subject}`}
              >
                Use this
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The estimate of the draft, asked again a moment after what it depends on changed. */
export function useEstimate(form, draft, state) {
  const { product } = useOrkosi();
  const [estimate, setEstimate] = useState(null);
  const [loading, setLoading] = useState(true);
  const key = estimateKey(draft);
  const latest = useRef({ draft, turn: 0 });
  latest.current.draft = draft;
  useEffect(() => {
    if (!latest.current.draft.media.length) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    const mine = (latest.current.turn += 1);
    const timer = setTimeout(async () => {
      const answer = await api
        .post(`${SOCIAL}/series/estimate`, bodyOf(product.slug, latest.current.draft, form, state))
        .then(itemOf)
        .catch(() => null);
      if (mine !== latest.current.turn) return;
      setEstimate(answer);
      setLoading(false);
    }, ESTIMATE_WAIT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key is the part of the draft a price depends on
  }, [key, form.id, product.slug]);
  return { estimate, loading };
}
