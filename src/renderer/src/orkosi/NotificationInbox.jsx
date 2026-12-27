import { useEffect, useState } from 'react';
import { api, listOf, seg } from './api.js';
import { useOrkosi } from './context.js';
import { Badge, Empty, Icon, Load, Modal, Out, StatusBadge, fmt, useAct, useLoad } from './kit.jsx';
import { maySee, pageOf } from './nav.js';
import { inboxRows, notificationTarget } from './notifications.js';
import { KINDS } from './screens/settings/_notice-words.js';
import { Pager, Pick } from './screens/settings/_parts.jsx';
import './notifications.css';

const SIZE = 25;
const CHANNELS = { ui: 'In app', email: 'E-mail', telegram: 'Telegram' };
const STATUS = { sent: 'Sent', queued: 'Queued', failed: 'Failed', skipped: 'Skipped', suppressed: 'Held back' };

function HistoryRow({ notice, mark, busy, onClose }) {
  const { go, product, origin, role } = useOrkosi();
  const target = notificationTarget(notice.link, origin, product, (id) => Boolean(role && pageOf(id) && maySee(pageOf(id), role)));
  function openTarget() {
    if (!notice.read && !notice.waiting) mark(notice.id);
    onClose();
    if (target.task) go('tasks', { task: target.task });
    else go(target.page, target.params);
  }
  return (
    <li className="notice-row">
      <div>
        <div className="notice-labels">
          {notice.waiting ? <Badge tone="warn">Needs your answer</Badge> : !notice.read && <Badge tone="info">Unread</Badge>}
          <span>{KINDS[notice.category]?.[0] || 'System'}</span>
          <time title={fmt.time(notice.created_at)}>{fmt.ago(notice.created_at)}</time>
        </div>
        <strong>{notice.title}</strong>
        {(notice.body || notice.message) && <p>{notice.body || notice.message}</p>}
        {notice.deliveries?.length > 0 && (
          <div className="notice-labels">
            {notice.deliveries.map((d) => (
              <span key={d.channel} title={String(d.reason || d.error || '').replaceAll('_', ' ')}>
                <StatusBadge status={d.status} label={[CHANNELS[d.channel] || d.channel, STATUS[d.status] || d.status].join(' · ')} />
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="notice-controls">
        {(target?.task || target?.page) && (
          <button className="btn btn-sm" disabled={busy} onClick={openTarget}>
            {target.task ? 'Open task' : `Open ${pageOf(target.page).label}`}
          </button>
        )}
        {target?.href && <Out href={target.href}>View on web</Out>}
        {!notice.read && !notice.waiting && (
          <button className="btn btn-sm" disabled={busy} onClick={() => mark(notice.id)}>
            Mark read
          </button>
        )}
      </div>
    </li>
  );
}

export default function NotificationInbox({ unread, onClose }) {
  const { go, role, origin, page } = useOrkosi();
  const { busy, run } = useAct();
  const [filters, setFilters] = useState({});
  const [index, setIndex] = useState(0);
  const { category, channel, delivery_status: status, unread: only } = filters;
  const pin = !index && !category && !channel && !status && !only;
  const read = useLoad(
    async () => {
      const result = await api.get('/notifications', { ...filters, limit: SIZE, offset: index * SIZE });
      const items = listOf(result, 'notifications');
      return { items, total: Number(result.page?.total ?? result.meta?.total ?? items.length) };
    },
    [filters, index],
    { every: 30000, live: 'notification' },
  );
  const questions = useLoad(async () => listOf(await api.get('/notifications/waiting')), [], {
    skip: !pin,
    every: 30000,
    live: 'notification',
  });
  const total = read.data?.total;
  const reload = () => {
    unread.reload(true);
    read.reload();
    if (pin) questions.reload();
  };
  // The last matching row can disappear when filtering the inbox to unread only.
  useEffect(() => {
    if (!read.loading && index && total <= index * SIZE) setIndex(Math.max(0, Math.ceil(total / SIZE) - 1));
  }, [read.loading, total, index]);
  const mark = async (id) => {
    const success = await run(async () => {
      if (id != null) await api.patch('/notifications/' + seg(id) + '/read');
      else await api.post('/notifications/read-all', category ? { category } : {});
      return true;
    });
    if (success) reload();
  };
  const filter = (key) => (value) => {
    setFilters({ ...filters, [key]: value || undefined });
    setIndex(0);
  };
  const canEdit = page.id !== 'settings:notifications' && maySee(pageOf('settings:notifications'), role);
  return (
    <Modal
      title="Notifications"
      hint={unread.data ? fmt.num(unread.data.count) + ' unread across your workspace' : 'Your workspace inbox'}
      wide
      onClose={onClose}
      actions={
        <>
          <Out href={origin + '/app/notifications'}>Inbox on web</Out>
          {canEdit && (
            <button
              className="btn"
              onClick={() => {
                onClose();
                go('settings:notifications');
              }}
            >
              Preferences
            </button>
          )}
        </>
      }
    >
      <div className="notice-filters">
        <Pick
          label="Read status"
          disabled={busy}
          value={only || ''}
          options={[
            ['', 'All notifications'],
            ['true', 'Unread only'],
          ]}
          onChange={filter('unread')}
        />
        <Pick
          label="Notification category"
          disabled={busy}
          value={category || ''}
          options={[['', 'All categories'], ...Object.entries(KINDS).map(([k, [v]]) => [k, v])]}
          onChange={filter('category')}
        />
        <Pick
          label="Delivery channel"
          disabled={busy}
          value={channel || ''}
          options={[['', 'All channels'], ...Object.entries(CHANNELS)]}
          onChange={filter('channel')}
        />
        <Pick
          label="Delivery status"
          disabled={busy}
          value={status || ''}
          options={[['', 'All deliveries'], ...Object.entries(STATUS)]}
          onChange={filter('delivery_status')}
        />
      </div>
      <div className="row between">
        <button className="btn btn-sm" disabled={busy || read.loading} onClick={reload}>
          <Icon name="refresh-cw" /> Refresh
        </button>
        {!channel && !status && (
          <button className="btn btn-sm" disabled={busy || read.loading || unread.data?.count === 0} onClick={() => mark()}>
            {category ? 'Mark this category read' : 'Mark all read'}
          </button>
        )}
      </div>
      {pin && questions.error && (
        <p className="muted" role="alert">
          Waiting questions could not be refreshed.
        </p>
      )}
      <Load state={read}>
        {({ items, total }) => {
          const rows = inboxRows(items, questions.data || [], pin);
          return (
            <>
              {rows.length ? (
                <ul className="notice-items">
                  {rows.map((n) => (
                    <HistoryRow key={n.id} notice={n} mark={mark} busy={busy || read.loading} onClose={onClose} />
                  ))}
                </ul>
              ) : (
                <Empty icon="bell" title={only ? 'No unread notifications' : 'No notifications here'} />
              )}
              <Pager page={index} size={SIZE} total={total} onPage={setIndex} one="notification" />
            </>
          );
        }}
      </Load>
    </Modal>
  );
}
