/**
 * _health-logs.jsx — App health › Logs: the last hundred lines one function of the app wrote, filtered by words.
 *
 *   GET /api/telemetry/:appId/logs?functionName=&filterPattern=&limit=100
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Empty, Icon, Load, Panel, SearchBox, Skeleton, useLoad } from '../../kit.jsx';
import { Choose } from './_parts.jsx';
import { Log } from './_log.jsx';

const nameOf = (f) => (f.env === 'prod' ? 'Live site' : f.env === 'dev' ? 'Test copy' : f.name);

export function FunctionLogs({ data, base }) {
  const functions = data.lambda?.functions || [];
  const [chosen, setChosen] = useState('');
  const [filter, setFilter] = useState('');
  const name = chosen || (functions.find((f) => f.env === 'prod') || functions[0])?.name;
  const read = useLoad(
    () => api.get(`${base}/logs`, { functionName: name, limit: 100, ...(filter ? { filterPattern: filter } : {}) }),
    [base, name, filter],
    { skip: !name },
  );
  if (!name)
    return (
      <Panel>
        <Empty icon="cloud" title="No functions deployed">
          Logs will appear once your app has running functions.
        </Empty>
      </Panel>
    );
  return (
    <Panel
      title="Function logs"
      hint="For developers: what your app's server wrote, newest hundred lines"
      flush
      actions={
        <>
          <Choose label="Function" value={name} options={functions.map((f) => [f.name, nameOf(f)])} onChange={setChosen} />
          <SearchBox value={filter} onChange={(words) => setFilter(words.trim())} placeholder="Filter logs" />
          <button type="button" className="icon-btn" aria-label="Read again" onClick={() => read.reload()}>
            <Icon name="rotate-cw" size={14} />
          </button>
        </>
      }
    >
      <Load state={read} skeleton={<Skeleton lines={8} />}>
        {(body) => (
          <Log
            label="Function logs"
            events={listOf(body).map((l) => ({ at: l.timestamp, message: l.message }))}
            empty={filter ? `No line matches ${filter}.` : 'Your app wrote no lines.'}
          />
        )}
      </Load>
    </Panel>
  );
}
