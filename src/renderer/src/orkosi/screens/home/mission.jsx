/**
 * Home › Mission — an aim the product works towards on its own within an allowance: where it stands, what it used,
 * what waits for the owner, what it builds, plans and has done, why it decided so, and every control of it.
 *
 *   GET  /api/customer-apps/:appId/mission     { data: { has_mission, platform_enabled, mission, limits, running, planned,
 *                                              waiting_for_you, done, standing, log, paused_at_stop, earlier } }
 *   POST …/mission/pause | /resume             POST …/mission/pieces/:taskId/continue | /discard
 *   (starting one: _mission-start.jsx; the windows that change it: _mission-dialogs.jsx; its rules: _mission.js)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Facts, Load, Meter, Out, Page, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { WithApp, useApp } from './_app.jsx';
import { AddAllowance, CarryOn, ChangeAim, DayLimit, StopMission } from './_mission-dialogs.jsx';
import { StartMission } from './_mission-start.jsx';
import { MISSION_WORDS, NO_HOSTING, doneWord, publishingWords, statusOf } from './_mission.js';
import { Lines } from './_parts.jsx';
import { creditsFigure, creditsWords, dayWords, money, stateOf, whenWords } from './_words.js';
import { allowanceOf, atWork, paceOf, spendingRows } from './r2-home-mission.js';

export default function MissionPage() {
  const app = useApp();
  return (
    <Page>
      <WithApp app={app} none={NO_HOSTING}>
        <Mission key={app.base} base={app.base} />
      </WithApp>
    </Page>
  );
}

function Mission({ base }) {
  const { role } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/mission`), [base], { every: 20000 });
  const canEdit = role !== 'viewer';
  return (
    <Load state={read}>
      {(body) => {
        const view = itemOf(body) || {};
        const m = view.has_mission ? view.mission : null;
        return (
          <>
            {!m && (
              <p className="hm-lead">
                Say what this product should achieve and how much it may spend. Orkosi then plans the work, builds it and checks it on its
                own, and asks you only when a person is needed.
              </p>
            )}
            {view.platform_enabled === false && (
              <p className="is-warn">Missions are switched off for the whole platform right now. Nothing can be started.</p>
            )}
            {m && <Standing base={base} view={view} canEdit={canEdit} onSaved={read.setData} />}
            {canEdit && !m?.active && view.platform_enabled !== false && <StartMission base={base} view={view} onStarted={read.setData} />}
            {view.earlier?.length > 0 && <Earlier missions={view.earlier} />}
          </>
        );
      }}
    </Load>
  );
}

/** A mission that exists: its aim, its state, its money, and its work. */
function Standing({ base, view, canEdit, onSaved }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(null); // the window in front: add, aim, day, stop, carry
  const m = view.mission;
  const s = statusOf(m);
  const can = m.can || {};
  const say = async (path, words) => {
    const out = await run(() => api.post(`${base}/mission${path}`), words);
    if (out) onSaved(out);
  };
  const discard = async (piece) => {
    const yes = await confirm({
      title: 'Discard this work?',
      body: `"${piece.title}" is cancelled and its work so far is not used.`,
      yes: 'Discard',
      danger: true,
    });
    if (yes) say(`/pieces/${piece.task_id}/discard`, 'Discarded.');
  };
  const resume = async () => {
    const body = `It goes on working and may spend the ${creditsWords(m.left_credits)} that are left of its allowance.`;
    if (await confirm({ title: 'Resume the mission?', body, yes: 'Resume' })) say('/resume', 'The mission is back at work.');
  };
  const task = (id) => (id ? () => go('tasks', { task: Number(id) }) : undefined);
  const windows = { add: AddAllowance, aim: ChangeAim, day: DayLimit, stop: StopMission, carry: CarryOn };
  const Window = windows[open];
  const button = (label, does, look = '') => (
    <button type="button" className={`btn btn-sm ${look}`} disabled={busy} onClick={does}>
      {label}
    </button>
  );
  return (
    <>
      {asking}
      {Window && (
        <Window
          base={base}
          view={view}
          mission={m}
          day={m.day_limit}
          onClose={() => setOpen(null)}
          onSaved={(next) => {
            setOpen(null);
            onSaved(next);
          }}
        />
      )}
      <Panel
        title="The aim"
        actions={
          canEdit && (
            <>
              {can.pause && button('Pause', () => say('/pause', 'The mission is paused.'))}
              {can.resume && button('Resume', resume, 'btn-primary')}
              {can.change_aim && button('Change the aim', () => setOpen('aim'))}
              {can.carry_on && button('Not reached yet, carry on', () => setOpen('carry'))}
              {can.stop && button('Stop the mission', () => setOpen('stop'))}
            </>
          )
        }
      >
        <p className="hm-aim">{m.aim}</p>
        <div className="row">
          <Badge tone={s.tone}>{s.label}</Badge>
          <span>{s.headline}</span>
        </div>
        {s.why && <p className="muted">{s.why}</p>}
        <AtWork view={view} />
        {publishingWords(m) && <p className="muted">{publishingWords(m)}</p>}
      </Panel>
      <Columns wide>
        <div className="ok-stack">
          {view.waiting_for_you?.length > 0 && (
            <Panel title="Waiting for you" flush>
              <Lines
                items={view.waiting_for_you.map((n) => ({
                  id: n.task_id,
                  icon: 'message-circle-question-mark',
                  title: n.title,
                  onOpen: task(n.task_id),
                  sub: n.instructions,
                  right: (
                    <>
                      {/^https?:/.test(n.link || '') && <Out href={n.link}>Open the page it names</Out>}
                      <button type="button" className="btn btn-sm btn-primary" onClick={task(n.task_id)}>
                        {n.on_task_page ? 'Open the task' : 'Answer'}
                      </button>
                    </>
                  ),
                }))}
              />
            </Panel>
          )}
          {view.paused_at_stop?.length > 0 && (
            <Panel title="What the stop paused" hint="Continue it as an ordinary task of the product, or discard it." flush>
              <Lines
                items={view.paused_at_stop.map((p) => ({
                  id: p.key || p.task_id,
                  title: p.title,
                  onOpen: task(p.task_id),
                  sub: p.counting ? 'What it cost is still being counted.' : `Charged ${creditsWords(p.charged_credits)}.`,
                  right: canEdit && (
                    <>
                      {button('Continue as a task', () => say(`/pieces/${p.task_id}/continue`, 'It goes on as a task of the product.'))}
                      {button('Discard', () => discard(p))}
                    </>
                  ),
                }))}
              />
            </Panel>
          )}
          {view.running?.length > 0 && (
            <Panel title="In progress" flush>
              <Lines
                items={view.running.map((r) => ({
                  id: r.key,
                  title: r.title,
                  onOpen: task(r.task_id),
                  sub: [r.why, r.max_credits > 0 && `May cost up to ${creditsFigure(r.max_credits)}.`].filter(Boolean).join(' '),
                  right: <Badge tone={stateOf(r).tone}>{stateOf(r).label}</Badge>,
                }))}
              />
            </Panel>
          )}
          {view.planned?.length > 0 && (
            <Panel title="Next" flush>
              <Lines items={view.planned.map((p) => ({ id: p.key, title: p.title, sub: p.waits_for || p.why }))} />
            </Panel>
          )}
          {view.standing?.length > 0 && <Alongside lines={view.standing} />}
          {view.done?.length > 0 && (
            <Panel title={view.done.every((d) => d.state === 'done') ? 'Done so far' : 'What it worked on'} flush>
              <Lines
                items={view.done.map((d) => {
                  const [word, tone] = doneWord(d);
                  const said = d.state === 'done' ? d.result : d.reason || d.result;
                  const foot = [
                    d.times > 1 && `${d.times} times in a row`,
                    whenWords(d.ended_at),
                    d.cost_credits > 0 && `Cost ${money(d.cost_credits)}`,
                  ];
                  return {
                    id: d.key,
                    title: d.title,
                    onOpen: task(d.task_id),
                    sub: [/\s/.test(said || '') && said, foot.filter(Boolean).join(' · ')].filter(Boolean).join(' '),
                    right: word && <Badge tone={tone}>{word}</Badge>,
                  };
                })}
              />
            </Panel>
          )}
          {view.log?.length > 0 && (
            <Panel>
              <details className="hm-more">
                <summary>What it decided and why ({view.log.length})</summary>
                <ol className="hm-log">
                  {view.log.map((e) => (
                    <li key={e.id}>
                      <span>
                        {e.summary}
                        {e.cost_credits > 0 && <span className="muted"> {creditsFigure(e.cost_credits)}</span>}
                      </span>
                      <time className="muted">{fmt.ago(e.at)}</time>
                    </li>
                  ))}
                </ol>
              </details>
            </Panel>
          )}
        </div>
        <Budget mission={m} canEdit={canEdit} onAdd={() => setOpen('add')} onDay={() => setOpen('day')} />
      </Columns>
    </>
  );
}

