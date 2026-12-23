/**
 * Settings › Webhooks: the addresses of the person's own servers that Orkosi calls when something happens. A row
 * opens the endpoint with its delivery log; a signing secret is shown once, as the server returns it.
 * Routes: GET /settings/webhooks, GET /settings/webhooks/meta/events, POST /settings/webhooks; the others are named
 * in _webhook.jsx, _deliveries.jsx and _older-webhooks.jsx.
 */
import { useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Load, Page, Panel, SearchBox, Table, fmt, useLoad } from '../../kit.jsx';
import { OlderWebhooks } from './_older-webhooks.jsx';
import { Note, Pager, Pick } from './_parts.jsx';
import { WebhookForm } from './_webhook-form.jsx';
import { Secret, Webhook } from './_webhook.jsx';
import { STATUS, eventsWords, healthWords } from './_webhooks.js';

const PAGE = 50;

export default function Webhooks() {
  const { params, go } = useOrkosi();
  const catalogue = useLoad(() => api.get('/settings/webhooks/meta/events').then(itemOf), []);
  const open = (endpoint) => go('settings:webhooks', endpoint ? { endpoint } : {});
  if (params?.endpoint) return <Webhook key={params.endpoint} id={params.endpoint} catalogue={catalogue} onBack={() => open(null)} />;
  return (
    <Page>
      <List catalogue={catalogue} onOpen={open} />
      <OlderWebhooks />
    </Page>
  );
}

function List({ catalogue, onOpen }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState(null); // the new endpoint, with its secret
  const state = useLoad(
    () =>
      api.get('/settings/webhooks', { q: q || undefined, status: status === 'all' ? undefined : status, limit: PAGE, offset: page * PAGE }),
    [q, status, page],
  );
  const { used, max } = state.data?.meta || {};
  const full = Number.isFinite(max) && used >= max;
  const filtering = Boolean(q) || status !== 'all';
  const add = (
    <button type="button" className="btn btn-primary" disabled={full || !catalogue.data} onClick={() => setAdding(true)}>
      Create webhook
    </button>
  );
  return (
    <Panel
      title="Webhooks"
      hint="Orkosi calls your own server when something happens in your workspace: a task finishes, a message arrives, a call ends."
      actions={add}
    >
      <div className="row st-filters">
        <SearchBox value={q} onChange={(v) => (setQ(v), setPage(0))} placeholder="Search by name or address" />
        <Pick
          value={status}
          label="Status"
          options={[['all', 'Any status'], ...Object.entries(STATUS).map(([id, [words]]) => [id, words])]}
          onChange={(v) => (setStatus(v), setPage(0))}
        />
      </div>
      {catalogue.error && <Note tone="warn">The list of events could not be read: {catalogue.error.message}</Note>}
      {full && (
        <Note tone="warn">
          Your workspace has {used} of {max} webhooks. Delete one to add another.
        </Note>
      )}
      <Load state={state}>
        {(body) => {
          const rows = listOf(body);
          if (!rows.length && !filtering)
            return (
              <Empty icon="link" title="No webhooks yet">
                Create your first webhook and your server is told the moment something happens.
              </Empty>
            );
          return (
            <>
              <div className="st-bleed">
                <Table label="Webhooks" cols={COLS} rows={rows} onRow={(w) => onOpen(w.id)} empty="No webhook matches." />
              </div>
              {max > 0 && (
                <p className="muted">
                  {used} of {max} webhooks in this workspace
                </p>
              )}
              {totalOf(body) > PAGE && <Pager page={page} size={PAGE} total={totalOf(body)} onPage={setPage} one="webhook" />}
            </>
          );
        }}
      </Load>
      {adding && (
        <WebhookForm
          catalogue={catalogue.data}
          onClose={() => setAdding(false)}
          onSaved={(endpoint) => {
            setAdding(false);
            setMade(endpoint);
            state.reload(true);
          }}
        />
      )}
      {made && <Secret title="Webhook created" secret={made.secret} signing={catalogue.data?.signing} onClose={() => setMade(null)} />}
    </Panel>
  );
}

const COLS = [
  {
    key: 'name',
    label: 'Name',
    render: (w) => (
      <div className="st-words">
        <span>{w.name}</span>
        <span className="muted">{w.url}</span>
      </div>
    ),
  },
  {
    key: 'status',
    label: 'Status',
    render: (w) => {
      const [words, tone] = STATUS[w.status] || [fmt.words(w.status), 'muted'];
      return <Badge tone={tone}>{words}</Badge>;
    },
  },
  { key: 'events', label: 'Events', render: eventsWords },
  { key: 'health', label: 'Health', render: healthWords },
  {
    key: 'last',
    label: 'Last delivery',
    render: ({ last_delivery: last }) =>
      last
        ? `${fmt.ago(last.at)}, ${last.ok ? 'delivered' : 'failed'}${last.response_status ? ` (HTTP ${last.response_status})` : ''}`
        : 'Never',
  },
];
