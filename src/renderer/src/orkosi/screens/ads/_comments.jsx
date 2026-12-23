/**
 * _comments.jsx — the Comments tab of Ads: the running ads with the comments under each, how many wait for an
 * answer and how many were hidden. The comments themselves are answered in the Inbox, which holds them all.
 *
 *   GET  /api/marketing/ads/comments/summary?product   the ads, `meta.totals`, `meta.accounts`, `meta.guard`
 *   POST /api/marketing/ads/comments/refresh           asks the ad accounts again which post is behind each ad
 */
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Out, Panel, Stats, Table, fmt, useAct, useLoad } from '../../kit.jsx';

export default function CommentsTab() {
  const { product, go } = useOrkosi();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get('/marketing/ads/comments/summary', { product: product.slug }), [product.slug]);
  const again = async () => {
    if (await run(() => api.post('/marketing/ads/comments/refresh', {}), 'Your ad accounts were asked again.')) read.reload(true);
  };
  return (
    <Load state={read}>
      {(body) => {
        const { totals = {}, guard } = body.meta || {};
        return (
          <div className="ok-stack">
            <Stats
              items={[
                { label: 'Comments', value: fmt.num(totals.comments || 0) },
                { label: 'Waiting for an answer', value: fmt.num(totals.unanswered || 0), tone: totals.unanswered ? 'warn' : undefined },
                { label: 'Hidden', value: fmt.num(totals.hidden || 0) },
                { label: 'Comment guard', value: guard?.enabled ? 'On' : 'Off', hint: 'Hides harmful comments on its own.' },
              ]}
            />
            <Panel
              title="Running ads"
              flush
              actions={
                <>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={again}>
                    <Icon name="refresh-cw" /> Look again
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => go('marketing-inbox')}>
                    Answer in the Inbox
                  </button>
                </>
              }
            >
              {listOf(body).length ? (
                <Table
                  label="Running ads"
                  rows={listOf(body)}
                  cols={[
                    {
                      key: 'ad_name',
                      label: 'Ad',
                      render: (r) => (
                        <span className="ad-two">
                          <span>{r.ad_name || 'An ad'}</span>
                          <span className="muted">
                            {[r.campaign_name, fmt.words(r.network)].filter(Boolean).join(', ')}
                            {!r.connected && ', its page is not connected'}
                          </span>
                        </span>
                      ),
                    },
                    { key: 'comments', label: 'Comments', align: 'right', render: (r) => fmt.num(r.comments) },
                    {
                      key: 'unanswered',
                      label: 'Waiting',
                      align: 'right',
                      render: (r) => (r.unanswered ? <Badge tone="warn">{fmt.num(r.unanswered)}</Badge> : '0'),
                    },
                    { key: 'hidden', label: 'Hidden', align: 'right', render: (r) => fmt.num(r.hidden) },
                    { key: 'last_comment_at', label: 'Last', render: (r) => fmt.ago(r.last_comment_at) },
                    {
                      key: 'permalink',
                      label: '',
                      align: 'right',
                      render: (r) => r.permalink && <Out href={r.permalink}>Open the post</Out>,
                    },
                  ]}
                />
              ) : (
                <Empty icon="message-square" title="No running ad has comments">
                  When an ad runs on Facebook or Instagram, what people write under it is counted here.
                </Empty>
              )}
            </Panel>
          </div>
        );
      }}
    </Load>
  );
}
