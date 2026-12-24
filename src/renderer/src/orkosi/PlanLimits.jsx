/**
 * PlanLimits.jsx — every limit of the plan in force with what is used, from the one limits answer
 * (GET /billing/plan-limits, use-plan-limits.js): on Billing › Plan for every plan, and on the Overview of a free
 * workspace (`onlyFree`). A row that is reached says so and opens the wall of its limit. Nothing is drawn when the
 * server has no such answer. Labels, figures, words and the plan's name are the server's.
 */
import { Badge, Icon, Meter, Panel, fmt } from './kit.jsx';
import { useOrkosi } from './context.js';
import { isFree, limitRows } from './plan-limits.js';
import { usePlanLimits } from './use-plan-limits.js';

/** @param {{ onlyFree?: boolean }} props */
export function PlanLimits({ onlyFree = false }) {
  const { openWall } = useOrkosi();
  const { answer } = usePlanLimits();
  if (!answer || (onlyFree && !isFree(answer))) return null;
  const rows = limitRows(answer);
  if (!rows.length) return null;
  const lift = answer.plan.lifted_by?.name;
  const hint = isFree(answer)
    ? [`You are on the ${answer.plan.name} plan.`, lift ? `The ${lift} plan lifts these limits.` : ''].filter(Boolean).join(' ')
    : `What the ${answer.plan.name} plan has, and what is used.`;
  return (
    <Panel title="What your plan has" hint={hint} label="What your plan has">
      <div
        className="ok-limits"
        data-testid="plan-limits"
        data-plan={answer.plan.slug || undefined}
        data-free={isFree(answer) || undefined}
      >
        {rows.map((r) => (
          <div key={r.key} className="ok-limit" data-testid={`limit-${r.key}`} data-reached={r.reached || undefined}>
            <div className="ok-limit-head">
              <span className="ok-limit-label">{r.label}</span>
              <span className="ok-limit-words">
                {r.reached && <Badge tone="bad">Reached</Badge>}
                <strong className={r.tone ? `is-${r.tone}` : ''}>{r.words}</strong>
              </span>
            </div>
            {r.share !== null && <Meter value={r.share} of={1} tone={r.tone || undefined} />}
            {(r.resetsAt || r.wall) && (
              <div className="ok-limit-foot muted">
                {r.resetsAt && fmt.time(r.resetsAt) && <span>Starts again {fmt.time(r.resetsAt)}</span>}
                {r.wall && (
                  <button type="button" className="btn btn-sm" onClick={() => openWall?.(r.limit)}>
                    <Icon name="lock-keyhole" size={12} /> What to do
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
