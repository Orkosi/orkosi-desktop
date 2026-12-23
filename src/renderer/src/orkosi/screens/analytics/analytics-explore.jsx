/**
 * Analytics › Explore — the visits, asked any way the person wants. Overview is the question itself: a period, a
 * comparison, filters, a measure on the chart, and what the visits are grouped by. The other tabs are one thing each:
 * the world map, single visits page by page, pages, sources, devices, events, a quick funnel, who is there now, and
 * what is measured at all.
 *
 *   GET /api/customer-apps/:appId/insights/stats/*         Overview (_explore-overview.jsx)
 *   GET /api/customer-apps/:appId/insights/analytics/*     the other tabs (_explore-map, -sessions, -lists, -live)
 *   Settings: _explore-settings.jsx and _stats-settings.jsx
 */
import { useState } from 'react';
import { Page, Tabs } from '../../kit.jsx';
import { RangeSelect, withApp } from './_parts.jsx';
import { Overview } from './_explore-overview.jsx';
import { WorldMap } from './_explore-map.jsx';
import { Sessions } from './_explore-sessions.jsx';
import { Devices, Events, Pages, QuickFunnel, Sources } from './_explore-lists.jsx';
import { Live } from './_explore-live.jsx';
import { Settings } from './_explore-settings.jsx';

const TABS = [
  { id: 'overview', label: 'Overview', of: Overview },
  { id: 'map', label: 'World map', of: WorldMap },
  { id: 'sessions', label: 'Sessions', of: Sessions },
  { id: 'pages', label: 'Pages', of: Pages },
  { id: 'sources', label: 'Sources', of: Sources },
  { id: 'devices', label: 'Devices', of: Devices },
  { id: 'events', label: 'Events', of: Events },
  { id: 'funnel', label: 'Funnel', of: QuickFunnel },
  { id: 'live', label: 'Live', of: Live },
  { id: 'settings', label: 'Settings', of: Settings },
];

function Explore({ base }) {
  const [tab, setTab] = useState('overview');
  const [range, setRange] = useState('30d');
  const [look, setLook] = useState({}); // (a country or a page pressed elsewhere opens the visits that were there)
  const Shown = TABS.find((t) => t.id === tab).of;
  // Overview has periods of its own; Live is about the last five minutes
  const ranged = tab !== 'overview' && tab !== 'live';
  return (
    <Page actions={ranged && <RangeSelect value={range} onChange={setRange} />}>
      <Tabs
        items={TABS}
        value={tab}
        onChange={(id) => {
          setLook({});
          setTab(id);
        }}
        label="Explore"
      />
      <Shown
        base={base}
        range={range}
        look={look}
        onLook={(what) => {
          setLook(what);
          setTab('sessions');
        }}
      />
    </Page>
  );
}

export default withApp(Explore);
