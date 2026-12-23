/**
 * _agent-routines.jsx — work the agents do on a schedule: the list, switching one on or off, running it now, and
 * its history.
 *
 *   GET    /api/persona-agents/routines, /routines/options, /routines/:id/history?limit&offset
 *   POST   /api/persona-agents/routines/:id/run | /pause | /resume
 *   DELETE /api/persona-agents/routines/:id
 *   (the form: _routine-form.jsx)
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Icon, Load, Modal, Panel, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { STARTED, routineState, runState, runTime } from './_agents.js';
import { Lines, More, countOf, useCredits, useParts } from './_parts.jsx';
import { RoutineForm } from './_routine-form.jsx';

const BASE = '/persona-agents/routines';

function aboutOf(r) {
  if (r.kind === 'web_watch') return `${r.watch_url || 'A page'}: ${r.prompt || ''}`;
  if (r.kind === 'support_review')
    return `Customer conversations of ${r.product_slug || 'a product'}, ${r.send_when_allowed ? 'sends when autonomous mode allows it' : 'drafts only'}.`;
  return r.prompt;
}

export function Routines({ agents }) {
  const credits = useCredits();
  const list = useLoad(() => api.get(BASE), [], { every: 30000 });
  const options = useLoad(() => api.get(`${BASE}/options`), []);
  const [form, setForm] = useState(null);
  const [history, setHistory] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (what, done) => (await run(what, done)) && list.reload(true);
  const remove = async (r) => {
    const yes = await confirm({
      title: `Delete ${r.name}?`,
      body: 'It stops running and its history goes with it.',
      yes: 'Delete',
      danger: true,
    });
    if (yes) act(() => api.del(`${BASE}/${r.id}`), 'Deleted.');
  };
  const runNow = async (r) => {
    const yes = await confirm({
      title: `Run ${r.name} now?`,
      body: 'The agents start at once. What they write uses credits, up to the limit of the routine.',
      yes: 'Run now',
    });
    if (yes) act(() => api.post(`${BASE}/${r.id}/run`), `${r.name} started.`);
  };
  const nameOf = (id) => agents.find((a) => String(a.id) === String(id))?.name || 'a removed agent';
  const line = (r) => {
    const state = routineState(r);
    const s = r.schedule || {};
    const next = r.enabled && s.next_runs?.[0];
    const runs = Number(r.runs_month) || 0;
    const spent = Number(r.cost_month_cents) > 0 ? credits(r.cost_month_cents) : 'no cost';
    return {
      id: r.id,
      icon: 'repeat',
      title: r.name,
      right: (
        <>
          <Badge>{r.kind_label || 'Agents at work'}</Badge>
          {state && <Badge tone={state.tone}>{state.label}</Badge>}
        </>
      ),
      sub: aboutOf(r),
      children: (
        <>
          <span className="muted">
            {s.words || 'On a schedule'}
            {next ? `, next run ${runTime(next, s.timezone)}` : ''}
          </span>
          <span className="muted">
            {(r.agent_ids || []).map(nameOf).join(', ')}. {runs ? `${countOf(runs, 'run')} this month, ${spent}.` : 'No run this month.'}
          </span>
          {r.paused_reason && !r.enabled && <span className="ok-field-error">{r.paused_reason}</span>}
        </>
      ),
      actions: (
        <>
          <Toggle
            label={<span className="sr">{r.name} on or off</span>}
            checked={r.enabled}
            disabled={busy}
            onChange={(on) =>
              act(() => api.post(`${BASE}/${r.id}/${on ? 'resume' : 'pause'}`), on ? `${r.name} is on again.` : `${r.name} is paused.`)
            }
          />
          <button type="button" className="btn btn-sm" aria-label={`Run ${r.name} now`} disabled={busy} onClick={() => runNow(r)}>
            Run now
          </button>
          <button type="button" className="btn btn-sm" aria-label={`History of ${r.name}`} onClick={() => setHistory(r)}>
            History
          </button>
          <button type="button" className="btn btn-sm" aria-label={`Edit ${r.name}`} onClick={() => setForm(r)}>
            Edit
          </button>
          <button type="button" className="btn btn-sm" aria-label={`Delete ${r.name}`} disabled={busy} onClick={() => remove(r)}>
            <Icon name="trash-2" />
          </button>
        </>
      ),
    };
  };
  return (
    <Panel
      title="Routines"
      hint="Work your agents do by themselves, when you say."
      flush
      actions={
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!options.data || !agents.some((a) => a.status === 'active')}
          onClick={() => setForm({})}
        >
          <Icon name="plus" /> New routine
        </button>
      }
    >
      {asking}
      <Load
        state={list}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="repeat" title="No routine yet">
            Let an agent review the week every Monday, draft the answers to your customers, or watch a page for changes.
          </Empty>
        }
      >
        {(body) => <Lines label="Routines" items={listOf(body).map(line)} />}
      </Load>
      {form && (
        <RoutineForm
          routine={form.id ? form : null}
          options={itemOf(options.data)}
          agents={agents}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            list.reload(true);
          }}
        />
      )}
      {history && <History routine={history} credits={credits} onClose={() => setHistory(null)} />}
    </Panel>
  );
}

function History({ routine, credits, onClose }) {
  const list = useParts(
    async (from) => {
      const body = await api.get(`${BASE}/${routine.id}/history`, { limit: 20, offset: from || 0 });
      const rows = listOf(body);
      const read = (from || 0) + rows.length;
      return { rows, next: read < (body?.page?.total ?? 0) ? read : null };
    },
    [routine.id],
    { every: 4000 },
  );
  return (
    <Modal
      title={`History of ${routine.name}`}
      hint="Each run, the newest first: what it did, what it cost and what it produced."
      wide
      onClose={onClose}
    >
      <Load
        state={list.state}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="history" title="This routine has not run so far">
            {routine.enabled
              ? 'Its first run shows here with what it did and what it cost.'
              : 'It is paused. Switch it on, or use Run now, and the run shows here.'}
          </Empty>
        }
      >
        {() => (
          <Lines
            label="Runs of this routine"
            items={list.rows.map((r) => {
              const p = r.produced && typeof r.produced === 'object' ? r.produced : {};
              const [label, tone] = runState(r);
              const letters = (rows, what) =>
                (rows || []).map((d) => `${what}: ${d.subject || 'No subject'}${d.from ? `, ${d.from}` : ''}`);
              return {
                id: r.id,
                title: fmt.time(r.started_at),
                sub: [STARTED[r.started_how] || 'Run', Number(r.cost_cents) > 0 && credits(r.cost_cents)].filter(Boolean).join(', '),
                right: <Badge tone={tone}>{label}</Badge>,
                children: (
                  <>
                    <span>{r.status === 'failed' ? r.error || r.summary || 'It did not finish.' : r.summary}</span>
                    {p.changed && (
                      <div className="ac-quote">
                        Before: {p.before}
                        <br />
                        Now: {p.after}
                      </div>
                    )}
                    {[...letters(p.drafts, 'Drafted'), ...letters(p.sent, 'Sent')].map((words) => (
                      <span key={words} className="muted">
                        {words}
                      </span>
                    ))}
                  </>
                ),
              };
            })}
          />
        )}
      </Load>
      <More list={list} label="Show older runs" />
    </Modal>
  );
}
