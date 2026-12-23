/**
 * Settings › Setup — a product's setup stage by stage, what waits for the person, and the first steps after it.
 *
 *   GET  /api/customer-apps/:appId/overview           { data: { live_url, provisioning: { customer_app_id }, … } }
 *   GET  /api/apps/provision/status?app_id=            { provisioning_status, progress, steps, setup, eta, runs, first_tasks, app, … }
 *   POST /api/apps/:number/provision/retry            sets it up again from the stage that stopped
 *   POST /api/products/drafts/:number/discard         removes a product whose setup never finished
 *   GET  /api/customer-apps/:appId/launch-checklist    { data: { items: [{ key, label, hint, kind, status, section, task_id }], done, total } }
 *   POST /api/customer-apps/:appId/launch-checklist/task   { key } → a step built as a task
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Icon, Load, Meter, Out, Page, Panel, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines, Note, WithApp, countOf, creditWords, hostOf, useApp } from './_parts.jsx';
import { FIRST_TASK, RUN_WORDS, STAGE_LOOK, lasted, placeOfStep, stagesOf, standing } from './_setup.js';
import { etaSentence, splitFirstTasks } from './r2-acct-setup.js';
import { ChooseNext, PausedNote, useLiveEta } from './r2-acct-setup.jsx';

export default function Setup() {
  const app = useApp();
  return (
    <Page>
      <WithApp app={app} none="This product has no setup record. It was created before automated setup existed or is hosted elsewhere.">
        <Stages key={app.id} app={app} />
        <FirstSteps key={`steps-${app.id}`} base={app.base} />
      </WithApp>
    </Page>
  );
}

/** The setup is known by a number of its own, which the product's overview names. */
function Stages({ app }) {
  const [moving, setMoving] = useState(true);
  const about = useLoad(async () => itemOf(await api.get(`${app.base}/overview`)) || {}, [app.base]);
  const number = about.data?.provisioning?.customer_app_id;
  const read = useLoad(
    async () => {
      const status = itemOf(await api.get('/apps/provision/status', { app_id: number }));
      setMoving(Boolean(standing(status).moving));
      return status;
    },
    [number],
    { every: moving ? 5000 : 30000, skip: !number },
  );
  // the seconds move between reads while the setup runs or waits (r2-acct-setup.jsx)
  const eta = useLiveEta(read.data?.eta, moving);
  return (
    <Load
      state={number ? read : about}
      isEmpty={() => !number}
      empty={
        <Empty icon="server" title="No setup record">
          This product was created before automated setup existed or is hosted elsewhere.
        </Empty>
      }
    >
      {(status) =>
        status.steps && <Standing status={status} eta={eta} number={number} address={about.data.live_url} reload={read.reload} />
      }
    </Load>
  );
}

