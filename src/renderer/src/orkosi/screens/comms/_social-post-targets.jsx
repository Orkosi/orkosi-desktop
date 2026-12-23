/**
 * _social-post-targets.jsx: where one post went, network by network: the account, the link to the post on the network,
 * the reason it was not published and when it is tried again, its numbers (read again on a press), and its
 * follow-ups (the first comment and the thread parts) with "Try the failed ones again".
 *
 *   GET  /marketing/social/posts/:id/metrics                       → { targets: [{ target_id, latest, unsupported }], totals }
 *   POST /marketing/social/posts/:id/metrics/sync                  → the same, read again from the networks
 *   POST /marketing/social/posts/:id/targets/:targetId/followups/retry → { target_id, followup_status, followup_state, followup_next_attempt_at }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Icon, Out, Panel, Skeleton, StatusBadge, fmt, useAct, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { FOLLOWUP_BADGE, canRetryFollowups, followupRows, hasHeldFailure, waitNoteText, waitNotes } from './_social-post-rules.js';

const CELLS = [
  ['impressions', 'Seen'],
  ['reach', 'Reach'],
  ['likes', 'Likes'],
  ['comments', 'Comments'],
  ['shares', 'Shares'],
  ['clicks', 'Clicks'],
  ['saves', 'Saves'],
  ['video_views', 'Views'],
];
const TARGET_LABEL = { pending: 'Waiting', processing: 'Processing', failed: 'Not published' };

function Metrics({ target, metrics }) {
  if (target.status === 'processing')
    return (
      <span className="muted">
        Still processing on {networkLabel(target.platform)}: checked every two minutes, marked published when the network confirms.
      </span>
    );
  if (target.status !== 'published') return null;
  if (target.metrics_unsupported) return <span className="muted">{target.metrics_unsupported}</span>;
  if (!metrics) return <span className="muted">No numbers yet: they are read every hour, or now with "Read again".</span>;
  const cells = CELLS.filter(([key]) => metrics[key] !== null && metrics[key] !== undefined);
  return (
    <span className="sp-metrics">
      {cells.map(([key, label]) => (
        <span key={key}>
          <span className="muted">{label}</span>
          <strong>{fmt.num(metrics[key])}</strong>
        </span>
      ))}
      {metrics.engagement_rate !== null && metrics.engagement_rate !== undefined && (
        <span>
          <span className="muted">Engagement</span>
          <strong>{fmt.pct(metrics.engagement_rate, true)}</strong>
        </span>
      )}
      {metrics.fetched_at && <span className="muted">read {fmt.ago(metrics.fetched_at)}</span>}
    </span>
  );
}

function Followups({ post, target }) {
  const [live, setLive] = useState(null); // the answer of the last retry
  const shown = live ? { ...target, ...live } : target;
  const rows = followupRows(shown);
  const notes = waitNotes(shown, post);
  const { run, busy } = useAct();
  if (!rows.length) return null;
  return (
    <>
      <ul className="sp-followups">
        {rows.map((row) => (
          <li key={row.key}>
            <span className="sp-label">{row.label}</span>
            <StatusBadge status={FOLLOWUP_BADGE[row.status] || 'pending'} label={fmt.words(row.status)} />
            {row.permalink && <Out href={row.permalink}>Open it</Out>}
            {notes[row.key] && <span className="muted">{waitNoteText(notes[row.key], fmt.time)}</span>}
            {row.detail && <span className={`sp-detail ${row.status === 'failed' ? 'is-bad' : ''}`}>{row.detail}</span>}
          </li>
        ))}
      </ul>
      {(canRetryFollowups(shown) || hasHeldFailure(shown)) && (
        <span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={async () => {
              const out = itemOf(
                await run(() => api.post(`/marketing/social/posts/${post.id}/targets/${target.id}/followups/retry`), 'Sent again.'),
              );
              if (out) setLive(out);
            }}
          >
            <Icon name="rotate-cw" /> Try the failed ones again
          </button>
        </span>
      )}
    </>
  );
}

/** The panel "Where it went": one row per network, with its numbers once it is published. */
export function Targets({ post }) {
  const base = `/marketing/social/posts/${post.id}`;
  const targets = post.targets || [];
  const published = targets.some((t) => t.status === 'published' && !t.metrics_unsupported);
  const numbers = useLoad(() => api.get(`${base}/metrics`).then(itemOf), [base], { skip: !published });
  const { run, busy } = useAct();
  const latest = Object.fromEntries((numbers.data?.targets || []).map((t) => [t.target_id, t.latest]));
  const metricsOf = (t) => latest[t.id] ?? t.metrics ?? null;
  return (
    <Panel
      flush
      title={post.published_at ? 'Where it went' : 'Where it goes'}
      actions={
        published && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || numbers.loading}
            onClick={async () => {
              const out = itemOf(await run(() => api.post(`${base}/metrics/sync`), 'Read again from the networks.'));
              if (out?.targets) numbers.setData(out);
              else numbers.reload(true);
            }}
          >
            <Icon name="refresh-cw" /> Read again
          </button>
        )
      }
    >
      {!targets.length && (
        <p className="ok-none muted">{(post.platforms || []).map(networkLabel).join(', ') || 'No account is chosen yet.'}</p>
      )}
      {published && numbers.loading && numbers.data === undefined && <Skeleton rows={targets.length} cols={3} />}
      <div className="sp-targets">
        {targets.map((t) => (
          <div key={t.id} className="sp-target" data-target={t.id}>
            <NetworkMark id={t.platform} size={18} tile />
            <div className="sp-words">
              <span className="sp-head">
                <strong>{networkLabel(t.platform)}</strong>
                {(t.account_handle || t.account_name) && (
                  <span className="muted">@{String(t.account_handle || t.account_name).replace(/^@/, '')}</span>
                )}
                {t.permalink && <Out href={t.permalink}>See it on {networkLabel(t.platform)}</Out>}
              </span>
              {t.error && (
                <span className="cm-note is-bad">
                  {t.error}
                  {t.next_attempt_at && t.status === 'failed' ? ` · tried again ${fmt.ago(t.next_attempt_at)}` : ''}
                </span>
              )}
              <Metrics target={t} metrics={metricsOf(t)} />
              <Followups post={post} target={t} />
            </div>
            <StatusBadge status={t.status || 'pending'} label={TARGET_LABEL[t.status]} />
          </div>
        ))}
      </div>
    </Panel>
  );
}
