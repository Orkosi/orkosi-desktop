/**
 * _explore-sessions.jsx — Explore › Sessions: every visit of the period, found by country or page, and one of them
 * page by page in a window over the list.
 *
 *   GET /api/customer-apps/:appId/insights/analytics/sessions?range=&country=&q=&limit=&offset=
 *   GET /api/customer-apps/:appId/insights/analytics/sessions/:hash
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { Badge, Empty, Facts, Icon, Load, Modal, Panel, SearchBox, Skeleton, Table, fmt, useLoad } from '../../kit.jsx';
import { Pager } from './_parts.jsx';
import { Trail } from './_user-sessions.jsx';
import { countryName, deviceWords, duration, has, placeWords, plural, rangeWords, sourceWords } from './_words.js';

const PAGE = 50;
const deviceOf = (s) =>
  deviceWords(s.device_label) === 'Unknown' ? [s.ua_family, deviceWords(s.device)].filter(Boolean).join(', ') : fmt.words(s.device_label);

function Session({ base, hash, onClose }) {
  const read = useLoad(() => api.get(`${base}/analytics/sessions/${seg(hash)}`), [base, hash]);
  return (
    <Modal title="Session" hint="Every page and event of this visit, in order" onClose={onClose} wide>
      <Load state={read} skeleton={<Skeleton lines={8} />}>
        {(body) => {
          const s = itemOf(body).session;
          return (
            <div className="an-stack">
              <Facts
                items={[
                  ['Started', fmt.time(s.started_at)],
                  ['Lasted', duration(s.duration_s)],
                  ['Where', placeWords(s)],
                  ['Device', deviceOf(s)],
                  ['Source', sourceWords(s.utm?.source || s.referrer)],
                  ['Campaign', [s.utm?.source, s.utm?.medium, s.utm?.campaign].filter(Boolean).join(' / ')],
                  ['Cookies', s.consented ? 'Granted' : 'Cookieless'],
                  ['User', s.user_ref || 'Anonymous'],
                ]}
              />
              <div className="an-scroll">
                <Trail
                  points={(s.hits || []).map((h) => ({
                    at: h.at,
                    path: h.path,
                    words: [h.kind === 'event' && h.name, has(h.duration_s) && duration(h.duration_s)].filter(Boolean).join(', '),
                  }))}
                />
              </div>
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

export function Sessions({ base, range, look }) {
  const [country, setCountry] = useState(look.country || '');
  const [q, setQ] = useState(look.path || '');
  // (another period starts at its first page: the page of the list belongs to the question it was asked for)
  const question = JSON.stringify([range, country, q]);
  const [page, setPage] = useState({ question, offset: 0 });
  const offset = page.question === question ? page.offset : 0;
  const [open, setOpen] = useState(null);
  const list = useLoad(
    () => api.get(`${base}/analytics/sessions`, { range, limit: PAGE, offset, ...(country ? { country } : {}), ...(q ? { q } : {}) }),
    [base, question, offset],
  );
  const total = itemOf(list.data)?.total;
  return (
    <Panel
      title="Sessions"
      hint={total === undefined ? '' : `${plural(total, 'session')}, ${rangeWords(range)}`}
      flush
      actions={
        <>
          {country && (
            <span className="an-chip">
              <span>{countryName(country) || country}</span>
              <button type="button" aria-label="Clear country" onClick={() => setCountry('')}>
                <Icon name="x" size={11} />
              </button>
            </span>
          )}
          <SearchBox value={q} onChange={(words) => setQ(words.trim())} placeholder="Page path" />
        </>
      }
    >
      <Load
        state={list}
        skeleton={<Skeleton rows={6} cols={8} />}
        isEmpty={(body) => !itemOf(body).sessions?.length}
        empty={
          country || q ? (
            <Empty icon="search" title="No session matches that">
              Try another page, or a longer period.
            </Empty>
          ) : (
            <Empty icon="activity" title="No sessions yet">
              A session appears when a person visits a page of your product.
            </Empty>
          )
        }
      >
        {(body) => (
          <>
            <Table
              label="Sessions"
              rows={itemOf(body).sessions}
              keyOf={(s) => s.session_hash}
              onRow={(s) => setOpen(s.session_hash)}
              cols={[
                { key: 'started', label: 'Started', render: (s) => fmt.time(s.started_at) },
                {
                  key: 'path',
                  label: 'First and last page',
                  render: (s) => (
                    <span className="mono">
                      {s.entry_path || '/'}
                      {s.exit_path && s.exit_path !== s.entry_path && ` → ${s.exit_path}`}
                    </span>
                  ),
                },
                { key: 'views', label: 'Pages', align: 'right', render: (s) => fmt.num(s.views) },
                { key: 'duration', label: 'Lasted', align: 'right', render: (s) => duration(s.duration_s) },
                { key: 'where', label: 'Where', render: placeWords },
                { key: 'device', label: 'Device', render: deviceOf },
                { key: 'source', label: 'Source', render: (s) => sourceWords(s.utm?.source || s.referrer) },
                {
                  key: 'user',
                  label: 'User',
                  render: (s) => (s.user_ref ? <Badge tone="info">Signed in</Badge> : <span className="muted">Anonymous</span>),
                },
              ]}
            />
            <Pager
              offset={offset}
              limit={PAGE}
              total={total}
              shown={itemOf(body).sessions.length}
              onOffset={(next) => setPage({ question, offset: next })}
              thing="session"
            />
          </>
        )}
      </Load>
      {open && <Session base={base} hash={open} onClose={() => setOpen(null)} />}
    </Panel>
  );
}
