/**
 * _requests.jsx — the requests an environment answered: how many went well, and each one of them.
 *
 *   GET /api/customer-apps/:appId/hosting/access-logs?env=&minutes=&limit=&status=&method=&q=&cursor=
 *   GET /api/customer-apps/:appId/hosting/access-logs/summary?env=&minutes=
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Load, SearchBox, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, Note, Pick, clock } from './_parts.jsx';
import { took } from './_words.js';

const RANGES = [
  ['15', 'Last 15 minutes'],
  ['60', 'Last hour'],
  ['360', 'Last 6 hours'],
  ['1440', 'Last 24 hours'],
];
const STATUSES = [
  ['', 'Every answer'],
  ['2xx', 'Went well (2xx)'],
  ['3xx', 'Sent on (3xx)'],
  ['4xx', 'Not found or refused (4xx)'],
  ['5xx', 'Failed (5xx)'],
];
const METHODS = [['', 'Every kind'], ...['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => [m, m])];
const WHY = {
  switched_off: 'The access log is switched off at the moment.',
  no_hostname: 'This environment has no address yet. Requests appear here once it is deployed.',
};
const toneOf = (status) => (status >= 500 ? 'bad' : status >= 400 ? 'warn' : status >= 300 ? 'info' : 'ok');

export function Requests({ app, env }) {
  const [ask, setAsk] = useState({ minutes: '60', status: '', method: '', q: '' });
  const [cursors, setCursors] = useState([null]); // the way back: one cursor per page opened
  const set = (more) => {
    setAsk({ ...ask, ...more });
    setCursors([null]);
  };
  const cursor = cursors.at(-1);
  const given = Object.fromEntries(Object.entries({ ...ask, cursor }).filter(([, v]) => v));
  const state = useLoad(() => api.get(`${app.hub}/hosting/access-logs`, { env, limit: 100, ...given }), [app.id, env, ask, cursor]);
  const sums = useLoad(
    async () => itemOf(await api.get(`${app.hub}/hosting/access-logs/summary`, { env, minutes: ask.minutes })),
    [app.id, env, ask.minutes],
  );
  const classes = sums.data?.classes;
  return (
    <>
      <div className="ho-bar">
        <Pick aria-label="Period" value={ask.minutes} items={RANGES} onChange={(minutes) => set({ minutes })} />
        <Pick aria-label="Answer" value={ask.status} items={STATUSES} onChange={(status) => set({ status })} />
        <Pick aria-label="Kind" value={ask.method} items={METHODS} onChange={(method) => set({ method })} />
        <SearchBox value={ask.q} onChange={(q) => set({ q })} placeholder="Find an address" />
        <span className="ho-push" />
        <Btn icon="rotate-cw" onClick={() => state.reload()}>
          Read again
        </Btn>
      </div>
      {classes && sums.data.available !== false && (
        <Stats
          items={[
            { label: 'Requests', value: fmt.num(sums.data.requests ?? 0) },
            { label: 'Went well', value: fmt.num((classes['2xx'] || 0) + (classes['3xx'] || 0)) },
            { label: 'Not found or refused', value: fmt.num(classes['4xx'] || 0), tone: classes['4xx'] ? 'warn' : undefined },
            { label: 'Failed', value: fmt.num(classes['5xx'] || 0), tone: classes['5xx'] ? 'bad' : undefined },
          ]}
        />
      )}
      <Load state={state}>
        {(body) =>
          body.meta?.available === false ? (
            <Note>{WHY[body.meta.reason] || 'The access log is not available for this environment yet.'}</Note>
          ) : (
            <>
              <Table
                label="Requests"
                rows={listOf(body)}
                empty="No request in this period."
                cols={[
                  { key: 'time', label: 'When', render: (r) => clock(r.time) },
                  { key: 'status', label: 'Answer', render: (r) => <Badge tone={toneOf(r.status)}>{r.status}</Badge> },
                  { key: 'method', label: 'Kind', mono: true },
                  { key: 'path', label: 'Address', mono: true, render: (r) => <span className="ho-value">{r.path}</span> },
                  { key: 'took', label: 'Took', align: 'right', render: (r) => took(r.duration_ms) },
                  { key: 'bytes', label: 'Size', align: 'right', render: (r) => (r.bytes ? fmt.bytes(r.bytes) : '') },
                ]}
              />
              {(cursors.length > 1 || body.page?.has_more) && (
                <div className="ho-pager">
                  <Btn icon="arrow-left" disabled={cursors.length < 2} onClick={() => setCursors(cursors.slice(0, -1))}>
                    Newer
                  </Btn>
                  <Btn icon="arrow-right" disabled={!body.page?.has_more} onClick={() => setCursors([...cursors, body.page.next_cursor])}>
                    Older
                  </Btn>
                </div>
              )}
            </>
          )
        }
      </Load>
    </>
  );
}
