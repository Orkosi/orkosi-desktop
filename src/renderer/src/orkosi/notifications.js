/** A notification can name a task in this workspace, or another page of the signed-in Orkosi site.
 * Arbitrary links / protocols from notification content must never reach the system browser. */
export function notificationTarget(link, origin, product, allowed = () => true) {
  if (typeof link !== 'string' || !link.trim()) return null;
  try {
    const url = new URL(link.trim(), origin);
    // A task alert from the service uses /tasks/:id?need=1. Never open that shorthand outside this app.
    if (url.origin !== new URL(origin).origin || url.username || url.password) return null;
    const need = /^\/tasks\/([1-9]\d*)\/?$/.exec(url.pathname);
    if (need && product && url.search === '?need=1' && !url.hash && Number.isSafeInteger(Number(need[1])) && allowed('tasks'))
      return { task: Number(need[1]) };
    if (!/^\/app(?:\/|$)/.test(url.pathname)) return null;
    const match = /^\/app\/(?:([^/]+)\/)?(tasks\/[1-9]\d*|team|bugs|user-chats|billing)\/?$/.exec(url.pathname);
    if (match && !url.hash && (!match[1] || match[1] === String(product?.appId ?? ''))) {
      const path = match[2];
      const single = (key) => url.searchParams.size === 1 && url.searchParams.get(key);
      if (path.startsWith('tasks/') && product && (!url.search || url.search === '?need=1') && allowed('tasks')) {
        const task = Number(path.slice(6));
        if (Number.isSafeInteger(task)) return { task };
      }
      if (path === 'team' && !url.search && allowed('team')) return { page: 'team', params: {} };
      if (path === 'bugs' && product && allowed('reports')) {
        const report = single('report');
        if (!url.search) return { page: 'reports', params: {} };
        if (report && /^[1-9]\d*$/.test(report) && Number.isSafeInteger(Number(report)))
          return { page: 'reports', params: { report: Number(report) } };
      }
      if (path === 'user-chats' && product && allowed('user-chats')) {
        const chat = single('c');
        if (chat && /^[a-zA-Z0-9_-]{1,128}$/.test(chat)) return { page: 'user-chats', params: { chat } };
      }
      if (path === 'billing' && allowed('plan')) {
        const tab = single('tab');
        if (['plans', 'products', 'budgets', 'meter'].includes(tab)) return { page: 'plan', params: { tab } };
      }
    }
    return { href: url.href };
  } catch {
    return null;
  }
}

/** Pin open questions once, even when they are also entries in the paginated history. */
export function inboxRows(history, questions, pin) {
  if (!pin) return history;
  const ids = new Set(questions.map((n) => String(n.id)));
  return [...questions, ...history.filter((n) => !ids.has(String(n.id)))];
}
