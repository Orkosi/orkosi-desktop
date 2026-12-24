/**
 * use-plan-limits.js — the limits answer for the screens: one store (plan-limits-store.js) over
 * GET /billing/plan-limits, and the hook that follows it.
 *
 *   const { answer, reload } = usePlanLimits();   // null while the server has no such answer: draw nothing of it
 *   bumpPlanLimits();                              // after a task, a connection, a new product: read again
 *   resetPlanLimits();                             // another person, workspace or stage
 */
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { LIMITS_PATH } from './plan-limits.js';
import { createPlanLimitsStore } from './plan-limits-store.js';

const store = createPlanLimitsStore(() => api.get(LIMITS_PATH));

export const readPlanLimits = (opts) => store.load(opts);
export const bumpPlanLimits = () => store.bump();
export const resetPlanLimits = () => store.reset();

/** @returns {{ answer: ReturnType<typeof import('./plan-limits.js').limitsAnswer>|null, reload: () => Promise<unknown> }} */
export function usePlanLimits() {
  const [state, setState] = useState(store.get);
  useEffect(() => {
    const off = store.listen(setState);
    setState(store.get());
    if (store.get().answer === undefined) store.load();
    return off;
  }, []);
  return { answer: state.answer ?? null, reload: () => store.load({ force: true }) };
}
