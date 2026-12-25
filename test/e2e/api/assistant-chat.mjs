import { randomUUID } from 'node:crypto';
import { APP } from './core.mjs';

const hour = (n) => new Date(Date.now() - n * 3600000).toISOString();
const chat = (title, extra = {}) => ({
  id: randomUUID(),
  kind: 'assistant',
  status: 'open',
  space: 'business',
  product_id: null,
  created_at: hour(5),
  title,
  ...extra,
});

export const seed = () => ({
  sharedChats: [
    chat('Cafe schedule', { product_id: '101', last_message_preview: 'Open on Saturday?', unread_user_count: 2 }),
    chat('My holiday list', { space: 'personal', status: 'closed' }),
    chat('Team conversation', { metadata: { persona_room: 'team' } }),
  ],
});

// Messages, read receipts, files and action cards use the existing routes in account-agents.mjs.
export const routes = {
  'GET /messaging/conversations': ({ state, query }) => {
    state.chatQuery = query;
    const conversations = state.sharedChats.filter(
      (row) =>
        (!query.space || row.space === query.space) &&
        (query.status === 'all' || row.status !== 'closed') &&
        [row.title, row.last_message_preview].some((text) => (text || '').toLowerCase().includes((query.q || '').toLowerCase())),
    );
    return { data: { conversations } };
  },
  'GET /messaging/conversations/:id': ({ params, state }) => ({
    data: {
      conversation: state.sharedChats.find((c) => c.id === params.id) || null,
      messages: state.accountSaid[params.id] || [],
      has_more: false,
    },
  }),
  'POST /messaging/conversations': ({ state, body }) => {
    state.chatCreate = body;
    const product_id = body.app_id === APP ? '101' : null;
    const existing = state.sharedChats.find(
      (c) => !c.metadata?.persona_room && c.status !== 'closed' && c.product_id === product_id && c.space === body.space,
    );
    if (existing && !body.fresh) return { data: { conversation: existing, created: false } };
    if (existing) existing.status = 'closed';
    const conversation = chat(null, { space: body.space, product_id, created_at: hour(0) });
    state.sharedChats.unshift(conversation);
    return [201, { data: { conversation, created: true } }];
  },
};
