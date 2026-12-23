/**
 * _agent-phone.jsx — the phone numbers of the workspace an agent answers: its calls, its texts, or both.
 *
 *   GET   /api/marketing/telephony/numbers                 the numbers of the workspace
 *   PATCH /api/marketing/telephony/numbers/:id/agent       { agent_id, calls, texts }
 */
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Load, Modal, Toggle, useAct, useLoad } from '../../kit.jsx';

export function AgentPhone({ agent, onClose }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const numbers = useLoad(() => api.get('/marketing/telephony/numbers'), [agent.id]);
  const mine = (id) => String(id) === String(agent.id);
  const has = (n, what) => {
    const r = n.routing || {};
    if (what === 'texts') return r.texts?.mode === 'assistant' && mine(r.texts.agent_id);
    return [r, r.after_hours].some((route) => route?.mode === 'assistant' && mine(route.assistant?.agent_id));
  };
  const set = async (n, what, on) => {
    const done = on ? `${agent.name} answers the ${what} of ${n.phone_number}.` : `${agent.name} no longer answers them.`;
    if (await run(() => api.patch(`/marketing/telephony/numbers/${n.id}/agent`, { agent_id: agent.id, [what]: on }), done))
      numbers.reload(true);
  };
  return (
    <Modal title={`Phone numbers of ${agent.name}`} hint="What the agent answers on each number of this workspace." onClose={onClose}>
      <Load
        state={numbers}
        isEmpty={(b) => !listOf(b, 'numbers').length}
        empty={
          <Empty
            icon="phone"
            title="No phone number yet"
            action={
              <button type="button" className="btn btn-sm" onClick={() => go('marketing-phone')}>
                Phone numbers
              </button>
            }
          >
            Get a number with your credits under Phone numbers, then come back and give it to this agent.
          </Empty>
        }
      >
        {(body) =>
          listOf(body, 'numbers').map((n) => (
            <div key={n.id} className="ac-stack">
              <strong>{n.phone_number}</strong>
              <Toggle label="Calls" checked={has(n, 'calls')} disabled={busy} onChange={(on) => set(n, 'calls', on)} />
              <Toggle label="Texts" checked={has(n, 'texts')} disabled={busy} onChange={(on) => set(n, 'texts', on)} />
            </div>
          ))
        }
      </Load>
    </Modal>
  );
}
