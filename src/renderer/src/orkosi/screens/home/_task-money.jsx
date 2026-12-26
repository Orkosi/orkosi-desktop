import { creditCount, chargedCredits, exactCredits } from '../../../usage-evidence.mjs';
/**
 * _task-money.jsx — what a task costs: the estimate, what it used, what was charged, and the most it may spend,
 * which the person can change.
 *
 *   GET /api/tasks/:id/credits                                { data: { charging_words, estimated, live, budget, charged } }
 *   PUT /api/customer/tasks/:id/budget { max_credits, resume? }   the most it may spend (resume: it had stopped there)
 *   PUT /api/customer/tasks/:id/attempts { max_attempts }     how often it may try before it stops and asks
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Facts, Field, Load, Meter, Modal, Panel, useAct } from '../../kit.jsx';
import { creditsFigure, quoteWords } from './_words.js';

export function TaskMoney({ task, credits, canEdit, onChanged }) {
  const [asking, setAsking] = useState(false);
  return (
    <Panel
      title="Cost"
      actions={
        canEdit &&
        itemOf(credits.data)?.budget?.editable && (
          <button type="button" className="btn btn-sm" onClick={() => setAsking(true)}>
            Change the limit
          </button>
        )
      }
    >
      <Load state={credits}>
        {(body) => {
          const c = itemOf(body) || {};
          const budget = c.budget || {};
          const spent = creditCount(budget.spent_credits ?? c.live?.credits);
          const ceiling = creditCount(budget.max_credits);
          const known = exactCredits;
          return (
            <>
              <Facts
                items={[
                  ['Estimate', quoteWords(c.estimated)],
                  ['Used so far', known(spent)],
                  ['Charged', c.counting ? 'Pending' : (known(chargedCredits(c)) ?? 'Unavailable')],
                  ['Given back', c.charged?.refunded > 0 ? known(c.charged.refunded) : null],
                  ['It may spend up to', known(budget.max_credits)],
                ]}
              />
              {ceiling > 0 && spent !== null && (
                <Meter label="Task credits used" valueText={known(spent) + ' of ' + known(budget.max_credits)} value={spent} of={ceiling} />
              )}
              {budget.paused_at_budget && <p className="is-warn">It stopped at its limit. Raise the limit to let it go on.</p>}
              {c.charging_words && <p className="muted">{c.charging_words}</p>}
              {asking && (
                <Limit
                  task={task}
                  budget={budget}
                  onClose={() => setAsking(false)}
                  onSaved={() => {
                    setAsking(false);
                    onChanged();
                  }}
                />
              )}
            </>
          );
        }}
      </Load>
    </Panel>
  );
}

function Limit({ task, budget, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [max, setMax] = useState(String(budget.max_credits ?? ''));
  const [tries, setTries] = useState(String(task.max_attempts ?? ''));
  const n = Number(max);
  const save = async () => {
    const ok = await run(async () => {
      if (n !== Number(budget.max_credits)) {
        await api.put(`/customer/tasks/${task.id}/budget`, { max_credits: n, ...(budget.paused_at_budget && { resume: true }) });
      }
      if (tries && Number(tries) !== Number(task.max_attempts)) {
        await api.put(`/customer/tasks/${task.id}/attempts`, { max_attempts: Number(tries) });
      }
    }, 'The limit is saved.');
    if (ok) onSaved();
  };
  return (
    <Modal
      title="How much it may spend"
      hint={budget.stops_at || 'The work pauses when it reaches this limit.'}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!Number.isInteger(n) || n <= 0}
      yes={budget.paused_at_budget ? 'Save and go on' : 'Save'}
    >
      <Field
        label="Most credits"
        hint={
          budget.ceiling_credits
            ? `From ${Number(budget.floor_credits || 1).toLocaleString()} to ${creditsFigure(budget.ceiling_credits)}.`
            : 'One credit is one US cent.'
        }
      >
        <input className="input" type="number" min={1} autoFocus value={max} onChange={(e) => setMax(e.target.value)} />
      </Field>
      <Field label="Most attempts" hint="How often it may try before it stops and asks you. Empty: the usual number.">
        <input className="input" type="number" min={1} value={tries} onChange={(e) => setTries(e.target.value)} />
      </Field>
    </Modal>
  );
}
