/**
 * _task-detail.jsx — one task: what was asked, where it stands, what it waits for, what the AI is doing, its result,
 * what it costs, what is said on it, and everything the person may do with it from its state.
 *
 *   GET  /api/tasks/:id                          { task }
 *   GET  /api/customer/tasks/:id/status          its stages, how far it is, what it changed (not in an envelope)
 *   GET  /api/customer/tasks/:id/brief           { data: { request, delivers, plan, acceptance } }
 *   GET  /api/customer/tasks/:id/need | /approvals | /control
 *   GET  /api/tasks/:id/credits | /outputs | /followups | /dependencies
 *   (what it waits for: _task-answer.jsx; its cost: _task-money.jsx; its log and comments: _task-talk.jsx; what can
 *   be done with it: _task-actions.jsx; its result and what comes next: _task-result.jsx)
 */
import { useState } from 'react';
import { providerReceipt } from '../../../usage-evidence.mjs';
import { TaskMark, taskRun } from '../../../TaskExecution.jsx';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Columns, Facts, Icon, Load, Meter, Page, Panel, Prose, fmt, useLoad } from '../../kit.jsx';
import { useOrkosi } from '../../context.js';
import { CopyLink } from '../../CopyLink.jsx';
import { TaskActions } from './_task-actions.jsx';
import { progressText } from './_task-progress.mjs';
import { Answer, Approve } from './_task-answer.jsx';
import { Files } from './_task-files.jsx';
import { TaskMoney } from './_task-money.jsx';
import { Next, Result } from './_task-result.jsx';
import { Comments, Doing } from './_task-talk.jsx';
import { PRIORITIES, isEnded, mayDo, stateOf, typeWord } from './_words.js';

export default function TaskDetail({ id, onBack, onOpen }) {
  const { role, products } = useOrkosi();
  const task = useLoad(() => api.get(`/tasks/${id}`), [id], { every: 15000 });
  const t = task.data?.task || itemOf(task.data);
  const status = useLoad(() => api.get(`/customer/tasks/${id}/status`), [id, t?.status], { every: 15000 });
  const brief = useLoad(() => api.get(`/customer/tasks/${id}/brief`), [id]);
  const control = useLoad(() => api.get(`/customer/tasks/${id}/control`), [id, t?.status], { every: 15000 });
  const credits = useLoad(() => api.get(`/tasks/${id}/credits`), [id, t?.status], { every: 30000 });
  const waits = t?.status === 'waiting_for_user';
  const approves = t?.status === 'pending_approval';
  const need = useLoad(() => api.get(`/customer/tasks/${id}/need`), [id, t?.status], { skip: !waits });
  const approvals = useLoad(() => api.get(`/customer/tasks/${id}/approvals`), [id, t?.status], { skip: !waits && !approves });
  const others = useLoad(() => api.get(`/tasks/${id}/dependencies`), [id]);

  const again = () => Promise.all([task, status, control, credits].map((s) => s.reload(true)));
  const back = { label: 'All tasks', onClick: onBack };
  if (!t) {
    return (
      <Page title={`Task #${id}`} hint="" back={back}>
        <Load state={task}>{() => null}</Load>
      </Page>
    );
  }

  const works = role !== 'viewer';
  const held = itemOf(control.data) || {};
  const may = mayDo(t, held);
  const now = stateOf(t);
  const pending = listOf(approvals.data).filter((a) => !a.status || a.status === 'pending');
  const typed = itemOf(need.data)?.need;
  // the words of the question are on the task itself; the typed need, when there is one, says them better
  const asks = waits && !pending.length && need.data !== undefined;
  const words = itemOf(brief.data) || {};
  return (
    <Page
      title={t.title}
      hint={`#${t.id} · ${typeWord(t.output_type || t.type)} · asked ${fmt.ago(t.created_at)}`}
      back={back}
      actions={
        <>
          <CopyLink target={{ kind: 'task', id: t.id }} words />
          {works && <TaskActions task={t} may={may} credits={credits} onChanged={again} onOpen={onOpen} onBack={onBack} />}
        </>
      }
    >
      <Columns wide>
        <div className="ok-stack">
          {works && asks && (
            <Answer id={t.id} question={t.waiting_for_user_question} options={t.waiting_for_user_options} need={typed} onDone={again} />
          )}
          {works && (approves || pending.length > 0) && (
            <Approve id={t.id} approvals={pending} reason={t.waiting_for_user_question} onDone={again} />
          )}
          <div className="row muted">
            <TaskMark task={t} />
            {taskRun(t, itemOf(credits.data))}
          </div>
          <ModelCalls key={id} id={id} />
          <Where task={t} state={now} status={status.data} control={held} />
          <Panel title="What was asked">
            <Prose text={t.description || words.request || 'Only the title was written.'} />
            {words.plan?.length > 0 && <Points title="The plan" items={words.plan} />}
            {words.acceptance?.length > 0 && <Points title="Done when" items={words.acceptance} check />}
          </Panel>
          {t.owner_note && (
            <Panel title="Note for the builder">
              <Prose text={t.owner_note} />
            </Panel>
          )}
          <Result task={t} status={status.data} />
          <Doing id={t.id} active={!isEnded(t)} />
          <Comments id={t.id} />
        </div>
        <div className="ok-stack">
          {isEnded(t) && works && <Next id={t.id} onOpen={onOpen} />}
          <TaskMoney task={t} credits={credits} canEdit={works && !isEnded(t)} onChanged={again} />
          <Files id={t.id} canEdit={works} />
          <Panel title="Details">
            <Facts
              items={[
                ['Priority', PRIORITIES.find(([key]) => key === t.priority)?.[1] || fmt.words(t.priority)],
                ['Type', typeWord(t.output_type || t.type)],
                ['Product', products.find((p) => p.slug === t.product_slug)?.name || t.product_slug],
                ['Due', fmt.date(t.due_at)],
                ['Started', fmt.time(t.started_at)],
                ['Finished', fmt.time(t.completed_at)],
                ['Labels', String(t.labels || '').replace(/,\s*/g, ', ')],
              ]}
            />
          </Panel>
          <Load state={others}>{(body) => <Depends body={body} onOpen={onOpen} />}</Load>
        </div>
      </Columns>
    </Page>
  );
}

