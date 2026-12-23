/**
 * _agent-work.jsx — what the agents did on the board, what they watch by themselves, and what they cost.
 *
 *   GET   /api/persona-agents/actions?limit=30      POST /api/persona-agents/actions/:id/undo
 *   GET   /api/persona-agents/caps                  POST /api/persona-agents/agents/:id/cap-raise
 *   GET   /api/persona-agents/watches               PATCH /api/persona-agents/watches/:key  { enabled }
 *   GET   /api/persona-agents/spend?window          GET /api/persona-agents/spend/daily?days=7
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { STATUS_WORDS } from '../../../desktop.js';
import { Badge, Chart, Empty, Load, Panel, Stats, Table, Tabs, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { ACTION_WORDS, CADENCE } from './_agents.js';
import { Face } from './_face.jsx';
import { Lines, Note, useCredits } from './_parts.jsx';

const BASE = '/persona-agents';
const faceOf = (row) => <Face agent={{ id: row.agent_id, face_key: row.face_key, face_url: row.face_url }} size={24} />;

export function Board({ agents }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const list = useLoad(() => api.get(`${BASE}/actions`, { limit: 30 }), [], { every: 30000 });
  const caps = useLoad(() => api.get(`${BASE}/caps`), []);
  const act = async (what, done, state) => (await run(what, done)) && state.reload(true);
  return (
    <>
      {listOf(caps.data)
        .filter((c) => c.reached)
        .map((c) => (
          <Note
            key={c.agent_id}
            tone="warn"
            title={`${agents.find((a) => a.id === c.agent_id)?.name || 'An agent'} reached the ${c.reached === 'workspace' ? 'limit of the workspace' : 'daily limit'}`}
            action={
              c.reached === 'agent' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => act(() => api.post(`${BASE}/agents/${c.agent_id}/cap-raise`), 'Raised for today.', caps)}
                >
                  Raise it for today
                </button>
              )
            }
          />
        ))}
      <Panel title="On the board" hint="Every task an agent made, moved or commented on." flush>
        <Load
          state={list}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="kanban" title="Nothing yet">
              When an agent moves, creates or comments on a task, it shows here with Undo.
            </Empty>
          }
        >
          {(body) => (
            <Lines
              label="What the agents did"
              items={listOf(body).map((row) => ({
                id: row.id,
                lead: faceOf(row),
                title: `${row.agent_name || 'An agent'} ${ACTION_WORDS[row.action] || fmt.words(row.action).toLowerCase()}${row.after?.title ? ` “${row.after.title}”` : ''}`,
                onOpen: row.task_id ? () => go('tasks', { task: Number(row.task_id) }) : undefined,
                sub: [row.after?.status && `Now ${STATUS_WORDS[row.after.status] || fmt.words(row.after.status)}`, fmt.ago(row.created_at)]
                  .filter(Boolean)
                  .join(', '),
                right: row.undone_at && <Badge>Undone</Badge>,
                actions: row.undoable && !row.undone_at && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => act(() => api.post(`${BASE}/actions/${row.id}/undo`), 'Undone: the task is back as it was.', list)}
                  >
                    Undo
                  </button>
                ),
              }))}
            />
          )}
        </Load>
      </Panel>
    </>
  );
}

export function Watches({ name }) {
  const { run, busy } = useAct();
  const list = useLoad(() => api.get(`${BASE}/watches`), []);
  const set = async (watch, enabled) =>
    (await run(() => api.patch(`${BASE}/watches/${watch.key}`, { enabled }), 'Saved.')) && list.reload(true);
  const lastOf = (w) => {
    if (!w.flag_on) return 'Not switched on for this workspace yet.';
    if (!w.enabled) return 'Switched off.';
    if (!w.last_posted_at) return 'Nothing to report so far.';
    return `Last post ${fmt.date(w.last_posted_at)}${w.last_summary ? `: ${w.last_summary}` : '.'}`;
  };
  return (
    <Panel
      title={`What ${name || 'your primary agent'} watches`}
      hint="Posted in your Team room, free of charge. Each line says what was seen and what you can do, never an action the agent did not take."
      flush
    >
      <Load state={list} isEmpty={(b) => !listOf(b).length} empty={<Empty icon="eye" title="Nothing is watched yet" />}>
        {(body) => (
          <Lines
            label="Watches"
            items={listOf(body).map((w) => ({
              id: w.key,
              icon: 'eye',
              title: w.label,
              sub: w.help,
              children: <span className="muted">{lastOf(w)}</span>,
              right: CADENCE[w.cadence] || w.cadence,
              actions: (
                <Toggle
                  label={<span className="sr">{w.label} on or off</span>}
                  checked={w.flag_on && w.enabled}
                  disabled={busy || !w.flag_on}
                  onChange={(on) => set(w, on)}
                />
              ),
            }))}
          />
        )}
      </Load>
    </Panel>
  );
}

export function Costs() {
  const credits = useCredits();
  const [window_, setWindow] = useState('7d');
  const spend = useLoad(() => api.get(`${BASE}/spend`, { window: window_ }), [window_]);
  const daily = useLoad(() => api.get(`${BASE}/spend/daily`, { days: 7 }), []);
  return (
    <>
      <Tabs
        label="Period"
        value={window_}
        onChange={setWindow}
        items={[
          { id: 'today', label: 'Today' },
          { id: '7d', label: '7 days' },
          { id: '30d', label: '30 days' },
        ]}
      />
      <Load state={spend}>
        {(body) => {
          const rows = listOf(body).filter((r) => r.turns > 0 || r.actions > 0 || r.credits_cents > 0);
          const totals = body.meta?.totals || {};
          return (
            <>
              <Stats
                items={[
                  { label: 'Spent', value: credits(totals.credits_cents) },
                  { label: 'Turns', value: fmt.num(totals.turns || 0) },
                  { label: 'Board actions', value: fmt.num(totals.actions || 0) },
                ]}
              />
              <Panel title="By agent" hint="The same numbers the daily limit counts." flush>
                <Table
                  label="Spend per agent"
                  empty="Nothing spent yet. Every agent turn and board action shows here with its credits."
                  rows={rows}
                  keyOf={(r) => r.agent_id}
                  cols={[
                    {
                      key: 'agent',
                      label: 'Agent',
                      render: (r) => (
                        <span className="row">
                          {faceOf(r)} {r.agent_name}
                        </span>
                      ),
                    },
                    { key: 'turns', label: 'Turns', align: 'right', render: (r) => fmt.num(r.turns) },
                    { key: 'actions', label: 'Board actions', align: 'right', render: (r) => fmt.num(r.actions) },
                    { key: 'cards_created', label: 'Tasks made', align: 'right', render: (r) => fmt.num(r.cards_created) },
                    { key: 'credits_cents', label: 'Spent', align: 'right', render: (r) => credits(r.credits_cents) },
                  ]}
                />
              </Panel>
            </>
          );
        }}
      </Load>
      {listOf(daily.data).some((d) => d.credits_cents > 0) && (
        <Panel title="The last seven days">
          <Chart
            kind="bars"
            label="Credits per day"
            format={(v) => credits(v)}
            series={[{ label: 'Credits', points: listOf(daily.data).map((d) => ({ x: d.day, y: d.credits_cents })) }]}
          />
        </Panel>
      )}
    </>
  );
}
