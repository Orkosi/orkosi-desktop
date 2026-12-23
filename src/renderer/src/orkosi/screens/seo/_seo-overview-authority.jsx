/**
 * _seo-overview-authority.jsx — the Authority panel of the Overview: how strong several companies say the domain
 * is, one tile each on its own scale (own data first, then the rest, the ones still coming last), and the one
 * button that reads the public scores again. Reading is free; a tile without a score says why, never a 0.
 *
 *   POST /api/marketing/seo/sites/:id/authority/refresh   → { results: [{ id, outcome: read|kept|failed }], sources, refresh }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Icon, Meter, Out, Panel, fmt, useAct } from '../../kit.jsx';
import {
  authorityFootnote,
  comingSoon,
  metricMeaning,
  outsideSources,
  scoreShare,
  scoreText,
  tileCredit,
  tileExtras,
  tileNote,
  whenKind,
} from './_seo-model.js';

const when = (value) => {
  const kind = whenKind(value);
  return kind === 'ago' ? fmt.ago(value) : kind === 'date' ? `on ${fmt.date(value)}` : '';
};
const n = (v) => fmt.num(v);
const one = (count, word, words) => `${n(count)} ${Number(count) === 1 ? word : words}`;

/** One company's score on its own scale, or why there is none yet. */
function Tile({ tile }) {
  const score = scoreText(tile);
  const credit = tileCredit(tile);
  const extras = tileExtras(tile);
  const letter = String(tile.label || '?')[0];
  return (
    <li className={`se-tile ${score === null ? 'is-quiet' : ''}`} data-authority={tile.id} data-status={tile.status}>
      <div className="se-tile-head">
        <span className={`se-tile-mark ${tile.own ? 'is-own' : ''}`} aria-hidden="true">
          {tile.own ? <Icon name="shield" /> : letter}
        </span>
        <div className="se-two">
          <h4>{tile.label}</h4>
          <span className="muted">
            {tile.metric}, 0 to {n(tile.scale ?? 100)}
          </span>
        </div>
        {score === null && comingSoon(tile) && <Badge>Coming soon</Badge>}
        {score === null && tile.status === 'failed' && <Badge tone="bad">Not read</Badge>}
      </div>
      {score === null ? (
        <p>{tileNote(tile)}</p>
      ) : (
        <>
          <div className="se-tile-score">
            {score}
            <span className="muted">out of {n(tile.scale ?? 100)}</span>
          </div>
          <Meter value={scoreShare(tile)} of={100} tone="info" />
          {credit && <Out href={credit.url}>{credit.text}</Out>}
          {extras.length > 0 && (
            <dl className="se-tile-extras">
              {extras.map((x) => (
                <div key={x.key}>
                  <dt>{x.label}</dt>
                  <dd>{x.text}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="muted">{metricMeaning(tile)}</p>
          {tile.reason && (
            <p className="se-warn">
              {tile.reason === 'not_connected' ? `${tile.label} is not connected any more, so this score is not read again.` : tile.message}
            </p>
          )}
          {tile.fetched_at && <p className="muted se-tile-foot">Read {when(tile.fetched_at)}.</p>}
        </>
      )}
    </li>
  );
}

/** What one press of "Read the scores" did, in one sentence. */
function outcomeSentence(result) {
  const count = (outcome) => (result?.results || []).filter((r) => r.outcome === outcome).length;
  const parts = [];
  if (count('read')) parts.push(`${one(count('read'), 'score was', 'scores were')} read.`);
  if (count('kept'))
    parts.push(
      `${count('kept')} read this week ${count('kept') === 1 ? 'was' : 'were'} kept as ${count('kept') === 1 ? 'it is' : 'they are'}.`,
    );
  if (count('failed')) parts.push(`${count('failed')} could not be read.`);
  return parts.join(' ') || 'No score was read.';
}

export function Authority({ site, authority }) {
  const [answer, setAnswer] = useState(null);
  const { run, busy } = useAct();
  const shown = answer || authority;
  if (!shown?.sources?.length) return null;
  const { connected } = outsideSources(shown);
  const scored = shown.sources.filter((t) => scoreText(t) !== null);
  const quiet = shown.sources.filter((t) => scoreText(t) === null);
  const ordered = [...scored, ...quiet.filter((t) => !comingSoon(t)), ...quiet.filter(comingSoon)];
  const read = async () => {
    const out = await run(() => api.post(`/marketing/seo/sites/${site.id}/authority/refresh`, {}));
    if (out) setAnswer(itemOf(out));
  };
  return (
    <Panel
      title="Authority"
      hint="How strong each company says this domain is. Each measures it its own way, so the scores are not comparable with each other."
      actions={
        connected.length > 0 &&
        shown.refresh?.available && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={read}>
            <Icon name="rotate-cw" className={busy ? 'spin' : ''} /> {busy ? 'Reading the scores' : 'Read the scores'}
          </button>
        )
      }
    >
      <ul className="se-tiles">
        {ordered.map((tile) => (
          <Tile key={tile.id} tile={tile} />
        ))}
      </ul>
      <p className="se-note" role="status">
        {answer ? outcomeSentence(answer) : authorityFootnote(shown, shown.refresh?.next_at ? fmt.date(shown.refresh.next_at) : null)}
      </p>
    </Panel>
  );
}
