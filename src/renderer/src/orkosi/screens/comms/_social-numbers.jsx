/**
 * _social-numbers.jsx: how the accounts grow (Analytics, in _social-analytics.jsx), and who talks about the
 * business elsewhere (Mentions, here).
 * Routes (`/marketing/social`): GET /mentions (RAW `{ items, total, unread, positive, negative }`; `?platform`,
 * `?unread`, `?sentiment`), POST /mentions/scan (charged once per account scanned), PATCH /mentions/:id { is_read }.
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { Badge, Empty, Icon, Load, Out, Panel, Skeleton, Tabs, fmt, useAct, useConfirm } from '../../kit.jsx';
import { More, Pick, usePages } from './_parts.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { handleOf } from './_social-automation.js';
import './social-auto.css';

export { Analytics } from './_social-analytics.jsx';

const MOOD = { positive: ['Positive', 'ok'], negative: ['Negative', 'bad'], neutral: ['Neutral', 'muted'] };
/** The networks the server scans (routes/marketing/social.js MENTION_PLATFORMS). */
const MENTION_PLATFORMS = ['x', 'instagram', 'facebook'];

function Mention({ m, busy, onRead }) {
  return (
    <li className={`sa-mention ${m.is_read ? 'is-read' : ''}`} data-read={m.is_read ? 'yes' : 'no'}>
      <NetworkMark id={m.platform} tile size={16} label={networkLabel(m.platform)} />
      <div className="sa-mention-words">
        <div className="sa-mention-head">
          <strong>{handleOf(m.author_handle, m.author_name || m.author) || networkLabel(m.platform)}</strong>
          <span>{fmt.ago(m.posted_at || m.published_at || m.created_at)}</span>
          {!m.is_read && <span className="sa-unread" role="img" aria-label="Not read" />}
          {MOOD[m.sentiment] && <Badge tone={MOOD[m.sentiment][1]}>{MOOD[m.sentiment][0]}</Badge>}
        </div>
        <p className="sa-mention-text">{m.content || m.text}</p>
        {m.matched_term && <span className="muted">Matched: {m.matched_term}</span>}
      </div>
      <span className="cm-actions">
        {(m.permalink || m.url) && <Out href={m.permalink || m.url}>See it</Out>}
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onRead(!m.is_read)}>
          <Icon name="check" /> {m.is_read ? 'Mark as not read' : 'Mark as read'}
        </button>
      </span>
    </li>
  );
}

export function Mentions() {
  const { product } = useOrkosi();
  const [show, setShow] = useState('all');
  const [platform, setPlatform] = useState('all');
  const list = usePages(
    (page) =>
      api.get(`${SOCIAL}/mentions`, {
        ...page,
        unread: show === 'unread' ? true : undefined,
        sentiment: MOOD[show] ? show : undefined,
        platform: platform === 'all' ? undefined : platform,
      }),
    [show, platform],
  );
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const filtered = show !== 'all' || platform !== 'all';
  return (
    <Panel
      flush
      title="Mentions"
      hint="Public posts and comments that name your business. Each look costs one scan per account."
      actions={
        <>
          <Pick
            label="Network"
            value={platform}
            onChange={setPlatform}
            options={[{ id: 'all', label: 'All networks' }, ...MENTION_PLATFORMS.map((p) => ({ id: p, label: networkLabel(p) }))]}
          />
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={async () => {
              const yes = await confirm({
                title: 'Look for new mentions?',
                body: 'X, Instagram and Facebook are searched for the words of your business. Each account searched is charged once.',
                yes: 'Look now',
              });
              if (
                yes &&
                (await run(
                  () => api.post(`${SOCIAL}/mentions/scan`, { product_slug: product.slug }, undefined, { slow: true }),
                  'Looked again.',
                ))
              )
                list.reload(true);
            }}
          >
            <Icon name="radar" /> Look for new ones
          </button>
        </>
      }
    >
      {asking}
      <div className="cm-more">
        <Tabs
          label="Filter mentions"
          value={show}
          onChange={setShow}
          items={[
            { id: 'all', label: 'All', count: list.first?.total },
            { id: 'unread', label: 'Not read', count: list.first?.unread },
            { id: 'positive', label: 'Positive', count: list.first?.positive },
            { id: 'negative', label: 'Negative', count: list.first?.negative },
          ]}
        />
      </div>
      <Load
        state={list}
        skeleton={<Skeleton rows={3} cols={3} />}
        isEmpty={() => !list.rows.length}
        empty={
          filtered ? (
            <Empty icon="at-sign" title="No mention matches">
              Nothing of this kind on this network. Show all to see every mention found.
            </Empty>
          ) : (
            <Empty icon="at-sign" title="No mention yet">
              Press “Look for new ones” to search X, Instagram and Facebook for the words of your business.
            </Empty>
          )
        }
      >
        {() => (
          <>
            <ul className="sa-list" aria-label="Mentions">
              {list.rows.map((m) => (
                <Mention
                  key={m.id}
                  m={m}
                  busy={busy}
                  onRead={async (is_read) => (await run(() => api.patch(`${SOCIAL}/mentions/${m.id}`, { is_read }))) && list.reload(true)}
                />
              ))}
            </ul>
            <More list={list} />
          </>
        )}
      </Load>
    </Panel>
  );
}
