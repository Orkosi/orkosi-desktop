/**
 * _mailbox-rows.jsx: the rows of the Mailbox's lists, and what can be done to the ones the person ticked.
 * Routes (under /apps/:id/mailbox): DELETE /drafts/:id, POST /drafts/:id/cancel.
 */
import { api, seg } from '../../api.js';
import { Badge, Icon } from '../../kit.jsx';
import { Pick, Tick, count } from './_parts.jsx';
import { ACTION_LABELS, CHANGES, bulkActions, comingTime, rowDate } from './_mailbox-words.js';
import { When } from './_mailbox-when.jsx';

export function ThreadRow({ t, labels, picked, onPick, onStar, onOpen }) {
  const who = t.counterpart?.name || t.counterpart?.address || 'Unknown';
  return (
    <li className={`em-thread ${t.unread ? 'is-new' : ''}`}>
      <Tick checked={picked} label={`Choose the conversation with ${who}`} onChange={onPick} />
      <button
        type="button"
        className={`icon-btn em-star ${t.starred ? 'is-on' : ''}`}
        aria-label={`${t.starred ? 'Remove star from' : 'Star'} the conversation with ${who}`}
        onClick={onStar}
      >
        <Icon name="star" />
      </button>
      <button type="button" className="em-open" onClick={onOpen}>
        <span className="em-who">
          {who}
          {t.message_count > 1 ? ` (${t.message_count})` : ''}
        </span>
        <span>
          {(t.label_ids || []).map((id) => {
            const label = labels.find((l) => l.id === id);
            return label ? (
              <span key={id}>
                <Badge>{label.name}</Badge>{' '}
              </span>
            ) : null;
          })}
          <span className="em-subject">{t.subject || 'No subject'}</span> <span className="muted">{t.excerpt}</span>
        </span>
        <span className="muted">
          {t.has_attachments && <Icon name="paperclip" size={12} />}{' '}
          {t.snoozed ? `Back ${comingTime(t.snoozed_until)}` : rowDate(t.last_message_at)}
        </span>
      </button>
    </li>
  );
}

export function DraftRow({ d, base, run, busy, confirm, again, onOpen }) {
  const to = (d.to || []).map((p) => p.name || p.address || p).join(', ') || 'Nobody yet';
  const waits = ['scheduled', 'sending'].includes(d.status);
  const discard = async () => {
    const yes = await confirm({ title: 'Discard this draft?', body: 'What was written is lost.', yes: 'Discard', danger: true });
    if (yes && (await run(() => api.del(`${base}/drafts/${seg(d.id)}`), 'Draft discarded.'))) again();
  };
  const stop = async () => {
    if (await run(() => api.post(`${base}/drafts/${seg(d.id)}/cancel`), 'It will not leave. It is back in Drafts.')) again();
  };
  return (
    <li className="em-thread">
      <button type="button" className="em-open" disabled={waits} onClick={onOpen}>
        <span className="em-who">{to}</span>
        <span>
          {d.status === 'failed' && <Badge tone="bad">Not sent</Badge>} <span className="em-subject">{d.subject || 'No subject'}</span>{' '}
          <span className="muted">{d.text}</span>
        </span>
        <span className="muted">{waits ? `Leaves ${comingTime(d.scheduled_at)}` : rowDate(d.updated_at)}</span>
      </button>
      {waits ? (
        <button type="button" className="btn btn-sm" disabled={busy} onClick={stop}>
          Do not send
        </button>
      ) : (
        <button type="button" className="icon-btn" aria-label={`Discard the draft to ${to}`} disabled={busy} onClick={discard}>
          <Icon name="trash-2" />
        </button>
      )}
    </li>
  );
}

/** What can be done to the conversations the person ticked, by the folder they are in. */
export function Chosen({ rows, folder, labels, busy, onChange, onDelete }) {
  return (
    <>
      <strong>{count(rows.length, 'conversation', 'conversations')}</strong>
      {bulkActions(folder, rows).map((action) => {
        if (action === 'snooze')
          return <When key={action} kind="snooze" disabled={busy} onPick={(at) => onChange({ snoozed_until: at })} />;
        if (action === 'label')
          return labels.length ? (
            <Pick
              key={action}
              name="Label"
              value=""
              disabled={busy}
              onChange={(id) => id && onChange({ add_labels: [Number(id)] })}
              options={[['', 'Add a label'], ...labels.map((l) => [l.id, l.name])]}
            />
          ) : null;
        return (
          <button
            key={action}
            type="button"
            className={`btn btn-sm ${action === 'delete' ? 'btn-danger' : ''}`}
            disabled={busy}
            onClick={() => (action === 'delete' ? onDelete() : onChange(CHANGES[action]))}
          >
            {ACTION_LABELS[action]}
          </button>
        );
      })}
    </>
  );
}
