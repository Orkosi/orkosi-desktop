/** A notification can name a task in this workspace, or another page of the signed-in Orkosi site.
 * Arbitrary links / protocols from notification content must never reach the system browser. */
export function notificationTarget(link, origin, product) {
  if (typeof link !== 'string' || !link.trim()) return null;
  try {
    const url = new URL(link.trim(), origin);
    if (url.origin !== new URL(origin).origin || url.username || url.password || !/^\/app(?:\/|$)/.test(url.pathname)) return null;
    const match = /^\/app\/(?:([^/]+)\/)?tasks\/(\d+)\/?$/.exec(url.pathname);
    if (
      match &&
      product &&
      (!match[1] || match[1] === String(product.appId)) &&
      Number.isSafeInteger(Number(match[2])) &&
      !url.search &&
      !url.hash
    )
      return { task: Number(match[2]) };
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
