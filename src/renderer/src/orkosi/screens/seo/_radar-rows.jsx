/**
 * _radar-rows.jsx — the mentions the radar found, one row each: the mark of the place it is on, what it says in a
 * sentence, its tone, the harm (when there is one) and the risk of the website it is on; then the row's own buttons,
 * which mark it without opening it. Drawn with the kit's row classes so it reads like every other list of the app.
 *
 *   <MentionRows items={mentions} busy onOpen={fn} onStatus={(m, status) => …} />
 */
import { NetworkMark } from '../../NetworkMark.jsx';
import { markKeyOf } from '../../network-marks.js';
import { Badge, Icon, fmt } from '../../kit.jsx';
import { RowButton } from './_parts.jsx';
import { SENTIMENT_TONE, harmOf, placeIcon, placeWords, riskOf } from './_radar-words.js';

/** The real mark of a network a place is on; a place that is no network (the web, review sites) gets its pixel icon. */
export function PlaceMark({ id }) {
  if (markKeyOf(id)) return <NetworkMark id={id} tile size={16} />;
  return (
    <span className="rd-place" aria-hidden="true">
      <Icon name={placeIcon(id)} size={15} />
    </span>
  );
}

/** The words a mention is named by: its title, else what it says, else the website it is on. */
export const titleOf = (m) => m.title || m.summary || m.snippet || m.source_domain;

export function MentionRows({ items, busy = false, onOpen, onStatus }) {
  return (
    <ul className="ok-rows rd-rows" aria-label="Mentions">
      {items.map((m) => {
        const harm = harmOf(m);
        const title = titleOf(m);
        const says = m.summary || m.snippet;
        const who = m.author_handle || m.author_name;
        const when = m.published_at || m.found_at;
        const risk = m.site_risk === 'high' || m.site_risk === 'medium' ? riskOf(m.site_risk) : null;
        return (
          <li key={m.id} className="has-actions" data-status={m.status}>
            <button type="button" className="ok-row" onClick={() => onOpen(m)}>
              <PlaceMark id={m.source} />
              <span className="ok-row-words">
                <span className="ok-row-title">{title}</span>
                {says && says !== title && <span className="muted rd-says">{says}</span>}
                <span className="muted">
                  {[placeWords(m.source), m.source_domain, who, when ? fmt.ago(when) : ''].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="ok-row-right">
                {m.status === 'new' && <Badge tone="info">New</Badge>}
                {harm && <Badge tone={harm[0]}>{harm[1]}</Badge>}
                <Badge tone={SENTIMENT_TONE[m.sentiment] || 'muted'}>{fmt.words(m.sentiment || 'neutral')}</Badge>
                {risk && <Badge tone={risk[0]}>Website: {risk[1].toLowerCase()}</Badge>}
              </span>
            </button>
            <span className="ok-row-actions">
              {m.status === 'dismissed' ? (
                <RowButton icon="undo-2" label={`Bring back: ${title}`} disabled={busy} onClick={() => onStatus(m, 'new')} />
              ) : (
                <>
                  {m.status === 'new' && (
                    <RowButton icon="check" label={`Mark as reviewed: ${title}`} disabled={busy} onClick={() => onStatus(m, 'reviewed')} />
                  )}
                  <RowButton icon="eye-off" label={`Dismiss: ${title}`} disabled={busy} onClick={() => onStatus(m, 'dismissed')} />
                </>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
