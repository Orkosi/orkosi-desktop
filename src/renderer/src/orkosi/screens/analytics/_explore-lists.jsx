/**
 * _explore-lists.jsx — Explore › Pages, Sources, Devices and Events (all read from one answer) and the quick Funnel
 * (a journey typed on the spot, not saved).
 *
 *   GET /api/customer-apps/:appId/insights/analytics/pages?range=
 *   GET /api/customer-apps/:appId/insights/analytics/funnel?range=&steps=/,/pricing,signup
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Columns, Empty, Icon, Load, Panel, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { Ranked } from './_parts.jsx';
import { Steps } from './_funnels.jsx';
import { deviceWords, groupSources, plural, rangeWords, share, sourceWords, valueWords } from './_words.js';

/** One answer for four tabs: each shows its part of it. */
function OfPages({ base, range, children }) {
  const read = useLoad(() => api.get(`${base}/analytics/pages`, { range }), [base, range], { every: 60000 });
  return <Load state={read}>{(body) => children(itemOf(body))}</Load>;
}

/** The ten pages with the most of `key` (entries or exits), each with its share of them all. */
function topBy(pages, key) {
  const all = pages.reduce((n, p) => n + (Number(p[key]) || 0), 0);
  return pages
    .filter((p) => Number(p[key]) > 0)
    .sort((a, b) => b[key] - a[key])
    .slice(0, 10)
    .map((p) => ({ key: p.path, label: p.path, value: p[key], words: `${fmt.num(p[key])} (${share(p[key] / all)})` }));
}

export const Pages = ({ base, range, onLook }) => (
  <OfPages base={base} range={range}>
    {({ pages = [] }) => {
      const pick = (item) => onLook({ path: item.key });
      return (
        <>
          <Panel title="Pages" hint={`The ${rangeWords(range)}. Press a page to see the sessions that opened it.`} flush>
            {pages.length ? (
              <Table
                label="Pages"
                rows={pages}
                keyOf={(p) => p.path}
                onRow={(p) => onLook({ path: p.path })}
                cols={[
                  { key: 'path', label: 'Page', mono: true },
                  ...[
                    ['views', 'Views'],
                    ['visitors', 'Visitors'],
                    ['visits', 'Visits'],
                    ['entries', 'Entries'],
                    ['exits', 'Exits'],
                  ].map(([key, label]) => ({ key, label, align: 'right', render: (p) => fmt.num(p[key] ?? 0) })),
                ]}
              />
            ) : (
              <Empty icon="file-text" title="No page views yet">
                Figures appear as soon as a person visits a page of your product.
              </Empty>
            )}
          </Panel>
          {pages.length > 0 && (
            <Columns>
              <Panel title="Entry pages" hint="Where sessions started">
                <Ranked label="Entry pages" items={topBy(pages, 'entries')} onPick={pick} />
              </Panel>
              <Panel title="Exit pages" hint="Where sessions ended">
                <Ranked label="Exit pages" items={topBy(pages, 'exits')} onPick={pick} />
              </Panel>
            </Columns>
          )}
        </>
      );
    }}
  </OfPages>
);

export const Sources = ({ base, range }) => (
  <OfPages base={base} range={range}>
    {({ referrers = [], utm = [] }) => {
      const campaigns = utm.filter((u) => u.campaign || u.medium);
      return (
        <>
          <Panel title="Source groups" hint={`Direct, search, social, AI assistants, email, other, ${rangeWords(range)}`}>
            <Ranked
              label="Source groups"
              empty="No sources yet. Figures appear as soon as a person visits a page of your product."
              items={groupSources(referrers).map((g) => ({
                key: g.key,
                label: (
                  <>
                    <Icon name={g.icon} size={14} /> {g.label}
                  </>
                ),
                sub: `${plural(g.visitors, 'visitor')}, ${plural(g.sources, 'source')}`,
                value: g.visits,
                words: `${fmt.num(g.visits)} (${share(g.share)})`,
              }))}
            />
          </Panel>
          <Columns>
            <Panel title="Sources" hint="Visits from each">
              <Ranked
                label="Sources"
                empty="No sources yet."
                items={referrers.map((r) => ({
                  key: r.host || 'direct',
                  label: sourceWords(r.host),
                  sub: plural(r.visitors, 'visitor'),
                  value: r.visits,
                }))}
              />
            </Panel>
            <Panel title="Campaigns (UTM)" hint="Visits from links you tagged">
              <Ranked
                label="Campaigns"
                empty="No campaign traffic yet. Links with utm_campaign or utm_medium land here. A link with only utm_source is listed under Sources."
                items={campaigns.map((u) => ({
                  key: `${u.source}|${u.medium}|${u.campaign}`,
                  label: u.campaign || u.medium,
                  sub: [u.source, u.campaign && u.medium].filter(Boolean).join(' / '),
                  value: u.visits,
                }))}
              />
            </Panel>
          </Columns>
        </>
      );
    }}
  </OfPages>
);

