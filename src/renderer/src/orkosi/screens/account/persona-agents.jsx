/**
 * Settings › Agents — the workspace's own agents, each with a face, a role and its own instructions: talking to one,
 * giving them routines, what they did on the board, what waits for a yes, what they watch and what they cost.
 *
 *   GET   /api/persona-agents/agents                 404 FEATURE_OFF when agents are not switched on
 *   PATCH /api/persona-agents/agents/:id             { status: active | paused } | { is_primary: true }
 *   GET   /api/persona-agents/approvals?status=pending, POST …/approvals/:id/approve | decline | explain
 *   (the form: _agent-form.jsx; routines: _agent-routines.jsx; the board, watches and costs: _agent-work.jsx;
 *    talking: _agent-talk.jsx; phone numbers: _agent-phone.jsx)
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Icon, Load, Page, Panel, Tabs, useAct, useLoad } from '../../kit.jsx';
import { AgentForm } from './_agent-form.jsx';
import { AgentPhone } from './_agent-phone.jsx';
import { AgentTalk } from './_agent-talk.jsx';
import { Board, Costs, Watches } from './_agent-work.jsx';
import { Routines } from './_agent-routines.jsx';
import { ASKS } from './_agents.js';
import { Face } from './_face.jsx';
import { Lines, countOf, useCredits } from './_parts.jsx';
import { WeekBars } from './r2-acct-account.jsx';

const BASE = '/persona-agents';

export default function Agents() {
  const [tab, setTab] = useState('agents');
  const [form, setForm] = useState(null); // {} for a new one
  const [talk, setTalk] = useState(null); // { agent } or { room }
  const list = useLoad(() => api.get(`${BASE}/agents`), [], { every: 60000 });
  const agents = [...listOf(list.data)].sort((a, b) => Number(b.is_primary === true) - Number(a.is_primary === true));
  const off = list.error?.status === 404;
  if (talk) return <AgentTalk {...talk} agents={agents} onBack={() => setTalk(null)} />;
  return (
    <Page
      hint="Your own agents, each with a face, a role and its own instructions. Chat with one, let several discuss, or give them a routine."
      actions={
        list.data && (
          <button type="button" className="btn btn-primary" onClick={() => setForm({})}>
            <Icon name="plus" /> New agent
          </button>
        )
      }
    >
      {off ? (
        <Empty icon="bot" title="Agents are not switched on for this workspace yet">
          They open here by themselves once Orkosi switches them on for you.
        </Empty>
      ) : (
        <Load state={list}>
          {() => (
            <>
              <Approvals />
              <Tabs
                label="Agents"
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'agents', label: 'Your agents', count: agents.length },
                  { id: 'routines', label: 'Routines' },
                  { id: 'board', label: 'On the board' },
                  { id: 'watches', label: 'What they watch' },
                  { id: 'costs', label: 'What they cost' },
                ]}
              />
              {tab === 'agents' && (
                <TheAgents agents={agents} reload={() => list.reload(true)} onNew={() => setForm({})} onEdit={setForm} onTalk={setTalk} />
              )}
              {tab === 'routines' && <Routines agents={agents} />}
              {tab === 'board' && <Board agents={agents} />}
              {tab === 'watches' && <Watches name={agents.find((a) => a.is_primary)?.name} />}
              {tab === 'costs' && <Costs />}
            </>
          )}
        </Load>
      )}
      {form && (
        <AgentForm
          agent={form.id ? form : null}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            list.reload(true);
          }}
        />
      )}
    </Page>
  );
}

function TheAgents({ agents, reload, onNew, onEdit, onTalk }) {
  const credits = useCredits();
  const { run, busy } = useAct();
  const [phone, setPhone] = useState(null);
  const change = async (agent, body, done) => (await run(() => api.patch(`${BASE}/agents/${agent.id}`, body), done)) && reload();
  if (!agents.length)
    return (
      <Empty
        icon="bot"
        title="No agents yet"
        action={
          <button type="button" className="btn btn-sm btn-primary" onClick={onNew}>
            New agent
          </button>
        }
      >
        Create an agent with a face and a role, chat with it, and add a second one, for example a critic, so they can discuss your product.
      </Empty>
    );
  return (
    <>
      <WeekBars />
      <Panel title="Your agents" hint="Each agent speaks in its own voice, on the model your workspace chose, within its own caps." flush>
        <Lines
          label="Your agents"
          items={agents.map((a) => ({
            id: a.id,
            lead: <Face agent={a} />,
            title: (
              <>
                {a.name} <span className="muted">{a.role}</span>
              </>
            ),
            sub: `Up to ${credits(a.credit_cap_cents)} and ${countOf(a.max_turns_per_session, 'turn')} per discussion. ${credits(a.credits_spent_cents)} spent in ${countOf(a.turns_total, 'turn')}.`,
            children: a.goals && <span>{a.goals}</span>,
            right: (
              <>
                {a.is_primary && <Badge tone="info">Primary</Badge>}
                {a.is_manager && <Badge>Manager</Badge>}
                {a.status !== 'active' && <Badge tone="warn">Paused</Badge>}
                {(a.phone_numbers || []).length > 0 && <Badge>Answers the phone</Badge>}
              </>
            ),
            actions: (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Chat with ${a.name}`}
                  disabled={a.status !== 'active'}
                  onClick={() => onTalk({ agent: a })}
                >
                  Chat
                </button>
                <button type="button" className="btn btn-sm" aria-label={`Edit ${a.name}`} onClick={() => onEdit(a)}>
                  Edit
                </button>
                <button type="button" className="btn btn-sm" aria-label={`Phone numbers of ${a.name}`} onClick={() => setPhone(a)}>
                  Phone
                </button>
                {!a.is_primary && a.status === 'active' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Make ${a.name} the primary agent`}
                    disabled={busy}
                    onClick={() => change(a, { is_primary: true }, `${a.name} answers your chat from now on.`)}
                  >
                    Make primary
                  </button>
                )}
                {!a.is_primary && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={a.status === 'active' ? `Pause ${a.name}` : `Switch ${a.name} on`}
                    disabled={busy}
                    onClick={() =>
                      change(
                        a,
                        { status: a.status === 'active' ? 'paused' : 'active' },
                        a.status === 'active' ? `${a.name} is paused.` : `${a.name} is on again.`,
                      )
                    }
                  >
                    {a.status === 'active' ? 'Pause' : 'Switch on'}
                  </button>
                )}
              </>
            ),
          }))}
        />
      </Panel>
      <Rooms agents={agents} onTalk={onTalk} />
      {phone && <AgentPhone agent={phone} onClose={() => (setPhone(null), reload())} />}
    </>
  );
}

/** The rooms: a standing thread where several agents answer. The team room has every agent in it. */
function Rooms({ agents, onTalk }) {
  const [name, setName] = useState('');
  const [seats, setSeats] = useState([]);
  const { run, busy } = useAct();
  const state = useLoad(() => api.get(`${BASE}/rooms`), []);
  const make = async (event) => {
    event.preventDefault();
    const made = await run(() => api.post(`${BASE}/rooms`, { name: name.trim(), agent_ids: seats }), 'The room is open.');
    if (!made) return;
    setName('');
    setSeats([]);
    state.reload(true);
  };
  return (
    <Panel title="Rooms" hint="A room is a thread where several agents answer in turn. Write @ and a name to ask one of them." flush>
      <Load state={state}>
        {(body) => {
          const { team, custom = [] } = itemOf(body) || {};
          return (
            <Lines
              label="Rooms"
              items={[team, ...custom].filter(Boolean).map((room) => ({
                id: room.id,
                icon: 'messages-square',
                title: room.name,
                sub: (room.members || [])
                  .map((m) => agents.find((a) => a.id === m.agent_id)?.name)
                  .filter(Boolean)
                  .join(', '),
                actions: (
                  <button type="button" className="btn btn-sm" aria-label={`Open ${room.name}`} onClick={() => onTalk({ room })}>
                    Open
                  </button>
                ),
              }))}
            />
          );
        }}
      </Load>
      {agents.length > 1 && (
        <form className="ac-line ac-bar" onSubmit={make}>
          <input
            className="input"
            aria-label="Name of a new room"
            maxLength={80}
            value={name}
            placeholder="Name of a new room"
            onChange={(e) => setName(e.target.value)}
          />
          {agents
            .filter((a) => a.status === 'active')
            .map((a) => (
              <label key={a.id} className="ac-check">
                <input
                  type="checkbox"
                  checked={seats.includes(a.id)}
                  onChange={(e) => setSeats(e.target.checked ? [...seats, a.id] : seats.filter((id) => id !== a.id))}
                />
                {a.name}
              </label>
            ))}
          <button type="submit" className="btn btn-sm" disabled={busy || !name.trim() || !seats.length}>
            Open a room
          </button>
        </form>
      )}
    </Panel>
  );
}

