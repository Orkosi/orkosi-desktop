/**
 * _social-analytics.jsx: how the accounts grow. The headline numbers, then for each account three small charts
 * (followers, engagement, reach), the posts that did best, and the best times to post.
 * Routes (`/marketing/social`): GET /analytics (RAW `{ from, to, accounts: [{ account, latest, followers_delta, series,
 * metrics_unsupported }], totals, posts }`), POST /analytics/sync (RAW `{ synced, results }`), GET /accounts.
 * A number nobody measured is said so, never shown as zero.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { Chart, Empty, Icon, Load, Skeleton, Stats, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { Pick, addDays, dayOf } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { handleOf } from './_social-automation.js';
import { measured, unsupportedOf } from './_social-week.js';
import { BestTimes, TopPosts } from './_social-analytics-tables.jsx';
import './social-auto.css';

const MEASURES = [
  { key: 'followers', label: 'Followers' },
  { key: 'engagement', label: 'Engagement' },
  { key: 'reach', label: 'Reach' },
];
const NOT_YET = 'Not measured yet';

/** "Facebook Page @harborcafe": a network's mark and the account's handle. */
export const Who = ({ platform, handle, name, size = 14 }) => (
  <span className="sa-who">
    <NetworkMark id={platform} size={size} />
    {networkLabel(platform)} {handleOf(handle, name)}
  </span>
);

/** One measure of one account: its latest value and the line of the period. */
function Measure({ measure: { key, label }, series, latest }) {
  const value = latest?.[key];
  const points = (series || []).map((s) => ({ x: s.date, y: s[key] ?? null }));
  const any = points.some((p) => p.y !== null && p.y !== undefined);
  return (
    <div className="sa-measure">
      <span className="sa-measure-label">{label}</span>
      <strong>{value === null || value === undefined ? <span className="muted">{NOT_YET}</span> : fmt.num(value)}</strong>
      {any ? (
        <Chart label={label} series={[{ label, points }]} spark height={48} />
      ) : (
        <p className="ok-none muted">Nothing measured in this period.</p>
      )}
    </div>
  );
}

export function Analytics({ onConnect, accounts: given }) {
  const { product } = useOrkosi();
  const [days, setDays] = useState('30');
  const [accountId, setAccountId] = useState('all');
  const [synced, setSynced] = useState(null);
  const own = useLoad(() => api.get(`${SOCIAL}/accounts`, { product_slug: product.slug }), [product.slug], { skip: Boolean(given) });
  const accounts = given || listOf(own.data);
  const state = useLoad(
    () =>
      api.get(`${SOCIAL}/analytics`, {
        product_slug: product.slug,
        from: addDays(dayOf(), -Number(days)),
        to: dayOf(),
        account_id: accountId === 'all' ? undefined : accountId,
      }),
    [product.slug, days, accountId],
  );
  const { run, busy } = useAct();
  const sync = async () => {
    const out = await run(() => api.post(`${SOCIAL}/analytics/sync`, { product_slug: product.slug }, undefined, { slow: true }));
    if (!out) return;
    setSynced(out);
    state.reload(true);
  };
  const skipped = unsupportedOf(synced);
  return (
    <>
      <div className="cm-filters">
        <Pick
          label="Account"
          value={accountId}
          onChange={setAccountId}
          options={[
            { id: 'all', label: 'All accounts' },
            ...accounts.map((a) => ({ id: String(a.id), label: `${networkLabel(a.platform)} ${handleOf(a.handle, a.display_name)}` })),
          ]}
        />
        <Tabs label="Period" value={days} onChange={setDays} items={['7', '30', '90'].map((d) => ({ id: d, label: `${d} days` }))} />
        <button type="button" className="btn btn-sm" disabled={busy} onClick={sync}>
          <Icon name={busy ? 'loader-circle' : 'refresh-cw'} className={busy ? 'spin' : ''} />{' '}
          {busy ? 'Reading the networks' : 'Read again'}
        </button>
        {synced && !busy && (
          <span className="sa-status" role="status">
            {synced.synced ? `${synced.synced} ${synced.synced === 1 ? 'account' : 'accounts'} read.` : 'Nothing was read.'}
            {skipped ? ` ${skipped.count} skipped: ${skipped.reason}` : ''}
          </span>
        )}
      </div>
      <Load
        state={state}
        skeleton={
          <>
            <Skeleton tiles={4} />
            <Skeleton height={140} />
          </>
        }
        isEmpty={(b) => !(b.accounts || []).length}
        empty={
          <Empty
            icon="chart-line"
            title="No numbers yet"
            action={
              accounts.length ? (
                <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={sync}>
                  Read the networks now
                </button>
              ) : (
                <button type="button" className="btn btn-sm btn-primary" onClick={onConnect}>
                  Connect an account
                </button>
              )
            }
          >
            {accounts.length
              ? 'The first numbers arrive with the first read.'
              : 'Followers, reach and engagement are read from the accounts you connect.'}
          </Empty>
        }
      >
        {(body) => {
          const rows = body.accounts || [];
          const totals = body.totals || {};
          const tile = (label, value, hint) => ({
            label,
            value: value === null || value === undefined ? NOT_YET : fmt.num(value, true),
            hint,
          });
          const delta = rows.some((a) => a.series?.length) ? rows.reduce((n, a) => n + (Number(a.followers_delta) || 0), 0) : null;
          return (
            <>
              <Stats
                items={[
                  tile('Followers', measured(rows, 'followers')),
                  tile('New followers', delta, `Last ${days} days`),
                  tile('Seen', rows.some((a) => a.series?.length) ? totals.impressions : null, 'Impressions, summed'),
                  tile('Reach', rows.some((a) => a.series?.length) ? totals.reach : null, 'People, summed'),
                  tile('Engagement', rows.some((a) => a.series?.length) ? totals.engagement : null, 'Likes, comments, shares'),
                ]}
              />
              {rows.map((row) => {
                const acc = row.account || {};
                return (
                  <section
                    key={acc.id}
                    className="ok-stack"
                    aria-label={`${networkLabel(acc.platform)} ${handleOf(acc.handle, acc.display_name)}`}
                  >
                    {rows.length > 1 && (
                      <h3 className="sa-account-head">
                        <Who platform={acc.platform} handle={acc.handle} name={acc.display_name} size={16} />
                      </h3>
                    )}
                    {row.metrics_unsupported ? (
                      <p className="cm-note">
                        <Icon name="info" size={13} /> {row.metrics_unsupported} Publishing still works; connect a company page for the
                        numbers.
                      </p>
                    ) : (
                      <div className="sa-measures">
                        {MEASURES.map((m) => (
                          <Measure key={m.key} measure={m} series={row.series} latest={row.latest} />
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
              <TopPosts posts={body.posts} />
            </>
          );
        }}
      </Load>
      <BestTimes accounts={accounts} />
    </>
  );
}