export const Devices = ({ base, range }) => (
  <OfPages base={base} range={range}>
    {({ devices = [], browsers = [] }) => (
      <Columns>
        <Panel title="Devices" hint={`Visits, ${rangeWords(range)}`}>
          <Ranked
            label="Devices"
            empty="No devices yet."
            items={devices.map((d) => ({
              key: d.device || 'unknown',
              label: deviceWords(d.device),
              sub: plural(d.visitors, 'visitor'),
              value: d.visits,
            }))}
          />
        </Panel>
        <Panel title="Browsers" hint={`Visits, ${rangeWords(range)}`}>
          <Ranked
            label="Browsers"
            empty="No browsers yet."
            items={browsers.map((b) => ({
              key: b.browser || 'unknown',
              label: valueWords('browser', b.browser),
              sub: plural(b.visitors, 'visitor'),
              value: b.visits,
            }))}
          />
        </Panel>
      </Columns>
    )}
  </OfPages>
);

export const Events = ({ base, range }) => (
  <OfPages base={base} range={range}>
    {({ events = [], retention: r = {} }) => (
      <>
        <Stats
          items={[
            {
              label: 'Returning visitors',
              value: share(r.visitor_rate ?? 0),
              hint: `${fmt.num(r.repeat_visitors || 0)} of ${fmt.num(r.visitors || 0)} came back`,
            },
            {
              label: 'Returning users',
              value: share(r.user_rate ?? 0),
              hint: `${fmt.num(r.returning_users || 0)} of ${fmt.num(r.identified || 0)} signed-in users`,
            },
            {
              label: 'Events',
              value: fmt.num(events.reduce((n, e) => n + (Number(e.count) || 0), 0)),
              hint: `${fmt.num(events.length)} different, ${rangeWords(range)}`,
            },
          ]}
        />
        <Panel title="Events" hint="How often each was sent">
          <Ranked
            label="Events"
            empty="No custom events yet. Call window.orkosi.track('name') in your product; each call lands here with its sessions and visitors."
            items={events.map((e) => ({
              key: e.name,
              label: e.name,
              sub: `${plural(e.visits, 'session')}, ${plural(e.visitors, 'visitor')}`,
              value: e.count,
            }))}
          />
        </Panel>
      </>
    )}
  </OfPages>
);

export function QuickFunnel({ base, range }) {
  const [draft, setDraft] = useState('/, /pricing, signup');
  const [steps, setSteps] = useState('');
  const read = useLoad(() => api.get(`${base}/analytics/funnel`, { range, steps }), [base, range, steps], { skip: !steps });
  const ask = (event) => {
    event.preventDefault();
    const words = draft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setSteps(words.slice(0, 6).join(','));
  };
  const how = 'Up to six steps: a page path like /pricing or an event name like signup, in order, separated by commas.';
  return (
    <Panel title="Funnel" hint={`Sessions that reached each step in order, ${rangeWords(range)}`}>
      <div className="an-stack">
        <form className="an-bar" onSubmit={ask}>
          <input
            className="input an-wide"
            aria-label="Funnel steps"
            value={draft}
            placeholder="/, /pricing, signup"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="btn btn-sm" disabled={!draft.trim()}>
            Run
          </button>
        </form>
        {steps ? (
          <Load state={read}>
            {(body) => {
              const rows = itemOf(body).steps || [];
              if (!Number(rows[0]?.sessions))
                return (
                  <Empty icon="funnel" title="No session reached the first step">
                    {how}
                  </Empty>
                );
              return (
                <Steps
                  label="Funnel"
                  steps={rows.map((s) => ({
                    key: s.step,
                    label: `${s.step}. ${s.key}`,
                    count: s.sessions,
                    share: s.rate * 100,
                    right: s.step === 1 ? 'began' : `${share(s.rate)} of all, ${share(s.step_rate)} of the step before`,
                  }))}
                />
              );
            }}
          </Load>
        ) : (
          <Empty icon="funnel" title="Build a funnel">
            {how}
          </Empty>
        )}
      </div>
    </Panel>
  );
}
