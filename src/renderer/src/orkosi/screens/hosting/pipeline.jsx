/**
 * pipeline.jsx — where each finished change is on its way: checked, built, on the test copy, on production.
 *
 *   GET  /api/customer-apps/:appId/pipeline?limit=20&offset=   one row per finished change
 *   POST /api/customer-apps/:appId/pipeline/run-checks         the checks once more on the latest change
 */
import { useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Load, Page, Panel, Rows, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, Note, Pager, WithApp, useAgain } from './_parts.jsx';

const STATES = {
  passed: ['Passed', 'ok'],
  green: ['Passed', 'ok'],
  built: ['Built', 'ok'],
  live: ['Live', 'ok'],
  promoted: ['Promoted', 'ok'],
  replaced: ['Replaced', 'muted'],
  running: ['Running', 'info'],
  building: ['Building', 'info'],
  queued: ['Queued', 'warn'],
  waiting: ['Waiting', 'warn'],
  known_issue: ['Known issue', 'warn'],
  failed: ['Failed', 'bad'],
  regression: ['Failed', 'bad'],
  none: ['Not yet', 'muted'],
};
const Step = ({ at }) => {
  const [word, tone] = STATES[at?.state] || [at?.state ? fmt.words(at.state) : 'Not yet', 'muted'];
  return (
    <span title={at?.label || at?.headline || undefined}>
      <Badge tone={tone}>{word}</Badge>
    </span>
  );
};
const asked = (row) => ['requested', 'queued', 'running'].includes(row?.checks_request?.state);

function Change({ row }) {
  const { go } = useOrkosi();
  return (
    <>
      <Panel
        title="Where it is"
        actions={
          <Btn icon="arrow-right" onClick={() => go('tasks', { task: Number(row.task_id) })}>
            Open the task
          </Btn>
        }
      >
        <Facts
          items={[
            ['Finished', fmt.time(row.merged_at)],
            ['Commit', row.sha_short && <span className="mono">{row.sha_short}</span>],
            ['Image', row.image?.label],
            ['Test copy', [row.test_copy?.label, fmt.time(row.test_copy?.since)].filter(Boolean).join(', ')],
            ['Production', [row.promotion?.label, fmt.time(row.promotion?.at)].filter(Boolean).join(', ')],
          ]}
        />
      </Panel>
      <Panel title="Checks" actions={<Step at={row.checks} />} flush>
        <div className="ok-stack">
          {(row.checks?.headline || row.checks?.detail) && (
            <p className="ok-none">
              {row.checks.headline} <span className="muted">{row.checks.detail}</span>
            </p>
          )}
          {row.checks?.items?.length > 0 && (
            <Rows items={row.checks.items.map((c) => ({ id: c.label, title: c.label, right: <Step at={c} /> }))} />
          )}
        </div>
      </Panel>
    </>
  );
}

const LIMIT = 20;
function Pipeline({ app }) {
  const { role } = useOrkosi();
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const state = useLoad(() => api.get(`${app.hub}/pipeline`, { limit: LIMIT, offset }), [app.id, offset]);
  const rows = listOf(state.data);
  useAgain(
    state.reload,
    15_000,
    rows.some(
      (r) => asked(r) || [r.checks, r.image, r.test_copy, r.promotion].some((s) => ['running', 'building', 'queued'].includes(s?.state)),
    ),
  );
  const again = async () => {
    if (
      !(await confirm({
        title: 'Run the checks again?',
        body: 'The checks run once more on the latest finished change. Your site is not touched; the result shows here when they are done.',
        yes: 'Run the checks',
      }))
    )
      return;
    const out = await run(() => api.post(`${app.hub}/pipeline/run-checks`), 'The checks were asked for.');
    if (out && itemOf(out)) state.reload(true);
  };
  const row = open && rows.find((r) => r.task_id === open);
  if (row)
    return (
      <Page
        title={row.title}
        hint="One finished change, from its checks to the live site."
        back={{ label: 'All changes', onClick: () => setOpen(null) }}
      >
        <Change row={row} />
      </Page>
    );
  return (
    <Page
      hint="Each finished change, from its checks to the live site."
      actions={
        role !== 'viewer' &&
        rows.length > 0 && (
          <Btn icon="list-checks" busy={busy || rows.some(asked)} onClick={again}>
            Run the checks again
          </Btn>
        )
      }
    >
      {asking}
      {rows.some(asked) && <Note>The checks were asked for and are on their way. The result shows here when they are done.</Note>}
      <Load
        state={state}
        isEmpty={(b) => !listOf(b).length && !offset}
        empty={
          <Empty icon="git-branch" title="No finished change yet">
            When a task is finished it shows here: its checks, its image, the test copy and production.
          </Empty>
        }
      >
        {(body) => (
          <Panel flush label="Changes">
            <Table
              label="Changes"
              rows={rows}
              keyOf={(r) => r.task_id}
              onRow={(r) => setOpen(r.task_id)}
              cols={[
                {
                  key: 'title',
                  label: 'Change',
                  render: (r) => (
                    <span className="ho-cell">
                      <span>{r.title}</span>
                      <span className="muted">
                        Task #{r.task_id}, {fmt.ago(r.merged_at)}
                      </span>
                    </span>
                  ),
                },
                { key: 'checks', label: 'Checks', render: (r) => <Step at={r.checks} /> },
                { key: 'image', label: 'Image', render: (r) => <Step at={r.image} /> },
                { key: 'test', label: 'Test copy', render: (r) => <Step at={r.test_copy} /> },
                { key: 'prod', label: 'Production', render: (r) => <Step at={r.promotion} /> },
              ]}
            />
            <Pager offset={offset} limit={LIMIT} total={totalOf(body)} count={rows.length} onChange={setOffset} />
          </Panel>
        )}
      </Load>
    </Page>
  );
}

export default function PipelineScreen() {
  return <WithApp>{(app) => <Pipeline key={app.id} app={app} />}</WithApp>;
}
