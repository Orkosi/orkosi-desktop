/**
 * _comments.jsx — the Comments tab of Ads: what people write under the running ads on Facebook and Instagram.
 *
 * An ad is a post that is in no feed, so its comments used to reach nobody. Each running ad is listed with how many
 * comments it has, how many wait for an answer and how many are hidden; a button opens its conversation in the
 * inbox, where a comment is answered, hidden or deleted. A row whose Page is not connected says so and where that is
 * put right. Outcomes: loading, refused, no Meta ad account, no running ad, the rows.
 *
 *   GET  /api/marketing/ads/comments/summary?product   rows, `meta.totals`, `meta.accounts`, `meta.guard`
 *   POST /api/marketing/ads/comments/refresh           asks the ad accounts now which post is behind each ad
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Out, Panel, Skeleton, Stats, fmt, useAct, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { adTitle, countsText, guardView, lookedText, networkLabel, notConnectedNote, problemOf, readSummary, refreshNote, shownNote, stateOf, tilesOf, waitingText } from './_comments-model.js'; // prettier-ignore
import './ads-b.css';

function Guard({ guard }) {
  const { go } = useOrkosi();
  const view = guardView(guard);
  return (
    <Panel title="Comment guard" actions={<Badge tone={view.badge[0]}>{view.badge[1]}</Badge>} label="Comment guard">
      <div className="ok-stack">
        {view.lines.map((line) => (
          <p key={line} className="muted">
            {line}
          </p>
        ))}
        <div>
          <button type="button" className="btn btn-sm" onClick={() => go('marketing-inbox', { view: 'guard' })}>
            <Icon name="shield-check" /> {view.action}
          </button>
        </div>
      </div>
    </Panel>
  );
}

function AdRow({ row }) {
  const { go } = useOrkosi();
  const problem = problemOf(row);
  const waiting = waitingText(row);
  const fix = () => (problem.where === 'social' ? go('social') : go('ads', { tab: 'accounts' }));
  return (
    <li data-network={row.network}>
      <div className="adb-rows-with-mark">
        <NetworkMark id={row.network} size={18} tile label={networkLabel(row.network)} />
        <div className="adb-rows-words">
          <span className="ad-inline">
            <strong>{adTitle(row)}</strong>
            {waiting && <Badge tone="warn">{waiting}</Badge>}
          </span>
          <span className="muted">
            {[networkLabel(row.network), row.campaign_name, row.social_account?.name].filter(Boolean).join(', ')}
          </span>
          {problem ? (
            <p>
              {problem.text}{' '}
              <button type="button" className="adb-link" onClick={fix}>
                {problem.action}
              </button>
            </p>
          ) : (
            <p className="muted">{countsText(row, fmt.ago)}</p>
          )}
        </div>
      </div>
      <div className="adb-rows-side">
        {row.permalink && <Out href={row.permalink}>See the ad</Out>}
        {row.thread_id && (
          <button type="button" className="btn btn-sm" onClick={() => go('marketing-inbox', { thread: row.thread_id })}>
            Open in the inbox
          </button>
        )}
      </div>
    </li>
  );
}

export default function CommentsTab() {
  const { product, go } = useOrkosi();
  const { run, busy } = useAct();
  const [checked, setChecked] = useState(null);
  const read = useLoad(() => api.get('/marketing/ads/comments/summary', { product: product.slug, limit: 200 }), [product.slug]);
  const check = async () => {
    const out = await run(() => api.post('/marketing/ads/comments/refresh', {}));
    if (!out) return;
    setChecked(refreshNote(itemOf(out) || out));
    read.reload(true);
  };
  return (
    <Load
      state={read}
      skeleton={
        <div className="ok-stack" data-state="loading">
          <Skeleton tiles={4} />
          <Skeleton card />
          <Skeleton rows={2} cols={2} />
        </div>
      }
    >
      {(body) => {
        const data = readSummary(body);
        const state = stateOf(data);
        const looked = lookedText(data.accounts, fmt.ago);
        const warning = notConnectedNote(data.totals);
        const more = shownNote(data.rows.length, data.total);
        const checkNow = (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={check}>
            <Icon name="refresh-cw" className={busy ? 'spin' : ''} /> Check now
          </button>
        );
        if (state === 'no-account')
          return (
            <Panel title="Comments" hint="What people write under your running ads on Facebook and Instagram." actions={checkNow}>
              <Empty
                icon="message-square"
                title="No Meta ad account yet"
                action={
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => go('ads', { tab: 'accounts' })}>
                    Connect an ad account
                  </button>
                }
              >
                Once an ad runs on Facebook or Instagram, what people write under it is listed here and lands in your inbox.
              </Empty>
            </Panel>
          );
        return (
          <div className="ok-stack" data-state={state}>
            {state === 'data' && <Stats items={tilesOf(data.totals)} />}
            <Guard guard={data.guard} />
            <Panel
              title="Running ads"
              hint={
                [
                  'The comments land in your inbox, where you answer, hide or delete them.',
                  checked ? checked.text : looked ? `${looked}.` : null,
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              flush
              actions={
                <>
                  {checkNow}
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => go('marketing-inbox')}>
                    Answer in the inbox
                  </button>
                </>
              }
            >
              {state === 'no-ads' ? (
                <Empty icon="message-square" title="No ad is running">
                  When one of your ads runs on Facebook or Instagram, it is listed here with the comments under it. An ad you just started
                  can take a moment to show: check now.
                </Empty>
              ) : (
                <>
                  {warning && (
                    <p className="ad-banner">
                      {warning}{' '}
                      <button type="button" className="adb-link" onClick={() => go('social')}>
                        Connect it under Social
                      </button>
                    </p>
                  )}
                  <ul className="adb-rows" aria-label="Running ads">
                    {data.rows.map((row) => (
                      <AdRow key={row.id} row={row} />
                    ))}
                  </ul>
                  {more && <p className="adb-how">{more}</p>}
                </>
              )}
            </Panel>
          </div>
        );
      }}
    </Load>
  );
}
