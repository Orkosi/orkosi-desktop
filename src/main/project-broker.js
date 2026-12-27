'use strict';

// Capability for an already materialized, trusted snapshot. No host paths,
// process launch, arbitrary methods, service handles or inherited context.
// The caller owns import and review of the proposed changes. Never evaluate
// worker code in this process or use this as a provider sandbox.
function projectBroker(entries) {
  const files = new Map();
  const changes = new Map();
  const deny = () => {
    throw new Error('Project access refused.');
  };
  const valid = (value) => typeof value === 'string' && value.length <= 1000000 && value.isWellFormed();
  for (const { path, text, kind } of entries) {
    if (
      kind !== 'file' ||
      !valid(text) ||
      typeof path !== 'string' ||
      path.length > 512 ||
      path.split('/').some((part) => !/^[a-z0-9_-][a-z0-9_.-]*$/i.test(part) || part.endsWith('.')) ||
      files.has(path)
    )
      deny();
    files.set(path, text);
  }
  let generation = 0;
  let revision = 0;
  function open() {
    const current = ++generation;
    return (request) => {
      if (current !== generation || !request || typeof request !== 'object') deny();
      const { op, path, base, text } = request;
      if (!files.has(path)) deny();
      if (op === 'read') return { text: files.get(path), revision };
      if (op !== 'replace' || base !== revision || !valid(text)) deny();
      files.set(path, text);
      changes.set(path, text);
      return { revision: ++revision };
    };
  }
  return {
    open,
    close() {
      generation++;
    },
    changes: () => Array.from(changes, ([path, text]) => ({ path, text })),
  };
}
module.exports = { projectBroker };
