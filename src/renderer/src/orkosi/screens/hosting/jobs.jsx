/**
 * jobs.jsx — what the product does by itself on a clock, every run of it, and the work waiting in the background.
 *
 *   GET    /api/customer-apps/:appId/hosting/jobs/scheduled?env=
 *   GET    /api/customer-apps/:appId/hosting/jobs/scheduled/:name/runs?env=&limit=&offset=
 *   POST   /api/customer-apps/:appId/hosting/jobs/scheduled/:name/run     { env }
 *   PATCH  /api/customer-apps/:appId/hosting/jobs/scheduled/:name         { env, enabled?, schedule?, timezone? }
 *   DELETE /api/customer-apps/:appId/hosting/jobs/scheduled/:name?env=
 *   GET    /api/customer-apps/:appId/hosting/jobs/background?env=&status=&limit=&offset=
 */
import { useState } from 'react';
import { api, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Load, Modal, Page, Panel, Table, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, EnvTabs, HostingGate, Note, Pager, Pick, WithApp, useAgain, useEnv, useHosting } from './_parts.jsx';
import { envWord, took } from './_words.js';
import {
  NO_RUNS_LABEL,
  backgroundWords,
  jobSentence,
  jobStatus,
  lastRunAt,
  nextRun,
  runLasted,
  runStatus,
  scheduleExpression,
  scheduleWords,
  triggerLabel,
} from './r2-host-jobs.js';

/** A recorded run of a scheduled job, or a piece of background work (`job`), in the website's words. */
const RunBadge = ({ status, job }) => {
  const [word, tone] = (job ? jobStatus : runStatus)(status);
  return (
    <Badge tone={tone} status={status}>
      {word}
    </Badge>
  );
};
/** When a job runs next: a moment as a clock time, else the website's words (Switched off, Paused, Within an hour). */
const NextRun = ({ job, paused }) => {
  const next = nextRun(job, { paused });
  return next.at ? <span>{fmt.time(next.at)}</span> : <span className="muted">{next.text}</span>;
};
const PRESETS = [
  ['rate(5 minutes)', 'Every 5 minutes'],
  ['rate(1 hour)', 'Every hour'],
  ['cron(0 3 * * ? *)', 'Every day at 03:00'],
  ['cron(0 9 ? * MON *)', 'Every Monday at 09:00'],
];

/** `true` after the job was asked to run. */
function useJobActs(app, env, onDone) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const at = (job) => `${app.hub}/hosting/jobs/scheduled/${seg(job.name)}`;
  const where = env === 'prod' ? 'It works on your live site and its data.' : 'It works on the test copy only.';
  const go = async (question, act, said) => {
    if (await confirm(question)) if (await run(act, said)) onDone();
  };
  return {
    busy,
    asking,
    runNow: (job) =>
      go(
        { title: `Run ${job.name} now?`, body: `It runs once, now, besides its schedule. ${where}`, yes: 'Run now' },
        () => api.post(`${at(job)}/run`, { env }),
        'The job is running.',
      ),
    toggle: (job) =>
      go(
        job.enabled
          ? { title: `Pause ${job.name}?`, body: 'It does not run by itself until you turn it on again.', yes: 'Pause' }
          : {
              title: `Turn ${job.name} on?`,
              body: `It runs by itself again: ${job.schedule_text || job.schedule}. ${where}`,
              yes: 'Turn on',
            },
        () => api.patch(at(job), { env, enabled: !job.enabled }),
        job.enabled ? 'The job is paused.' : 'The job is on.',
      ),
    remove: (job) =>
      go(
        {
          title: `Remove ${job.name}?`,
          body: 'Its schedule is removed and it does not run by itself any more. The code of the job stays in your product.',
          yes: 'Remove',
          danger: true,
        },
        () => api.del(at(job), { env }),
        'The job is removed.',
      ),
    edit: async (job, change) => {
      if (!(await run(() => api.patch(at(job), { env, ...change }), 'The schedule is changed.'))) return false;
      onDone();
      return true;
    },
  };
}