const Points = ({ title, items, check = false }) => (
  <div>
    <h3 className="hm-sub">{title}</h3>
    <ul className="hm-points">
      {items.map((p, n) => (
        <li key={n}>
          <Icon name={check ? 'check' : 'circle-dot'} size={12} /> <span>{typeof p === 'string' ? p : p.text || p.title || p.label}</span>
        </li>
      ))}
    </ul>
  </div>
);

/** Where the task stands: its state, how far it is, what is being done, and why when it stands still. */
function Where({ task, state, status, control }) {
  const s = status || {};
  const why = task.stop_reason?.text || (isEnded(task) && task.status !== 'done' ? task.failed_reason || task.error_message : '');
  const running = !isEnded(task) && s.progress_percentage > 0;
  const activity = !isEnded(task) && progressText(s);
  const stages = (Array.isArray(s.timeline) ? s.timeline : []).filter((x) => typeof x?.label === 'string' && x.label.trim());
  return (
    <Panel
      title="Where it stands"
      actions={<Badge tone={control.paused ? 'warn' : state.tone}>{control.paused ? 'Paused' : state.label}</Badge>}
    >
      {running && <Meter value={s.progress_percentage} of={100} tone="ok" />}
      {activity && <p>{activity}</p>}
      {control.holding && !control.paused && (
        <p className="muted">Pausing: the agent stops within about a minute and saves the work so far.</p>
      )}
      {why && task.status !== 'waiting_for_user' && <Prose text={why} />}
      {control.checkpoint_summary && <Prose text={control.checkpoint_summary} />}
      {stages.length > 0 && (
        <ol className="hm-stages">
          {stages.map((x, n) => (
            <li key={x.stage || n} className={`is-${x.state || 'todo'}`}>
              <Icon
                name={x.state === 'done' ? 'circle-check' : x.state === 'current' || x.state === 'active' ? 'circle-dot' : 'circle'}
                size={13}
              />
              <span>{x.label}</span>
              <time className="muted">{fmt.time(x.at)}</time>
            </li>
          ))}
        </ol>
      )}
      <Facts
        items={[
          ['Attempt', s.attempt?.n && (s.attempt.max ? `${s.attempt.n} of ${s.attempt.max}` : s.attempt.n)],
          ['Ready around', !isEnded(task) && s.estimated_completion ? fmt.time(s.estimated_completion) : null],
        ]}
      />
    </Panel>
  );
}

/** The tasks this one waits for, and the ones that wait for it. */
function Depends({ body, onOpen }) {
  const groups = [
    ['Waits for', [...listOf(body.depends_on), ...listOf(body.blocked_by)]],
    ['These wait for it', [...listOf(body.dependents), ...listOf(body.blocks)]],
  ].filter(([, list]) => list.length);
  if (!groups.length) return null;
  return (
    <Panel title="Other tasks">
      {groups.map(([title, list]) => (
        <div key={title}>
          <h3 className="hm-sub">{title}</h3>
          <ul className="hm-points">
            {list.map((o) => (
              <li key={o.id}>
                <button type="button" className="hm-link" onClick={() => onOpen(Number(o.id))}>
                  {o.title}
                </button>
                <Badge tone={stateOf(o).tone}>{stateOf(o).label}</Badge>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Panel>
  );
}

function ModelCalls({ id }) {
  const [expanded, setExpanded] = useState(false);
  const state = useLoad(() => api.get('/tasks/' + Number(id) + '/everything'), [id], { skip: !expanded });
  const calls = Array.isArray(state.data?.calls) ? state.data.calls : [];
  const coverage = state.data?.totals?.attribution?.coverage;
  const unread = state.error || state.data?.unread?.includes('calls') || coverage === 'unread';
  const pairs = new Map();
  let reported = 0;
  for (const row of calls) {
    const actual = row.execution?.actual;
    const requested = row.execution?.requested;
    const receipt = providerReceipt(row.receipt);
    if (receipt) reported++;
    if (!actual && !requested && !receipt) continue;
    const words = [
      row.execution?.fallback ? 'Fallback' : null,
      actual ? 'Served · ' + actual : 'Served model unavailable',
      requested ? 'Requested · ' + requested : null,
      receipt,
    ]
      .filter(Boolean)
      .join(' · ');
    pairs.set(words, (pairs.get(words) || 0) + 1);
  }
  return (
    <div>
      <button type="button" className="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        Models used by Orkosi
      </button>
      {expanded && (
        <div role="status">
          {state.loading ? (
            'Loading…'
          ) : unread ? (
            <>
              <p>Model reports unavailable. Try again.</p>
              <button type="button" className="link" onClick={() => state.reload()}>
                Retry model reports
              </button>
            </>
          ) : (
            <>
              {coverage === 'truncated' && <p>Showing only the first {calls.length} calls.</p>}
              {coverage === 'partial' && (
                <p>
                  Partial provider costs · {reported} of {calls.length} calls reported
                </p>
              )}
              {pairs.size
                ? [...pairs].map(([words, n]) => (
                    <p key={words}>
                      {words} · {n} {n === 1 ? 'call' : 'calls'}
                    </p>
                  ))
                : 'No model reports available.'}
            </>
          )}
        </div>
      )}
    </div>
  );
}
