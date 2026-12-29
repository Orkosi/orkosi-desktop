/**
 * Home › Tasks — every task of the product (or of the workspace): a list and a board by the five states a person
 * follows, search and filters kept on the server, filters saved under a name, work on several at once, one task
 * opened in place (_task-detail.jsx), and asking for a new one (_new-task.jsx).
 *
 *   GET    /api/customer/tasks/board?product&user_state&type&assignee&q&from&to&limit&offset
 *                                                   { data: [card], meta: { total, board: { queued, running, … } }, people }
 *   GET    /api/customer/tasks/views, POST { name, params, is_shared }, DELETE /api/customer/tasks/views/:id
 *   POST   /api/customer/tasks/bulk-assign { ids, assignee_id }, POST /api/customer/tasks/bulk-delete { ids }
 *   PATCH  /api/customer/agents/tasks/:id { status }      a card moved to another column of the board
 *   POST   /api/tasks/followups/create-all { product_slug }
 */
import { useEffect, useState } from 'react';
import { TaskMark, taskRun } from '../../../TaskExecution.jsx';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, SearchBox, Table, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { NewTask } from './_new-task.jsx';
import { Menu } from './_parts.jsx';
import { Board } from './_task-board.jsx';
import TaskDetail from './_task-detail.jsx';
import { progressText } from './_task-progress.mjs';
import { SaveView, Views } from './_task-views.jsx';
import './tasks.css';
import { STATES, TYPES, creditsFigure, stateOf, typeWord } from './_words.js';

const PAGE = 50;
const START = { state: '', q: '', type: '', who: '', from: '', to: '', all: '' };

export default function Tasks() {
  const { params } = useOrkosi();
  const [open, setOpen] = useState(null);
  const [writing, setWriting] = useState(false);
  // the list keeps its filters and its page while one of its tasks is open
  const [filters, setFilters] = useState(START);
  const [layout, setLayout] = useState('list');
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    setOpen(params.task ? Number(params.task) : null);
    setWriting(Boolean(params.new));
    if (params.state) setFilters({ ...START, state: params.state });
  }, [params]);

  const filter = (change) => {
    setFilters((f) => ({ ...f, ...change }));
    setOffset(0);
  };
  return (
    <>
      {open ? (
        <TaskDetail key={open} id={open} onBack={() => setOpen(null)} onOpen={setOpen} />
      ) : (
        <List
          key={writing ? 'w' : 'l'}
          filters={filters}
          onFilter={filter}
          layout={layout}
          onLayout={setLayout}
          offset={offset}
          onOffset={setOffset}
          onOpen={setOpen}
          onNew={() => setWriting(true)}
        />
      )}
      {writing && (
        <NewTask
          onClose={() => setWriting(false)}
          onMade={(id) => {
            setWriting(false);
            if (id) setOpen(id);
          }}
        />
      )}
    </>
  );
}

