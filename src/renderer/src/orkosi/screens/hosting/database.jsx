/**
 * database.jsx — the data of the product: its tables and their rows, a box to ask it questions, its backups, and
 * what may read it.
 *
 *   GET  /api/customer-apps/:appId/hosting/environments/:env/database/tables
 *   and the routes of _database-table, _database-query, _database-backups and _database-tools
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Load, Meter, Page, Panel, SearchBox, Skeleton, Stats, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { EnvTabs, HostingGate, WithApp, useEnv, useHosting } from './_parts.jsx';
import { bySize, rowsSummary, tableRowsLabel, tableSizes } from './r2-host-database.js';
import './r2-host.css';
import { OneTable } from './_database-table.jsx';
import { Query } from './_database-query.jsx';
import { Backups } from './_database-backups.jsx';
import { DatabaseTools } from './_database-tools.jsx';

const TABS = [
  { id: 'tables', label: 'Tables' },
  { id: 'query', label: 'SQL' },
  { id: 'backups', label: 'Backups' },
  { id: 'tools', label: 'Advice and access' },
];

function Tables({ app, env, onOpen }) {
  const [find, setFind] = useState('');
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/hosting/environments/${env}/database/tables`)), [app.id, env]);
  return (
    <Load
      state={state}
      skeleton={
        <div className="ok-stack">
          <Skeleton tiles={3} />
          <Skeleton rows={5} cols={4} />
        </div>
      }
    >
      {({ tables = [], schema }) => {
        // (rows said as they were measured, never a 0 nobody counted; the size of each beside the whole)
        const rows = rowsSummary(tables);
        const sizes = tableSizes(tables);
        const views = tables.filter((t) => t.kind === 'view').length;
        return (
          <>
            <Stats
              items={[
                {
                  label: 'Tables',
                  value: fmt.num(tables.length - views),
                  hint: views ? `and ${views} ${views === 1 ? 'view' : 'views'}` : undefined,
                },
                {
                  label: 'Size',
                  value: sizes.whole > 0 ? fmt.bytes(sizes.whole) : 'Not measured yet',
                  hint: schema && <span className="mono">{schema}</span>,
                },
                { label: 'Rows', value: rows.value, hint: rows.hint },
              ]}
            />
            <Panel
              title="Tables"
              hint="The largest first. Open one to read its rows."
              flush
              actions={<SearchBox value={find} onChange={setFind} placeholder="Find a table" />}
            >
              <Table
                label="Tables"
                rows={bySize(tables).filter((t) => t.table_name.toLowerCase().includes(find.toLowerCase()))}
                keyOf={(t) => t.table_name}
                onRow={(t) => onOpen(t.table_name)}
                empty={find ? 'No table has that name.' : 'There is no table yet. They are made with the first version of your product.'}
                cols={[
                  { key: 'table_name', label: 'Table', mono: true },
                  { key: 'kind', label: 'Kind', render: (t) => (t.kind === 'view' ? 'View' : 'Table') },
                  {
                    key: 'rows',
                    label: 'Rows',
                    align: 'right',
                    render: (t) => {
                      const words = tableRowsLabel(t);
                      return /^not counted/.test(words) ? <span className="muted">{words}</span> : words;
                    },
                  },
                  {
                    key: 'size',
                    label: 'Size',
                    width: '28%',
                    render: (t) => (
                      <span className="r2h-share" title={`${fmt.pct(sizes.shares.get(t.table_name) || 0)} of the database`}>
                        <Meter value={Number(t.total_bytes) || 0} of={sizes.largest} tone="info" />
                        <span>{t.total_bytes === null || t.total_bytes === undefined ? '—' : fmt.bytes(t.total_bytes)}</span>
                      </span>
                    ),
                  },
                ]}
              />
            </Panel>
          </>
        );
      }}
    </Load>
  );
}

function Database({ app }) {
  const state = useHosting(app);
  const [env, setEnv] = useEnv();
  const [tab, setTab] = useState('tables');
  const [open, setOpen] = useState(null);
  return (
    <Page
      title={open || undefined}
      hint={open ? 'A table of your database' : 'The data your product keeps, and its backups.'}
      back={open ? { label: 'All tables', onClick: () => setOpen(null) } : undefined}
    >
      <HostingGate app={app} state={state}>
        {() =>
          open ? (
            <OneTable key={open} app={app} env={env} table={open} />
          ) : (
            <>
              <div className="ho-bar">
                <EnvTabs value={env} onChange={setEnv} />
                <Tabs items={TABS} value={tab} onChange={setTab} label="Database" />
              </div>
              {tab === 'tables' && <Tables key={env} app={app} env={env} onOpen={setOpen} />}
              {tab === 'query' && <Query key={env} app={app} env={env} />}
              {tab === 'backups' && <Backups key={env} app={app} env={env} />}
              {tab === 'tools' && <DatabaseTools key={env} app={app} env={env} />}
            </>
          )
        }
      </HostingGate>
    </Page>
  );
}

export default function DatabaseScreen() {
  return <WithApp>{(app) => <Database key={app.id} app={app} />}</WithApp>;
}
