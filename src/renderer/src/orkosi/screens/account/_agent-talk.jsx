/**
 * _agent-talk.jsx — a conversation with one agent, or with the agents of a room. The thread is one of Orkosi's
 * conversations (_talk.jsx); only the way a message is sent is the agents' own.
 *
 *   POST /api/persona-agents/agents/:id/thread     → { conversation }, opened the first time
 *   POST /api/persona-agents/sessions              { agent_ids, prompt, conversation_id, attachments }
 *   POST /api/persona-agents/rooms/:id/messages    { prompt, attachments }
 */
import { api, itemOf } from '../../api.js';
import { Load, Page, useLoad } from '../../kit.jsx';
import { Face } from './_face.jsx';
import { Talk } from './_talk.jsx';

export function AgentTalk({ agent, room, agents, onBack }) {
  const thread = useLoad(
    async () => (room ? room.conversation_id : itemOf(await api.post(`/persona-agents/agents/${agent.id}/thread`)).conversation.id),
    [agent?.id, room?.id],
  );
  const send = (id, { content, attachments }) => {
    const files = attachments ? { attachments } : {};
    if (room) return api.post(`/persona-agents/rooms/${room.id}/messages`, { prompt: content, ...files });
    return api.post('/persona-agents/sessions', { agent_ids: [agent.id], prompt: content, conversation_id: id, ...files });
  };
  const members = (room?.members || []).map((m) => agents.find((a) => a.id === m.agent_id)).filter(Boolean);
  return (
    <Page
      title={room ? room.name : agent.name}
      hint={room ? members.map((a) => a.name).join(', ') : agent.role}
      back={{ label: 'Agents', onClick: onBack }}
    >
      <Load state={thread}>
        {(id) => (
          <section className="ac-chat is-one ac-talk" aria-label="Conversation">
            <Talk
              id={id}
              send={send}
              head={
                <header className="ac-talk-head">
                  <div className="row">
                    {(agent ? [agent] : members.slice(0, 8)).map((a) => (
                      <Face key={a.id} agent={a} size={24} />
                    ))}
                  </div>
                </header>
              }
            />
          </section>
        )}
      </Load>
    </Page>
  );
}