/** The two lines that name what a working mission is at: the question it asks, the task it builds right now. */
function AtWork({ view }) {
  const { go } = useOrkosi();
  const at = atWork(view);
  const line = (testId, lead, row) =>
    row && (
      <p className="r2-small" data-testid={testId}>
        <span className="muted">{lead}</span>{' '}
        <button type="button" className="hm-link" onClick={() => go('tasks', { task: Number(row.task_id) })}>
          {row.title}
        </button>
        {row.more > 0 && <span className="muted">, and {fmt.num(row.more)} more</span>}
      </p>
    );
  return (
    <>
      {line('r2-mission-asks', 'It asks you:', at.asks)}
      {line('r2-mission-now', 'Right now:', at.now)}
    </>
  );
}

/** The pace of the spend in words: "About $12.00 an hour over 3 h" · "About $40.00 a day over 5 days". */
const paceWords = (pace) => (pace ? `About ${money(pace.cents)} ${pace.per === 'hour' ? 'an hour' : 'a day'} over ${pace.over}` : '');

function Budget({ mission: m, canEdit, onAdd, onDay }) {
  const spend = allowanceOf(m);
  const pace = paceOf(m);
  const periods = spendingRows(m);
  return (
    <Panel
      title="The allowance"
      actions={
        canEdit &&
        m.can?.add_allowance && (
          <button type="button" className="btn btn-sm" onClick={onAdd}>
            Add allowance
          </button>
        )
      }
    >
      <p data-testid="r2-mission-spend">
        <span className="hm-big">{money(spend.spent)}</span> <span className="muted">used of {money(spend.allowance)}</span>
      </p>
      <Meter value={spend.spent} of={spend.allowance} />
      <div className="row between r2-small">
        <span className="muted" data-testid="r2-mission-percent">
          {spend.percent}% of the allowance used
        </span>
        <span className="muted">
          {fmt.num(spend.spent)} of {creditsFigure(spend.allowance)}
        </span>
      </div>
      {pace && (
        <p className="muted r2-small" data-testid="r2-mission-pace">
          {paceWords(pace)}
        </p>
      )}
      <Facts
        items={[
          [m.active ? 'Left' : 'Not spent', money(spend.left)],
          ['Building and running', spend.work > 0 ? money(spend.work) : null],
          ['Planning the work', spend.planning > 0 ? money(spend.planning) : null],
          ['Held for tasks in progress', spend.held > 0 ? money(spend.held) : null],
        ]}
      />
      {periods.map((p) => (
        <div key={p.key} className="hm-period" data-testid={`r2-mission-limit-${p.key}`} data-holds={p.holds || undefined}>
          <div className="row between">
            <span>
              {p.label}
              {p.holds ? (
                <>
                  {' '}
                  <Badge tone="warn">Holds the mission now</Badge>
                </>
              ) : p.full ? (
                <>
                  {' '}
                  <Badge tone="warn">Used up</Badge>
                </>
              ) : null}
            </span>
            <span className="muted hm-small">
              {money(p.used)} of {money(p.limit)} used {p.key === 'day' ? 'today' : 'this month'}
            </span>
          </div>
          <Meter value={p.used} of={p.limit} />
          {p.resets_at && <span className="muted hm-small">Starts again on {whenWords(p.resets_at)}</span>}
        </div>
      ))}
      {canEdit && m.active && m.day_limit?.most_credits > 0 && (
        <button type="button" className="hm-link" onClick={onDay}>
          Change the limit for one day
        </button>
      )}
    </Panel>
  );
}

