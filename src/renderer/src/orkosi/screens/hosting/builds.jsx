/**
 * builds.jsx — every time the code of the product was built and checked.
 *
 *   GET  /api/customer-apps/:appId/builds?limit=                     { data, page.total, meta.reason }
 *   POST /api/customer-apps/:appId/hosting/environments/dev/deploy   "Trigger a build": the test copy, from its newest code
 * A build of the hosting (`deployment-<id>`) opens with its log (_deployment.jsx).
 */
import { useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Load, Out, Page, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, LogBox, Note, WithApp, useAgain, useHosting } from './_parts.jsx';
import { CONFIRM, TRIGGERS, readLine, took } from './_words.js';
import { Deployment } from './_deployment.jsx';
import { buildsSummary } from './r2-host-builds.js';

/** The header of the list, the website's: how many builds, one in progress, how many of the loaded ones failed. */
function Head({ rows, total, loading, onReload }) {
  const s = buildsSummary(rows, total);
  return (
    <div className="ho-bar r2h-builds-head" data-builds-total={s.total} data-builds-active={s.active} data-builds-failed={s.failed}>
      <Badge>{s.countWords}</Badge>
      {s.active > 0 && (
        <Badge tone="info" status="in_progress">
          In progress
        </Badge>
      )}
      {s.failedWords && <Badge tone={s.failed ? 'bad' : 'ok'}>{s.failedWords}</Badge>}
      {s.lastPassedAt && <span className="muted">Last passed {fmt.ago(s.lastPassedAt)}</span>}
      <span className="ho-push" />
      <Btn icon="rotate-cw" busy={loading} onClick={onReload}>
        Refresh
      </Btn>
    </div>
  );
}

/** One word for a build: how it ended, or where it is. */
function BuildBadge({ build }) {
  if (build.status !== 'completed')
    return <Badge tone={build.status === 'queued' ? 'warn' : 'info'}>{build.status === 'queued' ? 'Queued' : 'Building'}</Badge>;
  const ends = { success: ['Passed', 'ok'], failure: ['Failed', 'bad'], cancelled: ['Cancelled', 'muted'] };
  const [word, tone] = ends[build.conclusion] || [fmt.words(build.conclusion || 'Finished'), 'muted'];
  return <Badge tone={tone}>{word}</Badge>;
}

const nameOf = (b) => ({ 'dev build': 'Build for the test copy', 'prod build': 'Build for production' })[b.name] || b.name || 'Build';
const lasted = (b) => (b.status === 'completed' ? took(new Date(b.updated_at) - new Date(b.created_at)) : '');

/** A build made outside the hosting: what is known of it here. */
const Outside = ({ build }) => (
  <>
    <Panel title={nameOf(build)} actions={<BuildBadge build={build} />}>
      <Facts
        items={[
          ['Branch', build.head_branch],
          ['Commit', build.head_sha && <span className="mono">{build.head_sha.slice(0, 12)}</span>],
          ['Started', fmt.time(build.created_at)],
          ['Took', lasted(build)],
          ['Where it ran', build.html_url && <Out href={build.html_url}>Open the build where it ran</Out>],
        ]}
      />
    </Panel>
    {build.error && <Note tone="bad">{build.error}</Note>}
    {build.error_detail && (
      <Panel title="What it wrote">
        <LogBox
          label="Build log"
          lines={String(build.error_detail)
            .split('\n')
            .map((message) => readLine({ message }))}
        />
      </Panel>
    )}
  </>
);

function Builds({ app }) {
  const { role } = useOrkosi();
  const hosting = useHosting(app);
  const [limit, setLimit] = useState(30);
  const [open, setOpen] = useState(null);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(() => api.get(`${app.hub}/builds`, { limit }), [app.id, limit]);
  useAgain(
    state.reload,
    10_000,
    listOf(state.data).some((b) => b.status !== 'completed'),
  );
  const environments = hosting.data?.environments || [];
  const dev = environments.find((e) => e.env === 'dev');
  const start = async () => {
    if (!(await confirm({ ...CONFIRM.deploy(dev), title: 'Start a build?', yes: 'Start the build' }))) return;
    if (await run(() => api.post(`${app.hub}/hosting/environments/dev/deploy`), 'Build started for the test copy.')) state.reload(true);
  };
  if (open) {
    const id = /^deployment-(\d+)$/.exec(open.id)?.[1];
    return (
      <Page title={`Build #${open.run_number}`} back={{ label: 'All builds', onClick: () => setOpen(null) }}>
        {id ? <Deployment app={app} id={id} environments={environments} onChange={() => state.reload(true)} /> : <Outside build={open} />}
      </Page>
    );
  }
  return (
    <Page
      hint="Every time the code of your product changes it is built and checked here before it goes live."
      actions={
        role !== 'viewer' &&
        dev && (
          <Btn icon="hammer" kind="btn-primary" busy={busy || dev.status === 'paused'} onClick={start}>
            Trigger a build
          </Btn>
        )
      }
    >
      {asking}
      {dev?.status === 'paused' && (
        <Note tone="warn">The test copy is paused, so nothing can be built for it. Resume it on the Hosting page.</Note>
      )}
      <Load
        state={state}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="hammer" title="No build yet">
            The first one runs when your product&apos;s code changes.
          </Empty>
        }
      >
        {(body) => (
          <Panel flush label="Builds">
            <Head rows={listOf(body)} total={totalOf(body)} loading={state.loading} onReload={() => state.reload(true)} />
            <Table
              label="Builds"
              rows={listOf(body)}
              onRow={setOpen}
              cols={[
                {
                  key: 'name',
                  label: 'Build',
                  render: (b) => (
                    <span className="ho-cell">
                      <span>{nameOf(b)}</span>
                      <span className="muted">
                        #{b.run_number}
                        {b.error ? ` · ${b.error}` : ''}
                      </span>
                    </span>
                  ),
                },
                { key: 'state', label: 'State', render: (b) => <BuildBadge build={b} /> },
                { key: 'event', label: 'Started by', render: (b) => TRIGGERS[b.event] || fmt.words(b.event) },
                { key: 'branch', label: 'Branch', render: (b) => b.head_branch || '' },
                { key: 'sha', label: 'Commit', mono: true, render: (b) => b.head_sha?.slice(0, 7) || '' },
                { key: 'when', label: 'When', render: (b) => fmt.ago(b.created_at) },
                { key: 'took', label: 'Took', align: 'right', render: lasted },
                {
                  key: 'run',
                  label: '',
                  align: 'right',
                  render: (b) => b.html_url && <Out href={b.html_url}>Open the run</Out>,
                },
              ]}
            />
            {totalOf(body) > limit && (
              <div className="ho-pager">
                <span className="muted">{fmt.num(totalOf(body))} in all</span>
                <Btn onClick={() => setLimit(limit + 30)}>Show more</Btn>
              </div>
            )}
          </Panel>
        )}
      </Load>
    </Page>
  );
}

export default function BuildsScreen() {
  return <WithApp>{(app) => <Builds key={app.id} app={app} />}</WithApp>;
}
