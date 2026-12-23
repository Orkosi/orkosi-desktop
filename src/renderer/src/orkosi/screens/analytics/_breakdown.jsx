/**
 * _breakdown.jsx — "the visits by …": the first nine values of the chosen thing with their visitors, and in Details
 * every value with every measure, a search, pages and a CSV. A value pressed becomes a filter of the whole page.
 *
 *   GET /api/customer-apps/:appId/insights/stats/breakdown?dimension=&limit=&offset=&search=      (format=csv: a file)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Load, Modal, Panel, SearchBox, Table, useLoad } from '../../kit.jsx';
import { Choose, Pager, Ranked, SaveCsv } from './_parts.jsx';
import { countryName, dimensionWords, metricWords, valueWords } from './_words.js';

const PAGE = 50;
const MEASURES = [
  ['visitors', 'Visitors'],
  ['visits', 'Visits'],
  ['pageviews', 'Pageviews'],
  ['bounce_rate', 'Bounce rate'],
  ['visit_duration', 'Visit duration'],
];
/** The country beside a city, the browser beside its version: what tells two equal names apart. */
const besideOf = (dim, row) => {
  if ((dim === 'city' || dim === 'region') && row.country) return countryName(row.country);
  return dim === 'browser_version' && row.browser ? row.browser : null;
};

function Details({ stats, dim, query, onPick, onClose }) {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const asked = { ...query, dimension: dim, search };
  const list = useLoad(() => api.get(`${stats}/breakdown`, { ...asked, limit: PAGE, offset }), [stats, JSON.stringify(asked), offset]);
  return (
    <Modal
      title={dimensionWords(dim)}
      hint="Every row for the chosen period and filters. Choose a row to filter the page by it."
      onClose={onClose}
      wide
    >
      <div className="an-bar">
        <SearchBox
          value={search}
          onChange={(words) => {
            setOffset(0);
            setSearch(words.trim());
          }}
        />
        <span className="an-push" />
        <SaveCsv path={`${stats}/breakdown`} query={{ ...asked, format: 'csv' }} name={`analytics-${dim.replace(/[^a-z_]/g, '-')}.csv`} />
      </div>
      <Load state={list}>
        {(body) => {
          const { rows = [], has_more } = itemOf(body);
          return (
            <>
              <div className="an-scroll">
                <Table
                  label={dimensionWords(dim)}
                  rows={rows}
                  keyOf={(r) => `${r.value}${r.country || ''}${r.browser || ''}`}
                  onRow={(r) => onPick({ dim, op: 'is', value: r.value })}
                  empty={search ? 'Nothing matches that.' : 'Nothing in this period.'}
                  cols={[
                    {
                      key: 'value',
                      label: dimensionWords(dim),
                      render: (r) => (
                        <>
                          {valueWords(dim, r.value)} <span className="muted">{besideOf(dim, r)}</span>
                        </>
                      ),
                    },
                    ...MEASURES.map(([key, label]) => ({ key, label, align: 'right', render: (r) => metricWords(key, r[key]) })),
                  ]}
                />
              </div>
              <Pager offset={offset} limit={PAGE} more={has_more} shown={rows.length} onOffset={setOffset} />
            </>
          );
        }}
      </Load>
    </Modal>
  );
}

export function Breakdown({ stats, title, dims, query, every, onPick, empty }) {
  const [chosen, setChosen] = useState(dims[0][0]);
  const [open, setOpen] = useState(false);
  // (a property that no visit of the new period carries is no longer offered)
  const dim = dims.some(([id]) => id === chosen) ? chosen : dims[0][0];
  const asked = { ...query, dimension: dim, limit: 9 };
  const list = useLoad(() => api.get(`${stats}/breakdown`, asked), [stats, JSON.stringify(asked)], { every });
  return (
    <Panel
      title={title}
      actions={
        <>
          {dims.length > 1 && <Choose label={`${title} by`} value={dim} options={dims} onChange={setChosen} />}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(true)}>
            Details
          </button>
        </>
      }
    >
      <Load state={list}>
        {(body) => (
          <Ranked
            label={title}
            empty={empty}
            pickHint="Show only these visits"
            onPick={(item) => onPick({ dim, op: 'is', value: item.value_ })}
            items={(itemOf(body).rows || []).map((r) => ({
              key: `${r.value}${r.country || ''}${r.browser || ''}`,
              value_: r.value,
              label: valueWords(dim, r.value),
              sub: besideOf(dim, r),
              value: r.visitors,
            }))}
          />
        )}
      </Load>
      {open && (
        <Details
          stats={stats}
          dim={dim}
          query={query}
          onClose={() => setOpen(false)}
          onPick={(filter) => {
            setOpen(false);
            onPick(filter);
          }}
        />
      )}
    </Panel>
  );
}