function EditSchedule({ job, acts, onClose }) {
  const [schedule, setSchedule] = useState(job.schedule || '');
  const [timezone, setTimezone] = useState(job.timezone || 'UTC');
  const preset = PRESETS.some(([id]) => id === schedule) ? schedule : 'own';
  return (
    <Modal
      title={`When ${job.name} runs`}
      onClose={onClose}
      onSubmit={async () => (await acts.edit(job, { schedule: schedule.trim(), timezone: timezone.trim() })) && onClose()}
      busy={acts.busy}
      disabled={!schedule.trim()}
    >
      <Field label="How often">
        <Pick value={preset} onChange={(v) => v !== 'own' && setSchedule(v)} items={[...PRESETS, ['own', 'My own schedule']]} />
      </Field>
      <Field label="Schedule" hint="rate(5 minutes), or cron(minute hour day month weekday year)">
        <input className="input mono" value={schedule} onChange={(e) => setSchedule(e.target.value)} />
      </Field>
      <Field label="Time zone">
        <input className="input" value={timezone} placeholder="Europe/Lisbon" onChange={(e) => setTimezone(e.target.value)} />
      </Field>
    </Modal>
  );
}

const minute = (value, by) => new Date(new Date(value).getTime() + by * 60_000).toISOString();

function Runs({ app, env, job }) {
  const { go } = useOrkosi();
  const [offset, setOffset] = useState(0);
  const state = useLoad(
    () => api.get(`${app.hub}/hosting/jobs/scheduled/${seg(job.name)}/runs`, { env, limit: 25, offset }),
    [app.id, env, job.name, offset, job.last_run?.id],
  );
  useAgain(
    state.reload,
    5000,
    listOf(state.data).some((r) => r.status === 'running'),
  );
  return (
    <Panel title="Runs" flush>
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="Runs"
              rows={listOf(body)}
              empty={`${NO_RUNS_LABEL}. Nothing has been recorded for this job here. Press Run now to run it once and see the result.`}
              cols={[
                { key: 'started', label: 'Started', render: (r) => (r.started_at ? fmt.time(r.started_at) : 'Not started') },
                {
                  key: 'trigger',
                  label: 'By',
                  render: (r) => (
                    <span className="ho-cell">
                      <span>{triggerLabel(r.trigger)}</span>
                      {r.trigger === 'schedule' && r.due_at && <span className="muted">Due {fmt.time(r.due_at)}</span>}
                      {r.attempt > 1 && <span className="muted">Attempt {fmt.num(r.attempt)}</span>}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  label: 'Result',
                  render: (r) => (
                    <span className="ho-cell">
                      <span>
                        <RunBadge status={r.status} />
                      </span>
                      {r.error && <span className="muted">{r.error}</span>}
                    </span>
                  ),
                },
                { key: 'finished', label: 'Finished', render: (r) => (r.finished_at ? fmt.time(r.finished_at) : '') },
                { key: 'took', label: 'Took', align: 'right', render: (r) => runLasted(r, took) },
                {
                  key: 'logs',
                  label: '',
                  align: 'right',
                  render: (r) =>
                    r.started_at && (
                      <Btn
                        icon="file-text"
                        onClick={() => go('logs', { env, from: minute(r.started_at, -1), to: minute(r.finished_at || Date.now(), 2) })}
                      >
                        Logs
                      </Btn>
                    ),
                },
              ]}
            />
            <Pager offset={offset} limit={25} total={totalOf(body)} count={listOf(body).length} onChange={setOffset} />
          </>
        )}
      </Load>
    </Panel>
  );
}

