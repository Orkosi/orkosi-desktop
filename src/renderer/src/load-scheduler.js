/**
 * load-scheduler.js — the order in which the files of the view of all changes are read: a few at a time, what is on
 * screen first, and nothing that was scrolled past before its turn came.
 *
 * Adapted from Orca (https://github.com/stablyai/orca: src/renderer/src/components/editor/combined-diff/
 * load-sections/combined-diff-load-scheduler.ts and combined-diff-on-demand-load.ts).
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

/** Orca waits for a click above 10,000 changed lines; here a file is folded sooner, so the ones after it stay near. */
export const MAX_AUTOMATIC_CHANGED_LINES = 2000;

export function startsFolded({ added, removed }) {
  return (added ?? 0) + (removed ?? 0) > MAX_AUTOMATIC_CHANGED_LINES;
}

/**
 * @param {{ load: (key: string) => Promise<void>, rendered?: () => ReadonlySet<string>,
 *   schedule?: (callback: () => void) => void, maxConcurrent?: number }} opts `rendered`: what is on screen now
 */
export function createLoadScheduler({ load, rendered, schedule = (callback) => queueMicrotask(callback), maxConcurrent = 3 }) {
  const pending = new Map();
  const pendingViewportOnly = new Set();
  const queued = new Set();
  let active = 0;
  let disposed = false;
  let version = 0;
  let order = 0;

  const isRendered = (key) => rendered?.().has(key) ?? true;

  const prunePending = () => {
    for (const key of pendingViewportOnly) {
      if (!isRendered(key)) {
        pending.delete(key);
        pendingViewportOnly.delete(key);
        queued.delete(key);
      }
    }
  };

  const drain = (drainVersion) => {
    if (disposed || drainVersion !== version) return;
    prunePending();
    while (active < maxConcurrent) {
      let nextKey = pending.keys().next().value;
      let nextOrder = Infinity;
      for (const key of rendered?.() ?? []) {
        const request = pending.get(key);
        if (request && request.order < nextOrder) {
          nextKey = key;
          nextOrder = request.order;
        }
      }
      if (nextKey === undefined) return;
      pending.delete(nextKey);
      pendingViewportOnly.delete(nextKey);

      active += 1;
      void load(nextKey).finally(() => {
        queued.delete(nextKey);
        if (disposed || drainVersion !== version) return;
        active = Math.max(0, active - 1);
        schedule(() => drain(drainVersion));
      });
    }
  };

  const enqueue = (key, { viewportOnly = false } = {}) => {
    if (disposed) return;
    prunePending();
    if (queued.has(key)) {
      // An explicit request keeps a queued viewport request alive after scrolling away.
      const request = pending.get(key);
      if (!viewportOnly && request) {
        request.viewportOnly = false;
        pendingViewportOnly.delete(key);
      }
      return;
    }
    if (viewportOnly && !isRendered(key)) return;
    queued.add(key);
    pending.set(key, { viewportOnly, order: order++ });
    if (viewportOnly) pendingViewportOnly.add(key);
    const requestVersion = version;
    schedule(() => drain(requestVersion));
  };

  return {
    request(key, options) {
      enqueue(key, options);
    },
    /** The same for a file that changed: asked again even when an earlier request of it is still under way. */
    rerequest(key, options) {
      if (disposed) return;
      const retained = pending.get(key)?.viewportOnly === false;
      queued.delete(key);
      pending.delete(key);
      pendingViewportOnly.delete(key);
      enqueue(key, retained ? { viewportOnly: false } : options);
    },
    reset() {
      disposed = false;
      version += 1;
      pending.clear();
      pendingViewportOnly.clear();
      queued.clear();
      active = 0;
      order = 0;
    },
    dispose() {
      disposed = true;
      pending.clear();
      pendingViewportOnly.clear();
      queued.clear();
    },
  };
}
