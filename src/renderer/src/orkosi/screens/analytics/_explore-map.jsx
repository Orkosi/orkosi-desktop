/**
 * _explore-map.jsx — Explore › World map: how many people came and from where, on the pixel map the website draws
 * (_world.json is its own grid of land), and as a list of countries or cities. A country opens its visits.
 *
 *   GET /api/customer-apps/:appId/insights/analytics/geo?range=
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Empty, Load, Panel, Stats, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Change } from './_parts.jsx';
import { countryName, rangeWords, share } from './_words.js';
import world from './_world.json';

const MEASURES = [
  { id: 'visitors', label: 'Visitors' },
  { id: 'visits', label: 'Visits' },
  { id: 'views', label: 'Views' },
];
/** A country as one shape: a small square for each cell of the grid it covers. */
const SHAPES = world.countries.map((c) => ({
  code: c.iso2,
  name: c.name,
  path: c.cells
    .map(
      (i) =>
        `M${(i % world.cols) * world.cell + 0.5} ${Math.floor(i / world.cols) * world.cell + 0.5}h${world.cell - 1}v${world.cell - 1}h${1 - world.cell}z`,
    )
    .join(''),
}));

function PixelMap({ countries, measure, onPick }) {
  const [at, setAt] = useState(null);
  const by = new Map(countries.map((c) => [String(c.country).toUpperCase(), Number(c[measure]) || 0]));
  const most = Math.max(1, ...by.values());
  return (
    <figure className="an-map">
      <svg viewBox={world.viewBox} role="group" aria-label={`World map: ${measure} by country`} onMouseLeave={() => setAt(null)}>
        {SHAPES.map((c) => {
          const n = by.get(c.code) || 0;
          const words = `${c.name}: ${fmt.num(n)} ${measure}`;
          if (!n) return <path key={c.code} d={c.path} onMouseEnter={() => setAt(null)} />;
          return (
            <path
              key={c.code}
              d={c.path}
              className="is-seen"
              style={{ '--an-heat': `${Math.round(25 + (n / most) * 75)}%` }}
              tabIndex={0}
              role="button"
              aria-label={words}
              onMouseEnter={() => setAt(words)}
              onFocus={() => setAt(words)}
              onClick={() => onPick(c.code)}
              onKeyDown={(e) => e.key === 'Enter' && onPick(c.code)}
            />
          );
        })}
      </svg>
      <figcaption>{at || 'The stronger the colour, the more of them. Press a country to see its sessions.'}</figcaption>
    </figure>
  );
}

export function WorldMap({ base, range, onLook }) {
  const [measure, setMeasure] = useState('visitors');
  const [kind, setKind] = useState('countries');
  const geo = useLoad(() => api.get(`${base}/analytics/geo`, { range }), [base, range], { every: 60000 });
  return (
    <Load state={geo}>
      {(body) => {
        const { countries = [], cities = [], totals = {}, delta = {}, consent = {} } = itemOf(body);
        const change = (key, words) => (
          <>
            <Change delta={delta?.[key]} /> {words}
          </>
        );
        const all = Number(totals[measure]) || 0;
        const rows = (kind === 'cities' ? cities : countries).slice(0, 25);
        return (
          <>
            <Stats
              items={[
                { label: 'Visitors', value: fmt.num(totals.visitors), hint: change('visitors', 'people only, no robots') },
                { label: 'Visits', value: fmt.num(totals.visits), hint: change('visits', 'sessions') },
                {
                  label: 'Countries',
                  value: fmt.num(countries.length),
                  hint: `${share(totals.visitors ? (totals.located || 0) / totals.visitors : 0)} of visitors located`,
                },
                {
                  label: 'Consent rate',
                  value: consent.rate === null || consent.rate === undefined ? 'Not asked' : share(consent.rate),
                  hint: `${fmt.num(consent.granted || 0)} granted, ${fmt.num(consent.denied || 0)} declined, ${fmt.num(consent.none || 0)} no answer`,
                },
              ]}
            />
            <Panel
              title="Where your visitors are"
              hint={`The ${rangeWords(range)}`}
              actions={<Tabs items={MEASURES} value={measure} onChange={setMeasure} label="Map measure" />}
            >
              {countries.length ? (
                <PixelMap countries={countries} measure={measure} onPick={(country) => onLook({ country })} />
              ) : (
                <Empty icon="globe" title="No located visitors yet">
                  Countries appear as soon as a person visits a page of your product.
                </Empty>
              )}
            </Panel>
            {countries.length > 0 && (
              <Panel
                title="Top places"
                flush
                actions={
                  <Tabs
                    items={[
                      { id: 'countries', label: 'Countries' },
                      { id: 'cities', label: 'Cities' },
                    ]}
                    value={kind}
                    onChange={setKind}
                    label="Top places"
                  />
                }
              >
                <Table
                  label="Top places"
                  rows={rows}
                  keyOf={(r) => `${r.country}${r.region || ''}${r.city || ''}`}
                  onRow={(r) => onLook({ country: r.country })}
                  empty="No city was recorded in this period."
                  cols={[
                    {
                      key: 'place',
                      label: kind === 'cities' ? 'City' : 'Country',
                      render: (r) =>
                        kind === 'cities' ? (
                          <>
                            {r.city || r.region || 'Unknown'} <span className="muted">{countryName(r.country) || r.country}</span>
                          </>
                        ) : (
                          countryName(r.country) || r.country
                        ),
                    },
                    ...MEASURES.map((m) => ({ key: m.id, label: m.label, align: 'right', render: (r) => fmt.num(r[m.id]) })),
                    { key: 'share', label: 'Share', align: 'right', render: (r) => (all ? share((Number(r[measure]) || 0) / all) : '') },
                  ]}
                />
              </Panel>
            )}
          </>
        );
      }}
    </Load>
  );
}
