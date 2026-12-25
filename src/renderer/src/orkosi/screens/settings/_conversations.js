/** Shared Orkosi history, separate from a local coding tool's transcript or a persona room. */
export function historyQuery(space, search) {
  const q = search.trim().slice(0, 200);
  return { status: 'all', limit: 100, ...(space === 'all' ? {} : { space }), ...(q ? { q } : {}) };
}

export function isAssistant(row) {
  return row?.kind === 'assistant' && !row.metadata?.persona_room && /^[a-f0-9-]{36}$/i.test(row.id);
}

export function scopeName(row, products) {
  if (row.space === 'personal') return 'Personal';
  if (!row.product_id) return 'Workspace';
  return products.find((p) => String(p.id) === String(row.product_id))?.name || 'Product';
}

export function destinations(products) {
  return [
    { name: 'Workspace', space: 'business', appId: null },
    { name: 'Personal', space: 'personal', appId: null },
    ...products.filter((p) => p.appId).map((p) => ({ name: p.name, space: 'business', appId: p.appId, productId: p.id })),
  ];
}

/**
 * The first message, not browsing or composing, starts a new conversation. Reuse it if uploading a file
 * or sending the message fails. Never post to the workspace as a fallback for an unavailable product.
 */
export function startOnce(destination, create) {
  let opened;
  return async () => {
    if (!opened) {
      opened = create({ kind: 'assistant', channel: 'in_app', fresh: true, space: destination.space, app_id: destination.appId })
        .then((row) => {
          if (!isAssistant(row) || row.space !== destination.space || String(row.product_id || '') !== String(destination.productId || ''))
            throw new Error('Could not open this conversation. Check the workspace and product before trying again.');
          return row.id;
        })
        .catch((error) => {
          opened = null;
          throw error;
        });
    }
    return opened;
  };
}
