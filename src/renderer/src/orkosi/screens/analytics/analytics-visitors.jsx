/**
 * Analytics › Visitors — who is visiting the product's site and what they look at: the totals of a period, visitors
 * and pageviews day by day, the most viewed pages, where people came from (with the signups each source brought),
 * their countries, and the events the site sends.
 *
 *   GET /api/customer-apps/:appId/insights/traffic?range=7d|30d|90d
 *   GET /api/customer-apps/:appId/overview     only while nothing was counted: is the site hosted by Orkosi at all?
 *   (which app is the product's: _parts.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Empty, Load, Page, Panel, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { Plot } from './_plot.jsx';
import { RangeSelect, Ranked, withApp } from './_parts.jsx';
import { countryName, dayWords, rangeWords, short, sourceWords } from './_words.js';

const KINDS = { utm: 'Campaign', referrer: 'Referrer', direct: 'Direct' };

/**
 * Why nothing is drawn: page views arrived and were set aside (the tag works), the site is kept somewhere else and
 * lacks the tag, or nobody has come yet. `to` is the page where the person can do something about it.
 */
function whyNothing(traffic, overview) {
  const aside = Math.round(Number(traffic.left_out?.pageviews) || 0);
  if (aside > 0)
    return {
      title: 'No visits from other people yet',
      hint: `Analytics is working. ${aside === 1 ? 'One page view' : `${fmt.num(aside)} page views`} reached it and ${aside === 1 ? 'was' : 'were'} left out, because visits from your own browser and from automated checks are not counted. Visits from other people show here.`,
      waiting: 'Only your own visits so far',
      to: 'ads-tracking',
      door: 'Tracking settings',
    };
  if (overview?.has_site === false) {
    const site = String(overview.site_url || '').replace(/^https?:\/\/|\/$/g, '') || 'your website';
    return {
      title: 'No visitors recorded yet',
      hint: `Your website is not hosted here, so its visits are counted once the tag is on ${site}. Paste it there once and visits show here.`,
      waiting: 'Waiting for the tag on your website',
      to: 'install',
      door: 'Get the tag',
    };
  }
  return {
    title: 'No visitors recorded yet',
    hint: 'Analytics is built into your site. Visits show here as soon as your live site gets its first visitor.',
    waiting: 'Waiting for the first visit',
    to: 'ads-tracking',
    door: 'Tracking settings',
  };
}

function Traffic({ data, range, app }) {
  const { go } = useOrkosi();
  const counted = Boolean(data.tracking_installed);
  const overview = useLoad(() => api.get(`/customer-apps/${app.id}/overview`), [app.id], { skip: counted });
  const why = counted ? null : whyNothing(data, itemOf(overview.data));
  const sum = (key) => (data.daily || []).reduce((n, day) => n + (Number(day[key]) || 0), 0);
  const visitors = sum('visitors');
  const pageviews = sum('pageviews');
  const number = (value, hint) => (counted ? { value: short(value), hint } : { value: 'No signal', hint: why.waiting });
  const acquisition = data.acquisition || [];
  return (
    <>
      <Stats
        items={[
          { label: 'Visitors', ...number(visitors, `Unique visitors, ${rangeWords(range)}`) },
          { label: 'Pageviews', ...number(pageviews, `${visitors ? (pageviews / visitors).toFixed(1) : '0'} pages per visitor`) },
          { label: 'Sessions', ...number(data.sessions, `Visits, ${rangeWords(range)}`) },
          {
            label: 'Signups',
            value: short(data.signups),
            hint: data.first_signup_at ? `First user ${fmt.date(data.first_signup_at)}` : 'No signup yet',
          },
        ]}
      />
      <Panel title="Visitors and pageviews" hint={`Per day, ${rangeWords(range)}`}>
        {why ? (
          <Empty
            icon="globe"
            title={why.title}
            action={
              <button type="button" className="btn btn-sm" onClick={() => go(why.to)}>
                {why.door}
              </button>
            }
          >
            {why.hint}
          </Empty>
        ) : (
          <Plot
            rows={data.daily || []}
            x="day"
            words={dayWords}
            height={240}
            series={[
              { key: 'visitors', label: 'Visitors' },
              { key: 'pageviews', label: 'Pageviews' },
            ]}
            label={`Visitors and pageviews per day, ${rangeWords(range)}`}
          />
        )}
      </Panel>
      <Columns>
        <Panel title="Top pages" hint="Most viewed paths">
          <Ranked
            label="Top pages"
            items={(data.top_pages || []).slice(0, 10).map((p) => ({ key: p.path, label: p.path, value: p.views }))}
            empty={
              counted
                ? 'No pageviews in this period. Pages rank here as visitors arrive.'
                : 'Pages people view show here after the first visit.'
            }
          />
        </Panel>
        <Panel title="Referrers" hint="Where visitors came from" flush={acquisition.length > 0}>
          {acquisition.length > 0 ? (
            <Table
              label="Referrers"
              keyOf={(r) => `${r.kind}:${r.source}`}
              rows={acquisition.slice(0, 10)}
              cols={[
                { key: 'source', label: 'Source', render: (r) => sourceWords(r.source) },
                { key: 'kind', label: 'Kind', render: (r) => <Badge>{KINDS[r.kind] || 'Referrer'}</Badge> },
                { key: 'visits', label: 'Visits', align: 'right', render: (r) => short(r.visits) },
                { key: 'signups', label: 'Signups', align: 'right', render: (r) => short(r.signups) },
              ]}
            />
          ) : (
            <Ranked
              label="Referrers"
              items={(data.referrers || []).slice(0, 10).map((r) => ({ key: r.referrer, label: sourceWords(r.referrer), value: r.views }))}
              empty={
                counted
                  ? 'No referrers yet. Other sites that link to you will appear here.'
                  : 'Sites that send you visitors show here after the first visit.'
              }
            />
          )}
        </Panel>
      </Columns>
      <Columns>
        <Panel title="Countries" hint="Where your visitors are">
          <Ranked
            label="Countries"
            items={(data.countries || [])
              .slice(0, 10)
              .map((c) => ({ key: c.country, label: countryName(c.country) || c.country, value: c.visitors }))}
            empty="Countries come from the visit itself, never from a stored address. New visits fill this in."
          />
        </Panel>
        <Panel title="Events" hint="Signups and custom events your site sends">
          <Ranked
            label="Events"
            items={(data.events || []).slice(0, 10).map((e) => ({ key: e.name, label: e.name, value: e.count }))}
            empty="No events yet. Signups count here by themselves. Call window.orkosi.track('name') on your site to count anything else."
          />
        </Panel>
      </Columns>
    </>
  );
}

function Visitors({ app, base }) {
  const [range, setRange] = useState('30d');
  const traffic = useLoad(() => api.get(`${base}/traffic`, { range }), [base, range], { every: 60000 });
  return (
    <Page actions={<RangeSelect value={range} onChange={setRange} />}>
      <Load state={traffic}>{(body) => <Traffic data={itemOf(body)} range={itemOf(body).range || range} app={app} />}</Load>
    </Page>
  );
}

export default withApp(Visitors);