function List({ filters, onFilter, layout, onLayout, offset, onOffset, onOpen, onNew }) {
  const { product, role, me } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [picked, setPicked] = useState([]);
  const [saving, setSaving] = useState(false);
  const board = layout === 'board';
  const query = {
    product: filters.all ? 'all' : product.slug,
    user_state: board ? undefined : filters.state || undefined,
    type: filters.type || undefined,
    assignee: filters.who || undefined,
    q: filters.q || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    limit: board ? 200 : PAGE,
    offset: board ? 0 : offset,
  };
  const tasks = useLoad(() => api.get('/customer/tasks/board', query), [JSON.stringify(query)], { every: 20000, live: 'task' });
  const views = useLoad(() => api.get('/customer/tasks/views'), []);
  const counts = tasks.data?.meta?.board || {};
  const total = tasks.data?.meta?.total;
  const works = role !== 'viewer';
  const people = listOf(tasks.data?.people).filter((p) => p.kind !== 'agent');
  const filtered = Object.keys(START).some((key) => key !== 'all' && filters[key]);

  const together = async (act, words) => {
    if (await run(act, words)) {
      setPicked([]);
      tasks.reload(true);
    }
  };
  const remove = async () => {
    const n = picked.length;
    const yes = await confirm({
      title: `Delete ${n} ${n === 1 ? 'task' : 'tasks'}?`,
      body: 'They leave the list for good and cannot be brought back.',
      yes: 'Delete',
      danger: true,
    });
    if (yes) together(() => api.post('/customer/tasks/bulk-delete', { ids: picked }), 'Deleted.');
  };
  const next = async () => {
    const yes = await confirm({
      title: 'Create every suggested next task?',
      body: 'Orkosi files the next step it suggests for each finished task of this product, and builds them as any task, charged as usual.',
      yes: 'Create them',
    });
    if (yes) together(() => api.post('/tasks/followups/create-all', { product_slug: product.slug }), 'The next tasks are in your list.');
  };

  const pick = (id) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const cols = [
    works && {
      key: 'pick',
      label: '',
      width: 34,
      render: (t) => (
        <input
          type="checkbox"
          aria-label={`Pick ${t.title}`}
          checked={picked.includes(t.id)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={() => pick(t.id)}
        />
      ),
    },
    {
      key: 'title',
      label: 'Task',
      render: (t) => (
        <span className="hm-task">
          <span className="hm-task-title">
            <TaskMark task={t} /> {t.title}
          </span>
          <span className="muted hm-small">
            {[
              `#${t.id}`,
              taskRun(t),
              t.identity?.type_label || typeWord(t.output_type),
              filters.all && (t.product?.name || t.product_slug),
              t.presentation?.reason || progressText(t.progress) || t.outcome_line,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      ),
    },
    { key: 'state', label: 'State', render: (t) => <State task={t} /> },
    { key: 'who', label: 'Who', render: (t) => t.assignee?.name || (t.assignee_kind === 'none' ? 'Nobody' : 'Orkosi AI') },
    {
      key: 'cost',
      label: 'Cost',
      align: 'right',
      render: (t) =>
        t.cost?.credits > 0 ? creditsFigure(t.cost.credits) : t.cost?.estimated > 0 ? `about ${creditsFigure(t.cost.estimated)}` : '',
    },
    { key: 'at', label: 'Changed', align: 'right', render: (t) => fmt.ago(t.activity_at || t.updated_at || t.created_at) },
  ].filter(Boolean);

  return (
    <Page
      actions={
        <>
          <Tabs
            label="Show as"
            items={[
              { id: 'list', label: 'List' },
              { id: 'board', label: 'Board' },
            ]}
            value={layout}
            onChange={onLayout}
          />
          {works && <Menu label="More" items={[{ label: 'Create every suggested next task', icon: 'sparkles', do: next }]} />}
          {works && (
            <button type="button" className="btn btn-primary" onClick={onNew}>
              <Icon name="plus" /> New task
            </button>
          )}
        </>
      }
    >
      {asking}
      <Views state={views} filters={filters} start={START} onPick={(kept) => onFilter({ ...START, ...kept })} />
      <div className="hm-filters">
        <SearchBox
          key={`q-${filters.q === '' ? 'none' : 'some'}`}
          value={filters.q}
          onChange={(q) => onFilter({ q })}
          placeholder="Search tasks"
        />
        <Select label="Kind of work" value={filters.type} onChange={(type) => onFilter({ type })} none="Every kind" options={TYPES} />
        <Select
          label="Who does it"
          value={filters.who}
          onChange={(who) => onFilter({ who })}
          none="Anyone"
          options={[
            ['me', 'Me'],
            ['ai', 'Orkosi AI'],
            ['none', 'Nobody'],
            ...people.filter((p) => String(p.id) !== String(me?.id)).map((p) => [String(p.id), p.name || p.email]),
          ]}
        />
        <Select
          label="Of"
          value={filters.all}
          onChange={(all) => onFilter({ all })}
          none={product.name}
          options={[['yes', 'Every product']]}
        />
        <label className="hm-day">
          <span className="muted">From</span>
          <input className="input" type="date" value={filters.from} onChange={(e) => onFilter({ from: e.target.value })} />
        </label>
        <label className="hm-day">
          <span className="muted">to</span>
          <input className="input" type="date" value={filters.to} onChange={(e) => onFilter({ to: e.target.value })} />
        </label>
        {filtered && (
          <>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onFilter({ ...START, all: filters.all })}>
              Clear
            </button>
            {works && (
              <button type="button" className="btn btn-sm" onClick={() => setSaving(true)}>
                <Icon name="bookmark" /> Save these filters
              </button>
            )}
          </>
        )}
      </div>
      {!board && (
        <Tabs
          label="State"
          value={filters.state}
          onChange={(state) => onFilter({ state })}
          items={[{ id: '', label: 'All' }, ...STATES.map((s) => ({ id: s.id, label: s.label, count: counts[s.id] }))]}
        />
      )}
      {picked.length > 0 && (
        <div className="hm-picked" role="region" aria-label="The picked tasks">
          <strong>{picked.length} picked</strong>
          <select
            className="input select select-sm"
            aria-label="Give them to"
            value=""
            disabled={busy}
            onChange={(e) =>
              together(
                () =>
                  api.post('/customer/tasks/bulk-assign', { ids: picked, assignee_id: e.target.value === 'none' ? null : e.target.value }),
                'Assigned.',
              )
            }
          >
            <option value="" disabled>
              Give them to…
            </option>
            <option value="ai">Orkosi AI</option>
            <option value="none">Nobody</option>
            {people.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name || p.email}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={remove}>
            <Icon name="trash-2" /> Delete
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPicked([])}>
            Clear
          </button>
        </div>
      )}
      <Load
        state={tasks}
        isEmpty={(body) => listOf(body).length === 0 && !board}
        empty={
          filtered ? (
            <Empty icon="search" title="No task like that">
              Nothing matches these filters.
            </Empty>
          ) : (
            <Empty
              icon="list-todo"
              title="No task yet"
              action={
                works && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={onNew}>
                    New task
                  </button>
                )
              }
            >
              Say what you want built or changed and Orkosi starts on it.
            </Empty>
          )
        }
      >
        {(body) =>
          board ? (
            <Board
              tasks={listOf(body)}
              counts={counts}
              canMove={works}
              onOpen={onOpen}
              onMove={async (task, status, words) => {
                if (words && !(await confirm(words))) return;
                together(() => api.patch(`/customer/agents/tasks/${task.id}`, { status }), 'Moved.');
              }}
            />
          ) : (
            <Panel flush label="Tasks">
              <Table label="Tasks" cols={cols} rows={listOf(body)} onRow={(t) => onOpen(Number(t.id))} />
            </Panel>
          )
        }
      </Load>
      {!board && total > PAGE && (
        <div className="row between hm-pages">
          <span className="muted">
            {offset + 1} to {Math.min(total, offset + PAGE)} of {total.toLocaleString()}
          </span>
          <span className="row">
            <button type="button" className="btn btn-sm" disabled={!offset} onClick={() => onOffset(Math.max(0, offset - PAGE))}>
              Newer
            </button>
            <button type="button" className="btn btn-sm" disabled={offset + PAGE >= total} onClick={() => onOffset(offset + PAGE)}>
              Older
            </button>
          </span>
        </div>
      )}
      {saving && (
        <SaveView
          filters={filters}
          onClose={() => setSaving(false)}
          onSaved={() => {
            setSaving(false);
            views.reload(true);
          }}
        />
      )}
    </Page>
  );
}

const State = ({ task }) => {
  const s = stateOf(task);
  return <Badge tone={s.tone}>{s.label}</Badge>;
};

const Select = ({ label, value, onChange, none, options }) => (
  <select className="input select hm-select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{none}</option>
    {options.map(([id, words]) => (
      <option key={id} value={id}>
        {words}
      </option>
    ))}
  </select>
);
