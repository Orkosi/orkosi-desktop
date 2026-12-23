/**
 * _usage-logs.jsx — Resource usage › Runtime logs: what the site's server wrote in the last fifteen minutes. For a
 * developer, so it is closed until asked for.
 *
 *   GET /api/customer-apps/:appId/hosting/environments/:env/logs?from=&filter=&limit=100&nextToken=
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Failed, Icon, Panel, SearchBox, Skeleton } from '../../kit.jsx';
import { Log } from './_log.jsx';

const MINUTES = 15;

export function UsageLogs({ base, env }) {
  const [filter, setFilter] = useState('');
  const [state, setState] = useState(null); // null: closed

  /** Reads from the start, or (with `more`) the lines that follow the ones shown. */
  const read = async (words = filter, more = null) => {
    const from = more?.from || new Date(Date.now() - MINUTES * 60000).toISOString();
    setState({ ...(more || { events: [] }), from, reading: true, error: null });
    try {
      const query = { from, limit: 100, ...(words ? { filter: words } : {}), ...(more ? { nextToken: more.next } : {}) };
      const out = itemOf(await api.get(`${base}/environments/${env.env}/logs`, query));
      setState({
        from,
        events: [...(more?.events || []), ...(out.events || [])],
        next: out.nextToken || null,
        missing: Boolean(out.missing),
        error: out.error ? { message: out.error } : null,
      });
    } catch (error) {
      setState({ from, events: more?.events || [], error });
    }
  };
  const search = (words) => {
    setFilter(words.trim());
    read(words.trim());
  };
  return (
    <Panel
      title="Runtime logs"
      hint="For developers: what your site's server wrote while it ran. You do not need it to read the charts above."
      flush={Boolean(state)}
      actions={
        <>
          {state && (
            <>
              <SearchBox value={filter} onChange={search} placeholder="Filter, like ERROR" />
              <button type="button" className="icon-btn" aria-label="Read again" disabled={state.reading} onClick={() => read()}>
                <Icon name="rotate-cw" size={14} />
              </button>
            </>
          )}
          <button type="button" className="btn btn-sm" aria-expanded={Boolean(state)} onClick={() => (state ? setState(null) : read())}>
            {state ? 'Hide logs' : 'Show logs'}
          </button>
        </>
      }
    >
      {state && (
        <>
          {state.error ? (
            <Failed error={state.error} onRetry={() => read()} />
          ) : state.reading && !state.events.length ? (
            <Skeleton lines={6} />
          ) : (
            <Log
              label="Runtime logs"
              events={state.events.map((e) => ({ at: e.t, message: e.message }))}
              empty={
                state.missing
                  ? 'Logs appear once the first deployment of this copy is live.'
                  : filter
                    ? `No line of the last ${MINUTES} minutes matches ${filter}.`
                    : `Your site wrote no lines in the last ${MINUTES} minutes.`
              }
            />
          )}
          {state.next && (
            <div className="an-pager">
              <button type="button" className="btn btn-sm" disabled={state.reading} onClick={() => read(filter, state)}>
                Load more
              </button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
