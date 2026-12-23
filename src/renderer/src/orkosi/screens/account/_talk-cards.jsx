/**
 * _talk-cards.jsx — what a reply of the assistant carries beside its words: a card that asks for a yes before anything
 * is started or changed, the tasks it named, and one line for each other thing it did.
 *
 *   POST /api/messaging/conversations/:id/cards/confirm   { tool, input, proposed_at }   the yes on something that spends
 *   POST /api/messaging/conversations/:id/cards/outcome   { tool, proposed_at, outcome } what was decided, for the thread
 *   (another card names its own request: one of the person's own routes, checked by `mayAsk` before it is sent)
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Icon, fmt, useAct } from '../../kit.jsx';

const OWN = ['/api/tasks/', '/api/customer/tasks/', '/api/customer-apps/', '/api/customer-infra/'];
const CARE = /^\/api\/billing\/(refunds|cancel-subscription|resume-subscription|products\/\d+\/(cancel|resume))$/;
const YES = /^\/api\/messaging\/conversations\/[0-9a-f-]{36}\/cards\/confirm$/i;

/** Whether a card may send this request: the same rule as the website's card. Never a route of the staff console. */
export function mayAsk(card, request) {
  const { method, path } = request || {};
  if (card.scope !== 'customer' || typeof path !== 'string' || path.includes('..') || path.includes('//')) return false;
  if (method === 'POST' && (CARE.test(path) || YES.test(path))) return true;
  if (card.source === 'catalog')
    return (
      ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
      /^\/api\/[\w.~@:+\-/]+$/.test(path) &&
      !/^\/api\/(admin|super-admin|internal)(\/|-|$)/i.test(path)
    );
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && OWN.some((own) => path.startsWith(own));
}
const ask = ({ method, path, body }) => {
  const route = path.replace(/^\/api/, '');
  if (method === 'GET') return api.get(route);
  if (method === 'DELETE') return api.del(route, undefined, body);
  return api[method.toLowerCase()](route, body);
};

export function Cards({ message, chat, reload }) {
  const { go } = useOrkosi();
  const actions = (message.actions || []).filter((a) => a && a.ok !== false);
  if (!actions.length) return null;
  return actions.map((a, n) => {
    const card = a.card;
    if (card?.type === 'confirm_action') return <Confirm key={n} card={card} chat={chat} reload={reload} />;
    const tasks = card?.type === 'tasks' ? listOf(card, 'tasks') : card?.type === 'task' ? [card.task || card] : [];
    if (tasks.length)
      return (
        <div key={n} className="ac-files">
          {tasks.map((t) => (
            <button key={t.id} type="button" className="chip" onClick={() => go('tasks', { task: Number(t.id) })}>
              <Icon name="list-todo" size={12} /> #{t.id} {t.title}
            </button>
          ))}
        </div>
      );
    return a.summary ? (
      <p key={n} className="muted">
        <Icon name="check" size={12} /> {a.summary}
      </p>
    ) : null;
  });
}

const OUTCOMES = {
  done: ['Done', 'ok'],
  started: ['Confirmed', 'ok'],
  cancelled: ['Cancelled, nothing changed', 'muted'],
  rejected: ['Declined', 'muted'],
};

function Confirm({ card, chat, reload }) {
  const [now, setNow] = useState(null);
  const [answer, setAnswer] = useState('');
  const { run, busy } = useAct();
  const outcome = now || card.outcome?.outcome || card.outcome;
  const gone = !(Date.parse(card.expires_at || '') > Date.now());
  const tell = (what) =>
    api
      .post(`/messaging/conversations/${chat}/cards/outcome`, { tool: card.tool, proposed_at: card.proposed_at, outcome: what })
      .catch(() => {});
  const yes = async () => {
    const out = await run(() => ask(card.request));
    if (!out) return;
    const spends = YES.test(card.request.path);
    setNow(spends ? 'started' : 'done');
    setAnswer(itemOf(out)?.message || '');
    if (!spends) tell('done');
    reload();
  };
  const no = async () => {
    if (card.reject) {
      if (!(await run(() => ask(card.reject)))) return;
      setNow('rejected');
      tell('rejected');
      return;
    }
    setNow('cancelled');
    tell('cancelled');
  };
  const may = mayAsk(card, card.request) && (!card.reject || mayAsk(card, card.reject));
  const [label, tone] = OUTCOMES[outcome] || [];
  return (
    <div className="ac-note">
      <div>
        <strong>{card.title}</strong>
        {card.summary && <p>{card.summary}</p>}
        <Facts
          items={(card.facts || []).map((f) => [
            f.label,
            /^\d{4}-\d\d-\d\dT/.test(String(f.value)) ? fmt.time(f.value) : String(f.value ?? ''),
          ])}
        />
        {answer && <p>{answer}</p>}
      </div>
      {label ? (
        <Badge tone={tone}>{label}</Badge>
      ) : gone ? (
        <span className="muted">This ran out. Ask again to get a new one.</span>
      ) : !may ? (
        <span className="muted">This cannot be confirmed here.</span>
      ) : (
        <div className="row">
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={yes}>
            {card.reject ? 'Approve' : 'Confirm'}
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={no}>
            {card.reject ? 'Decline' : 'Cancel'}
          </button>
        </div>
      )}
    </div>
  );
}