function Standing({ status, eta, number, address, reload }) {
  const { role, go, reloadProducts } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const live = { ...status, eta }; // the status as it reads now: the time left ticks down between reads
  const now = standing(live);
  const timeLeft = now.moving ? etaSentence(eta, { lasted, time: fmt.time }) : '';
  const canEdit = role === 'owner' || role === 'admin';
  const progress = now.done ? 100 : Number(status.progress) || 0;
  // (the platform repairs a stopped setup by itself first; the person decides only when it cannot)
  const heals = status.self_heal && status.self_heal.state !== 'stopped' ? status.self_heal : null;
  const decide = canEdit && ((now.stopped && !heals) || status.setup?.cancelled);
  const retry = async () => {
    const yes = await confirm({
      title: 'Try the setup again?',
      body: 'Orkosi continues from the stage that stopped. What is already done is kept.',
      yes: 'Try again',
    });
    if (yes && (await run(() => api.post(`/apps/${number}/provision/retry`), 'The setup starts again.'))) reload(true);
  };
  const discard = async () => {
    const yes = await confirm({
      title: 'Discard this product?',
      body: 'The product and everything created for it are removed. This cannot be undone.',
      yes: 'Discard',
      danger: true,
    });
    if (!yes || !(await run(() => api.post(`/products/drafts/${number}/discard`), 'The product is removed.'))) return;
    await reloadProducts();
    go('products');
  };
  const { choice, items: first } = splitFirstTasks(status.first_tasks);
  return (
    <>
      {asking}
      <Panel title="Where it stands" actions={<Badge tone={now.tone}>{now.word}</Badge>}>
        <div className="ac-stack">
          <p>{now.line}</p>
          <div className="ac-progress">
            <Meter value={progress} of={100} tone={now.stopped ? 'bad' : 'ok'} />
            <span className="muted">{progress}%</span>
          </div>
          {now.done && !now.paused && (
            <p className="muted">Next: tasks you create are built, reviewed, merged and deployed to this app automatically.</p>
          )}
          {timeLeft && (
            <p className="muted ra-eta" data-testid="setup-time-left">
              <Icon name="clock" size={13} /> {timeLeft}
            </p>
          )}
          {status.provisioning_status === 'running' && eta?.next && (
            <p className="muted" data-testid="setup-next">
              {eta.next}
            </p>
          )}
        </div>
      </Panel>
      {now.paused && <PausedNote paused={now.paused} />}
      {heals && (
        <Note tone="warn" title={heals.headline || 'Orkosi is repairing the setup'}>
          {heals.message}
        </Note>
      )}
      {decide && (
        <Note
          tone="bad"
          title="Setup needs a decision"
          action={
            <span className="ac-line-actions">
              {!status.setup?.cancelled && (
                <button type="button" className="btn btn-sm btn-primary" onClick={retry} disabled={busy}>
                  Try again
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={discard} disabled={busy}>
                Discard the product
              </button>
            </span>
          }
        >
          {status.setup?.reason || 'The setup stopped and Orkosi could not repair it by itself.'}
        </Note>
      )}
      <Panel title="Stages" flush>
        <Lines
          label="Setup stages"
          items={stagesOf(live).map((s) => {
            const look = STAGE_LOOK[s.status] || STAGE_LOOK.pending;
            return {
              id: s.key,
              lead: (
                <Icon
                  name={look.icon}
                  size={15}
                  className={`${look.tone ? `ac-tone-${look.tone}` : 'ac-tone'} ${s.status === 'running' ? 'spin' : ''}`}
                />
              ),
              title: s.label,
              sub: s.line,
              right: look.word,
            };
          })}
        />
      </Panel>
      {(address || status.app?.github_url) && (
        <Panel title="What was created">
          <Facts
            items={[
              ['Address', address && <Out href={address}>{hostOf(address)}</Out>],
              [
                'Code',
                status.app.github_url && (
                  <button type="button" className="ok-out" onClick={() => go('code')}>
                    Files, branches and commits
                  </button>
                ),
              ],
            ]}
          />
        </Panel>
      )}
      <ChooseNext items={choice} onChanged={() => reload(true)} />
      {first.length > 0 && (
        <Panel title="First tasks" hint="The work Orkosi planned for this product when it was set up." flush>
          <Lines
            label="First tasks"
            items={first.map((t) => {
              const [word, tone] = FIRST_TASK[t.state] || [fmt.words(t.state || t.status), 'muted'];
              return {
                id: t.key,
                title: t.label || t.title,
                sub: t.purpose,
                onOpen: t.task_id ? () => go('tasks', { task: Number(t.task_id) }) : undefined,
                right: <Badge tone={tone}>{word}</Badge>,
              };
            })}
          />
        </Panel>
      )}
      {(status.runs || []).length > 1 && (
        <Panel title="Attempts" hint={`${countOf(status.runs.length, 'attempt')} so far`} flush>
          <Table
            label="Setup attempts"
            rows={status.runs}
            cols={[
              { key: 'attempt', label: 'Attempt', render: (r) => fmt.num(r.attempt) },
              { key: 'started_at', label: 'Started', render: (r) => fmt.time(r.started_at) },
              {
                key: 'took',
                label: 'Took',
                render: (r) => (r.finished_at ? lasted((new Date(r.finished_at) - new Date(r.started_at)) / 1000) : 'Still running'),
              },
              {
                key: 'outcome',
                label: 'Result',
                render: (r) => {
                  const [word, tone] = RUN_WORDS[r.outcome] || [fmt.words(r.outcome) || 'Running', 'muted'];
                  return (
                    <>
                      <Badge tone={tone}>{word}</Badge> {r.error_sentence && <span className="muted">{r.error_sentence}</span>}
                    </>
                  );
                },
              },
            ]}
          />
        </Panel>
      )}
    </>
  );
}

const STEP_WORD = {
  done: ['Done', 'ok'],
  in_progress: ['In progress', 'info'],
  attention: ['Needs you', 'warn'],
  skipped: ['Skipped', 'muted'],
};

/** What is left before the product meets its first visitors; each step leads to the screen that does it. */
function FirstSteps({ base }) {
  const { go, role } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const read = useLoad(() => api.get(`${base}/launch-checklist`), [base]);
  const canEdit = role !== 'viewer';
  const build = async (step) => {
    const price = step.credits > 0 ? ` About ${creditWords(step.credits)}.` : '';
    if (
      !(await confirm({
        title: step.label,
        body: `${step.hint} Orkosi builds it as a task, charged on what it uses.${price}`,
        yes: 'Create the task',
      }))
    )
      return;
    const made = itemOf(await run(() => api.post(`${base}/launch-checklist/task`, { key: step.key }), 'The task is created.'));
    if (made?.task_id) go('tasks', { task: Number(made.task_id) });
    else read.reload(true);
  };
  const list = itemOf(read.data);
  return (
    <Panel title="First steps" hint={list ? `${list.done} of ${list.total} done` : 'What to do before your first visitors'} flush>
      {asking}
      <Load state={read}>
        {() => (
          <Lines
            label="First steps"
            items={(list.items || []).map((step) => {
              const place = placeOfStep(step);
              const [word, tone] = STEP_WORD[step.status] || [];
              return {
                id: step.key,
                icon: step.status === 'done' ? 'circle-check' : 'circle',
                tone: step.status === 'done' ? 'ok' : undefined,
                title: step.label,
                sub: step.status === 'done' ? null : step.hint,
                right: word && step.status !== 'done' && <Badge tone={tone}>{word}</Badge>,
                actions: place ? (
                  <button type="button" className="btn btn-sm" onClick={() => go(...place)}>
                    {step.task_id ? 'See the task' : step.status === 'done' ? 'Open' : step.cta || 'Open'}
                  </button>
                ) : (
                  canEdit &&
                  step.kind === 'task' &&
                  step.status === 'todo' && (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => build(step)}>
                      Build it
                    </button>
                  )
                ),
              };
            })}
          />
        )}
      </Load>
    </Panel>
  );
}
