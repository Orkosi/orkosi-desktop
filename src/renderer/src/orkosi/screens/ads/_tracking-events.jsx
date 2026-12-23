/**
 * _tracking-events.jsx — the event log across every pixel of the workspace (GET /tracking/events), or of one pixel
 * (GET /tracking/pixels/:id/events), with the pixel and the state as filters, and "Load more (n / total)".
 */
import { useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { Badge, Empty, Field, Load, Panel, Skeleton, Table, fmt, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { isSet } from './_parts.jsx';
import { EVENT, eventName, pathOf, sourceOf } from './_tracking-words.js';

const PAGE = 25;
const STATUSES = [
  ['', 'All events'],
  ['sent', 'Sent'],
  ['queued', 'Waiting'],
  ['failed', 'Refused'],
  ['client_only', 'Sent by the browser'],
  ['test', 'Tests'],
];

export default function EventLog({ pixels = [], turn = 0 }) {
  const [pixel, setPixel] = useState('');
  const [status, setStatus] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const path = pixel ? `/marketing/tracking/pixels/${pixel}/events` : '/marketing/tracking/events';
  const read = useLoad(() => api.get(path, { status: status || undefined, limit }), [path, status, limit, turn]);
  // (the events of one pixel do not repeat its name and network on every row: the chosen pixel gives them)
  const chosen = pixel ? pixels.find((p) => String(p.id) === pixel) : null;
  const pixelOf = (e) => ({ name: e.pixel_name || chosen?.name || e.pixel_id, platform: e.platform || chosen?.platform });
  const pick = (set) => (e) => {
    set(e.target.value);
    setLimit(PAGE);
  };
  return (
    <Panel
      title="Event log"
      hint="Every event the tag reported. Sent means the network confirmed the copy from the server; what identifies a person is kept hashed."
      flush
      actions={
        <div className="adb-filters">
          <Field label="Which pixel">
            <select className="input select select-sm" value={pixel} onChange={pick(setPixel)}>
              <option value="">All pixels</option>
              {pixels.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name || p.pixel_id}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Which events">
            <select className="input select select-sm" value={status} onChange={pick(setStatus)}>
              {STATUSES.map(([id, words]) => (
                <option key={id} value={id}>
                  {words}
                </option>
              ))}
            </select>
          </Field>
        </div>
      }
    >
      <Load state={read} skeleton={<Skeleton rows={4} cols={6} />}>
        {(body) => {
          const rows = listOf(body);
          const total = totalOf(body);
          if (!rows.length)
            return (
              <Empty icon="target" title="No event yet">
                {status || pixel
                  ? 'Nothing matches these filters.'
                  : 'Put the tag on your website and the first page view appears here within seconds.'}
              </Empty>
            );
          return (
            <>
              <Table
                label="Events"
                rows={rows}
                keyOf={(e) => e.id}
                cols={[
                  { key: 'when', label: 'When', render: (e) => fmt.time(e.event_time || e.created_at) },
                  {
                    key: 'event',
                    label: 'Event',
                    render: (e) => (
                      <span className="ad-two">
                        <span>{eventName(e.event_name)}</span>
                        {(e.has_email || e.has_phone) && <span className="muted">With a hashed email or phone</span>}
                      </span>
                    ),
                  },
                  {
                    key: 'pixel',
                    label: 'Pixel',
                    render: (e) => (
                      <span className="ad-inline">
                        <NetworkMark id={pixelOf(e).platform} size={14} />
                        <span>{pixelOf(e).name}</span>
                      </span>
                    ),
                  },
                  { key: 'page', label: 'Page', render: (e) => <span className="adb-cell-path muted" title={e.source_url || ''}>{pathOf(e.source_url) || ''}</span> }, // prettier-ignore
                  {
                    key: 'value',
                    label: 'Value',
                    align: 'right',
                    render: (e) =>
                      isSet(e.custom_data?.value)
                        ? fmt.money(Math.round(Number(e.custom_data.value) * 100), e.custom_data.currency || 'USD')
                        : '',
                  },
                  { key: 'source', label: 'Source', render: (e) => sourceOf(e.attribution) },
                  {
                    key: 'status',
                    label: 'State',
                    render: (e) => (
                      <span className="ad-two">
                        <Badge tone={EVENT[e.status]?.[0]} status={e.status}>
                          {EVENT[e.status]?.[1] || fmt.words(e.status)}
                        </Badge>
                        {e.status === 'failed' && e.last_error && (
                          <span className="adb-cell-error" title={e.last_error}>
                            {e.last_error}
                          </span>
                        )}
                      </span>
                    ),
                  },
                ]}
              />
              {rows.length < total && (
                <div className="ad-more">
                  <button type="button" className="btn btn-sm" onClick={() => setLimit((l) => l + PAGE)}>
                    Load more ({rows.length} / {total})
                  </button>
                </div>
              )}
            </>
          );
        }}
      </Load>
    </Panel>
  );
}