const DUTY = {
  answered: ['Customers answered', 'ok'],
  quiet: ['Nothing to answer', 'muted'],
  held: ['Held by a limit', 'warn'],
};
/** What it does on every run beside its plan: today, answering the customers who write. */
const Alongside = ({ lines }) => (
  <Panel title="Alongside the goal" flush>
    <Lines
      items={lines
        .filter((l) => l.kind === 'answer_clients')
        .map((l) => {
          const [word, tone] = DUTY[l.state] || ['Not answered', 'warn'];
          return {
            id: l.kind,
            title: 'Answering the customers who write',
            sub: [l.words, l.state === 'held' && 'It answers again by itself once the limit has room.', whenWords(l.at)]
              .filter(Boolean)
              .join(' '),
            right: <Badge tone={tone}>{word}</Badge>,
          };
        })}
    />
  </Panel>
);

const Earlier = ({ missions }) => (
  <Panel title="Earlier missions" flush>
    <Lines
      items={missions.map((e) => {
        const [word, tone] = MISSION_WORDS[e.state] || [];
        const dates = [dayWords(e.started_at), dayWords(e.ended_at)].filter(Boolean).join(' to ');
        return {
          id: e.id,
          title: e.aim,
          sub: `${dates} · ${money(e.spent_credits)} of ${money(e.allowance_credits)}`,
          right: word && <Badge tone={tone}>{word}</Badge>,
        };
      })}
    />
  </Panel>
);
