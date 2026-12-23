/**
 * logs.jsx — what the running site writes, followed as it is written, and every request it answered.
 *
 *   GET /api/customer-apps/:appId/hosting/environments/:env/logs?from=&to=&order=newest&limit=
 *   and the routes of _requests.jsx
 * The search reads the lines already here, ignoring case, and marks the match (as the website does: the server's
 * `filter` is a pattern of the log store, where a phrase with spaces means something else).
 */
import { useMemo, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Load, Page, Panel, SearchBox, Skeleton, Tabs, Toggle, useLoad } from '../../kit.jsx';
import { Btn, EnvTabs, HostingGate, LogBox, Note, Pick, WithApp, clock, useAgain, useEnv, useHosting } from './_parts.jsx';
import { readLine } from './_words.js';
import { Requests } from './_requests.jsx';
import { countWords, matchLines, windowWord } from './r2-host-logs.js';

const RANGES = [
  ['15', 'Last 15 minutes'],
  ['60', 'Last hour'],
  ['360', 'Last 6 hours'],
  ['1440', 'Last 24 hours'],
];
const LEVELS = [
  ['all', 'Every line'],
  ['warn', 'Warnings and errors'],
  ['error', 'Errors only'],
];
const LIMIT = 500;

function ServerLog({ app, env, span }) {
  const [minutes, setMinutes] = useState('60');
  const [filter, setFilter] = useState('');
  const [level, setLevel] = useState('all');
  const [startup, setStartup] = useState(false);
  const [following, setFollowing] = useState(!span);
  const [between, setBetween] = useState(span); // { from, to }: a stretch of time (a run of a job, older lines)
  const state = useLoad(
    async () =>
      itemOf(
        await api.get(`${app.hub}/hosting/environments/${env}/logs`, {
          from: between?.from || new Date(Date.now() - Number(minutes) * 60_000).toISOString(),
          ...(between?.to ? { to: between.to } : {}),
          order: 'newest',
          limit: LIMIT,
        }),
      ),
    [app.id, env, minutes, between],
  );
  const follow = following && !between;
  useAgain(state.reload, 5000, follow);
  const { lines, read, notes, first } = useMemo(() => {
    const all = (state.data?.events || []).map(readLine).sort((a, b) => new Date(a.t) - new Date(b.t));
    const wanted = all.filter((l) =>
      level === 'all' ? true : level === 'warn' ? ['warn', 'error'].includes(l.level) : l.level === 'error',
    );
    const shown = startup ? wanted : wanted.filter((l) => !l.startup);
    return { lines: matchLines(shown, filter), read: shown.length, notes: all.filter((l) => l.startup).length, first: all[0]?.t };
  }, [state.data, level, startup, filter]);
  const [word, tone] = windowWord({ between, following });
  const older = () => {
    const to = new Date(first);
    setBetween({ from: new Date(to.getTime() - Number(minutes) * 60_000).toISOString(), to: to.toISOString() });
  };
  return (
    <>
      <div className="ho-bar">
        <Pick
          aria-label="Period"
          value={minutes}
          items={RANGES}
          onChange={(v) => {
            setMinutes(v);
            setBetween(null);
          }}
        />
        <Pick aria-label="Lines" value={level} items={LEVELS} onChange={setLevel} />
        <SearchBox value={filter} onChange={setFilter} placeholder="Find in the log" />
        <span className="ho-push" />
        {between ? (
          <Btn
            icon="arrow-down"
            onClick={() => {
              setBetween(null);
              setFollowing(true);
            }}
          >
            Back to the newest
          </Btn>
        ) : (
          <Btn icon={following ? 'pause' : 'play'} onClick={() => setFollowing(!following)}>
            {following ? 'Pause' : 'Follow'}
          </Btn>
        )}
        <Btn icon="arrow-left" disabled={!first} onClick={older}>
          Older
        </Btn>
      </div>
      <Load state={state} skeleton={<Skeleton height={440} />}>
        {(data) => (
          <div className="ok-stack">
            {data.error && <Note tone="warn">The log could not be read just now: {data.error}</Note>}
            <div className="r2h-log-bar">
              <Badge tone={tone} status={word.toLowerCase().replace(' ', '_')}>
                {word}
              </Badge>
              <span className="muted" data-log-count={lines.length}>
                {countWords(lines.length, read)}
              </span>
              {between && (
                <span className="muted">
                  {clock(between.from)} to {clock(between.to)}
                </span>
              )}
            </div>
            <LogBox
              tall
              levels
              mark={filter}
              label="Server log"
              lines={lines}
              empty={
                filter && read
                  ? 'No line holds those words.'
                  : notes
                    ? 'Only startup notes in this period.'
                    : 'Nothing was written in this period.'
              }
            />
            <div className="ho-bar">
              <span className="muted">
                {between
                  ? 'A stretch of time: nothing new arrives here.'
                  : follow
                    ? 'New lines arrive by themselves.'
                    : 'Press Follow to see new lines.'}
                {data.truncated ? ' Only the newest lines of this period are shown.' : ''}
              </span>
              <span className="ho-push" />
              {notes > 0 && <Toggle label={`Show startup notes (${notes})`} checked={startup} onChange={setStartup} />}
            </div>
          </div>
        )}
      </Load>
    </>
  );
}

function Logs({ app }) {
  const { params } = useOrkosi();
  const state = useHosting(app);
  const [env, setEnv] = useEnv();
  const [tab, setTab] = useState(params?.tab === 'requests' ? 'requests' : 'server');
  const span = useMemo(() => (params?.from ? { from: params.from, to: params.to } : null), [params]);
  return (
    <Page hint="What your running product writes, and the requests it answered.">
      <HostingGate app={app} state={state}>
        {() => (
          <>
            <div className="ho-bar">
              <EnvTabs value={env} onChange={setEnv} />
              <Tabs
                label="Log"
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'server', label: 'Server log' },
                  { id: 'requests', label: 'Requests' },
                ]}
              />
            </div>
            <Panel label={tab === 'server' ? 'Server log' : 'Requests'}>
              <div className="ok-stack">
                {tab === 'server' ? <ServerLog key={env} app={app} env={env} span={span} /> : <Requests key={env} app={app} env={env} />}
              </div>
            </Panel>
          </>
        )}
      </HostingGate>
    </Page>
  );
}

export default function LogsScreen() {
  return <WithApp>{(app) => <Logs key={app.id} app={app} />}</WithApp>;
}