/** What an agent may not do without a yes. Shown only when something waits. */
function Approvals() {
  const credits = useCredits();
  const state = useLoad(() => api.get(`${BASE}/approvals`, { status: 'pending' }), [], { every: 30000 });
  const [why, setWhy] = useState({});
  const { run, busy } = useAct();
  const rows = listOf(state.data);
  if (!rows.length) return null;
  const decide = async (row, what) => {
    const out = await run(
      () => api.post(`${BASE}/approvals/${row.id}/${what}`),
      what === 'approve' ? `${row.agent_name} may go ahead.` : what === 'decline' ? 'Kept paused.' : undefined,
    );
    if (!out) return;
    if (what === 'explain') setWhy({ ...why, [row.id]: itemOf(out)?.explanation || '' });
    else state.reload(true);
  };
  return (
    <Panel title="Needs your yes" flush>
      <Lines
        label="Needs your yes"
        items={rows.map((row) => ({
          id: row.id,
          lead: <Face agent={{ id: row.agent_id, face_key: row.face_key, face_url: row.face_url }} />,
          title: `${row.agent_name || 'An agent'} ${ASKS[row.kind] || row.kind}${row.input?.title ? ` “${row.input.title}”` : ''}`,
          sub: [Number(row.price_cents) > 0 && credits(row.price_cents), why[row.id]].filter(Boolean).join('. '),
          actions: (
            <>
              <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => decide(row, 'approve')}>
                Approve
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => decide(row, 'decline')}>
                Not now
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => decide(row, 'explain')}>
                Explain
              </button>
            </>
          ),
        }))}
      />
    </Panel>
  );
}