const WAITS = [
  { id: 'all', label: 'All' },
  { id: 'queued', label: 'Queued' },
  { id: 'running', label: 'Running' },
  { id: 'done', label: 'Done' },
  { id: 'failed', label: 'Failed' },
];
function Background({ app, env }) {
  const [status, setStatus] = useState('all');
  const [offset, setOffset] = useState(0);
  const state = useLoad(
    () => api.get(`${app.hub}/hosting/jobs/background`, { env, limit: 50, offset, ...(status === 'all' ? {} : { status }) }),
    [app.id, env, status, offset],
  );
  return (
    <Panel
      title="Background work"
      hint="Single pieces of work your product put aside to do later, like an e-mail to send."
      flush
      actions={
        <Tabs
          label="Background work status"
          items={WAITS}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setOffset(0);
          }}
        />
      }
    >
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="Background work"
              rows={listOf(body)}
              empty="No background work here."
              cols={[
                {
                  key: 'name',
                  label: 'Work',
                  render: (r) => (
                    <span className="ho-cell">
                      <span>{r.name}</span>
                      {r.error && <span className="muted">{r.error}</span>}
                    </span>
                  ),
                },
                { key: 'status', label: 'State', render: (r) => <RunBadge status={r.status} job /> },
                {
                  key: 'attempts',
                  label: 'Tries',
                  align: 'right',
                  render: (r) => (r.attempts === null || r.attempts === undefined ? '' : fmt.num(r.attempts)),
                },
                { key: 'queued', label: 'Put aside', render: (r) => fmt.ago(backgroundWords(r, took).queued) },
                { key: 'started', label: 'Started', render: (r) => (r.started_at ? fmt.time(r.started_at) : 'Not started') },
                { key: 'took', label: 'Took', align: 'right', render: (r) => backgroundWords(r, took).lasted },
              ]}
            />
            <Pager offset={offset} limit={50} total={totalOf(body)} count={listOf(body).length} onChange={setOffset} />
          </>
        )}
      </Load>
    </Panel>
  );
}

