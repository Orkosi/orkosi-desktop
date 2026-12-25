import { refuse } from './index.mjs';
export const seed = () => ({
  noticeHistory: [
    { id: 14, title: 'Which photograph should we use?', waiting: true, link: '/app/tasks/9', category: 'task', read: true },
    {
      id: 13,
      title: 'New browser signed in',
      body: 'Review your active sessions.',
      category: 'security',
      link: '/app/settings/security',
      read: false,
      deliveries: [{ channel: 'email', status: 'sent' }],
    },
    { id: 12, title: 'Invoice paid', category: 'billing', read: false, deliveries: [{ channel: 'ui', status: 'sent' }] },
    { id: 11, title: 'Task completed', category: 'task', read: false, link: 'https://outside.test/' },
    ...Array.from({ length: 22 }, (_, index) => ({ id: 15 + index, title: 'Earlier notice ' + index, category: 'system', read: true })),
  ].map((n) => ({ ...n, created_at: new Date().toISOString() })),
});

export const routes = {
  'GET /notifications/unread-count': ({ state }) => ({
    count: state.noticeHistory.filter((n) => !n.read).length,
    attention: 1,
    waiting: 1,
  }),
  'GET /notifications/waiting': ({ state }) => ({ data: state.noticeHistory.filter((n) => n.waiting) }),
  'GET /notifications': ({ state, query }) => {
    const limit = Number(query.limit || 50),
      offset = Number(query.offset || 0);
    const all = state.noticeHistory.filter(
      (n) =>
        (!query.category || n.category === query.category) &&
        (query.unread !== 'true' || !n.read) &&
        (!query.channel || n.deliveries?.some((d) => d.channel === query.channel)) &&
        (!query.delivery_status || n.deliveries?.some((d) => d.status === query.delivery_status)),
    );
    const data = all.slice(offset, offset + limit);
    return { data, notifications: data, page: { limit, offset, total: all.length } };
  },
  'PATCH /notifications/:id/read': ({ state, params }) => {
    const row = state.noticeHistory.find((n) => String(n.id) === params.id);
    if (!row || state.missingNotice) throw refuse(404, 'NOT_FOUND', 'Notification not found');
    row.read = true;
    return { data: row };
  },
  'POST /notifications/read-all': ({ state, body }) => {
    let updated = 0;
    for (const n of state.noticeHistory)
      if (!n.read && !n.waiting && (!body.category || n.category === body.category)) {
        n.read = true;
        updated++;
      }
    return { success: true, updated };
  },
};
