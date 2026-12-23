/**
 * _social-feeds.jsx: posting from a feed. A feed is the address of a blog or a news source: every new item becomes
 * a post on the chosen accounts, as a draft to approve or scheduled into the queue. Each row says where it posts,
 * when it was last read, the last item it turned into a post and, when the last read failed, why. A feed can be
 * read now, paused, changed, removed, and its history opened.
 * Routes (`/marketing/social`): GET /feeds?product=, PATCH/DELETE /feeds/:id, POST /feeds/:id/check (answers
 * `{ result, feed }`); the dialog and the history name their own (_social-feeds-form.jsx).
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Load, Panel, Skeleton, StatusBadge, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { FEED_MODES, checkSummary, feedState } from './_social-automation.js';
import { Item, List, accountsSummary } from './_social-auto-parts.jsx';
import { FeedDialog, FeedHistory } from './_social-feeds-form.jsx';

const MODE_LABEL = Object.fromEntries(FEED_MODES.map((m) => [m.value, m.label]));

export function Feeds({ accounts = [] }) {
  const { product } = useOrkosi();
  const list = useLoad(() => api.get(`${SOCIAL}/feeds`, { product: product.slug, limit: 100 }), [product.slug]);
  const [editing, setEditing] = useState(null); // a feed, or 'new'
  const [history, setHistory] = useState(null);
  const [checking, setChecking] = useState(null);
  const [notice, setNotice] = useState(null); // { name, text, failed }
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const reload = () => list.reload(true);
  const check = async (feed) => {
    setChecking(feed.id);
    setNotice(null);
    const out = await run(() => api.post(`${SOCIAL}/feeds/${feed.id}/check`, {}, undefined, { slow: true }));
    setChecking(null);
    if (!out) return;
    const result = itemOf(out)?.result;
    setNotice({ name: feed.name, text: checkSummary(result), failed: result?.status === 'error' });
    reload();
  };
  return (
    <Panel
      flush
      title="Post from a feed"
      hint="Add the feed of your blog or a news source. Every new item becomes a post on the accounts you choose."
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setEditing('new')}>
          <Icon name="plus" /> Add a feed
        </button>
      }
    >
      {asking}
      {notice && (
        <p className={`cm-note sa-notice ${notice.failed ? 'is-bad' : ''}`} role="status">
          <span>
            <strong>{notice.name}:</strong> {notice.text}
          </span>
        </p>
      )}
      <Load
        state={list}
        skeleton={<Skeleton rows={2} cols={2} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="rss" title="No feed yet">
            Add your blog's feed and each new article is drafted for your accounts, ready to approve.
          </Empty>
        }
      >
        {(body) => (
          <List label="Feeds">
            {listOf(body).map((feed) => {
              const state = feedState(feed);
              const paused = feed.status === 'paused';
              return (
                <Item
                  key={feed.id}
                  data-feed={feed.id}
                  title={
                    <>
                      <Icon name="rss" size={14} /> {feed.name || feed.url} <StatusBadge status={state.status} label={state.label} />
                    </>
                  }
                  lines={[
                    `Posts to ${accountsSummary(accounts, feed.account_ids) || 'no account'}. ${MODE_LABEL[feed.mode] || ''}`,
                    `${feed.last_checked_at ? `Last read ${fmt.ago(feed.last_checked_at)}.` : 'Not read yet.'} ${
                      feed.last_item_title
                        ? `Last post: "${feed.last_item_title}", ${fmt.ago(feed.last_item_at)}.`
                        : 'No post made from it yet: only items published after you added the feed count.'
                    }`,
                    // (an error is shown while the feed is on; a paused feed is not reading, so its old error is not its state)
                    feed.last_error && !paused ? { bad: true, text: `The last read failed: ${feed.last_error}` } : null,
                  ]}
                  right={
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || paused}
                        title={paused ? 'Resume the feed to read it' : 'Read the feed now'}
                        onClick={() => check(feed)}
                      >
                        <Icon name={checking === feed.id ? 'loader-circle' : 'refresh-cw'} className={checking === feed.id ? 'spin' : ''} />{' '}
                        Read now
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={async () =>
                          (await run(
                            () => api.patch(`${SOCIAL}/feeds/${feed.id}`, { status: paused ? 'active' : 'paused' }),
                            paused ? 'The feed is on.' : 'The feed is paused.',
                          )) && reload()
                        }
                      >
                        {paused ? 'Resume' : 'Pause'}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setHistory(feed)}>
                        History
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setEditing(feed)}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Delete the feed ${feed.name}`}
                        disabled={busy}
                        onClick={async () => {
                          const yes = await confirm({
                            title: `Delete the feed "${feed.name}"?`,
                            body: 'The posts it already made stay; no new ones are made.',
                            yes: 'Delete',
                            danger: true,
                          });
                          if (yes && (await run(() => api.del(`${SOCIAL}/feeds/${feed.id}`), 'Deleted.'))) reload();
                        }}
                      >
                        <Icon name="trash-2" />
                      </button>
                    </>
                  }
                />
              );
            })}
          </List>
        )}
      </Load>
      {editing && (
        <FeedDialog feed={editing === 'new' ? null : editing} accounts={accounts} onSaved={reload} onClose={() => setEditing(null)} />
      )}
      {history && <FeedHistory feed={history} onClose={() => setHistory(null)} />}
    </Panel>
  );
}