function Scheduled({ app, env, open, setOpen }) {
  const { go } = useOrkosi();
  const [editing, setEditing] = useState(null);
  const state = useLoad(() => api.get(`${app.hub}/hosting/jobs/scheduled`, { env, limit: 100 }), [app.id, env]);
  const rows = listOf(state.data);
  useAgain(
    state.reload,
    5000,
    rows.some((j) => j.last_run?.status === 'running'),
  );
  const acts = useJobActs(app, env, () => state.reload(true));
  const job = open && rows.find((j) => j.name === open);
  const can = state.data?.meta?.can_manage;
  // (every action has its place in every row, kept empty when the row does not have it, so they line up)
  const slot = <span className="ok-slot" aria-hidden="true" />;
  const buttons = (j) => (
    <span className="ho-acts">
      {j.actions?.run ? (
        <Btn icon="play" busy={acts.busy} onClick={() => acts.runNow(j)}>
          Run now
        </Btn>
      ) : (
        <span className="ok-slot is-words" aria-hidden="true" />
      )}
      {j.actions?.toggle ? (
        <Btn busy={acts.busy} onClick={() => acts.toggle(j)}>
          {j.enabled ? 'Pause' : 'Turn on'}
        </Btn>
      ) : (
        <span className="ok-slot is-words" aria-hidden="true" />
      )}
      {j.actions?.edit ? (
        <Btn icon="pencil" kind="btn-ghost" aria-label={`Change when ${j.name} runs`} onClick={() => setEditing(j)} />
      ) : (
        slot
      )}
      {j.actions?.remove ? (
        <Btn icon="trash-2" kind="btn-ghost" busy={acts.busy} aria-label={`Remove ${j.name}`} onClick={() => acts.remove(j)} />
      ) : (
        slot
      )}
    </span>
  );
  return (
    <>
      {acts.asking}
      {editing && <EditSchedule job={editing} acts={acts} onClose={() => setEditing(null)} />}
      <Load state={state}>
        {({ meta }) => (
          <>
            {meta?.paused && (
              <Note tone="warn">This environment is paused, so scheduled jobs are not running. They start again when it is resumed.</Note>
            )}
            {job ? (
              <>
                <Panel
                  title={scheduleWords(job)}
                  hint={
                    <>
                      Next run: <NextRun job={job} paused={Boolean(meta?.paused)} />
                    </>
                  }
                  actions={buttons(job)}
                >
                  {job.target?.value && <p className="ho-sentence mono muted">{job.target.value}</p>}
                  <p className="ho-sentence muted">{jobSentence(job, meta?.retention_days)}</p>
                </Panel>
                <Runs app={app} env={env} job={job} />
              </>
            ) : (
              <Panel
                title="Scheduled jobs"
                hint="Work your product does by itself on a clock."
                flush
                actions={
                  can && (
                    <Btn icon="plus" onClick={() => go('tasks', { new: true, title: 'Add a scheduled job: ' })}>
                      Ask for a new job
                    </Btn>
                  )
                }
              >
                {rows.length ? (
                  <Table
                    label="Scheduled jobs"
                    rows={rows}
                    keyOf={(j) => j.name}
                    cols={[
                      {
                        key: 'name',
                        label: 'Job',
                        render: (j) => (
                          <span className="ho-cell">
                            <button type="button" className="ok-out" onClick={() => setOpen(j.name)}>
                              {j.name}
                            </button>
                            {j.target?.value && <span className="muted mono">{j.target.value}</span>}
                          </span>
                        ),
                      },
                      {
                        key: 'schedule',
                        label: 'Schedule',
                        render: (j) => (
                          <span className="ho-cell">
                            <span>
                              {scheduleWords(j)}{' '}
                              {j.scheduled && !j.enabled && (
                                <Badge tone="muted" status="off">
                                  Off
                                </Badge>
                              )}
                            </span>
                            {scheduleExpression(j) && <span className="muted mono">{scheduleExpression(j)}</span>}
                          </span>
                        ),
                      },
                      {
                        key: 'last',
                        label: 'Last run',
                        render: (j) =>
                          j.last_run ? (
                            <span className="ho-cell">
                              <span>
                                <RunBadge status={j.last_run.status} />
                              </span>
                              <span className="muted" title={fmt.time(lastRunAt(j.last_run))}>
                                {fmt.ago(lastRunAt(j.last_run))}
                              </span>
                            </span>
                          ) : (
                            <span className="muted">{NO_RUNS_LABEL}</span>
                          ),
                      },
                      { key: 'next', label: 'Next run', render: (j) => <NextRun job={j} paused={Boolean(meta?.paused)} /> },
                      { key: 'acts', label: '', align: 'right', render: buttons },
                    ]}
                  />
                ) : (
                  <Empty icon="calendar-clock" title="No scheduled job">
                    {envWord(env)} does nothing by itself on a clock. Ask for a job as a task: say what it does and how often.
                  </Empty>
                )}
              </Panel>
            )}
          </>
        )}
      </Load>
    </>
  );
}

function Jobs({ app }) {
  const state = useHosting(app);
  const [env, setEnv] = useEnv();
  const [open, setOpen] = useState(null);
  return (
    <Page
      title={open || undefined}
      hint={open ? `A scheduled job of ${envWord(env)}` : 'What your product does by itself, and every run of it.'}
      back={open ? { label: 'All jobs', onClick: () => setOpen(null) } : undefined}
    >
      <HostingGate app={app} state={state}>
        {() => (
          <>
            {!open && <EnvTabs value={env} onChange={setEnv} />}
            <Scheduled key={`s-${env}`} app={app} env={env} open={open} setOpen={setOpen} />
            {!open && <Background key={`b-${env}`} app={app} env={env} />}
          </>
        )}
      </HostingGate>
    </Page>
  );
}

export default function JobsScreen() {
  return <WithApp>{(app) => <Jobs key={app.id} app={app} />}</WithApp>;
}
