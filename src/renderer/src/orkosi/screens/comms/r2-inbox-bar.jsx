/**
 * r2-inbox-bar.jsx: the channel bar of the Inbox, as on the website (pages/Marketing/inbox/conversations/ChannelBar):
 * who writes (Everyone, Clients, Team, each with how many conversations have something unread), and every channel the
 * inbox serves with its real mark, the connected ones first with their unread count, the ones not connected yet
 * dashed, the ones the platform switched off marked "Soon". Under it, how many channels are connected. A channel
 * that is not connected still filters, and the bar then says where it is connected. Also the small parts the rows
 * of the conversation screens share: a count pill, a review's stars.
 * Counts: GET /marketing/inbox/overview (`channels[].unread_threads`, `audiences.{client,team}.unread_threads`).
 */
import { NetworkMark } from '../../NetworkMark.jsx';
import { Badge, Icon, Tabs, fmt } from '../../kit.jsx';
import { AUDIENCE_HINTS, AUDIENCE_LABELS, AUDIENCE_OPTIONS, connectedLine, entriesOf } from './r2-inbox-model.js';
import './r2-inbox.css';

/** How many, on a small pill; nothing when there is nothing to count. */
export const Pill = ({ n, label = 'not read' }) =>
  Number(n) > 0 ? (
    <span className="r2i-pill" aria-label={`${fmt.num(n)} ${label}`}>
      {fmt.num(n, true)}
    </span>
  ) : null;

/** The stars of a review, 1 to 5 of them lit. */
export const Stars = ({ n }) =>
  n ? (
    <span className="r2i-stars" role="img" aria-label={`${n} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name="star" size={12} className={i <= n ? '' : 'is-off'} />
      ))}
    </span>
  ) : null;

/**
 * @param {{ entries: any[], audience: string, onAudience: (a: string) => void, unread: { all: number, client: number, team: number },
 *   channel: string, onChannel: (id: string) => void, onConnect: (entry: any) => void }} props
 */
export function ChannelBar({ entries, audience, onAudience, unread, channel, onChannel, onConnect }) {
  const shown = entriesOf(entries, audience);
  const picked = entries.find((e) => e.id === channel);
  const hasTeam = entries.some((e) => e.audience === 'team');
  return (
    <section className="r2i-bar" aria-label="Where conversations come from">
      {hasTeam && (
        <Tabs
          label="Who writes"
          value={audience}
          onChange={onAudience}
          items={AUDIENCE_OPTIONS.map((id) => ({ id, label: AUDIENCE_LABELS[id], count: unread[id] || null }))}
        />
      )}
      <div className="r2i-chans" role="group" aria-label="Channels">
        <button type="button" className="r2i-chan" aria-pressed={!channel} onClick={() => onChannel('')}>
          <Icon name="inbox" size={13} /> All channels
        </button>
        {shown.map((e) => (
          <button
            key={e.id}
            type="button"
            className={`r2i-chan ${e.connected ? '' : 'is-off'}`}
            aria-pressed={channel === e.id}
            title={e.connected ? `${fmt.num(e.threads)} conversation${e.threads === 1 ? '' : 's'}` : 'Not connected yet'}
            onClick={() => onChannel(e.id)}
          >
            <NetworkMark id={e.id} size={14} />
            {e.name}
            {e.connected && <Pill n={e.unread} />}
            {e.soon && !e.connected && <Badge tone="muted">Soon</Badge>}
          </button>
        ))}
      </div>
      <div className="r2i-foot">
        <span>{hasTeam ? AUDIENCE_HINTS[audience] || AUDIENCE_HINTS.all : AUDIENCE_HINTS.client}</span>
        <span>{connectedLine(entries)}</span>
      </div>
      {picked && !picked.connected && (
        <div className="cm-note r2i-note-row" role="status">
          <span>
            {picked.soon && picked.soonReason
              ? picked.soonReason
              : `Nothing is connected on ${picked.name} yet. Conversations from there arrive here once it is.`}
          </span>
          {!picked.soon && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onConnect(picked)}>
              Connect {picked.name}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
