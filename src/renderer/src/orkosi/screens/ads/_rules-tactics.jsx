/**
 * _rules-tactics.jsx — the ready-made rules (GET /ads/rules/tactics): each one says what it does and the numbers of
 * the workspace it was worked out from; one that cannot be worked out yet says what is missing instead of offering a
 * guess. Choosing one saves nothing: it opens the rule form filled in, to be read and confirmed like any other.
 */
import { itemOf } from '../../api.js';
import { Badge, Icon, Load, Panel, Skeleton, fmt } from '../../kit.jsx';
import { TACTIC_GROUPS, TACTIC_USE_LABELS, tacticUse, tacticsIntro } from './_rules-model.js';

function TacticRow({ tactic, onUse }) {
  const use = tacticUse(tactic);
  return (
    <li data-tactic={tactic.key}>
      <div className="adb-rows-words">
        <span className="ad-inline">
          <strong>{tactic.title}</strong>
          {use && <Badge tone={use === 'on' ? 'ok' : 'muted'}>{TACTIC_USE_LABELS[use]}</Badge>}
          {!tactic.available && <Badge tone="muted">Not ready yet</Badge>}
        </span>
        <p>{tactic.what}</p>
        <span className="muted">{tactic.available ? tactic.basis : tactic.unavailable?.message}</span>
      </div>
      {tactic.available && (
        <div className="adb-rows-side">
          <button type="button" className="btn btn-sm" aria-label={`Use this rule: ${tactic.title}`} onClick={() => onUse(tactic)}>
            <Icon name="zap" /> Use this rule
          </button>
        </div>
      )}
    </li>
  );
}

export default function RuleTactics({ state, onUse }) {
  const data = (state.data && itemOf(state.data)) || {};
  const tactics = data.tactics || [];
  const groups = TACTIC_GROUPS.map((g) => ({ ...g, rows: tactics.filter((t) => t.group === g.id) })).filter((g) => g.rows.length);
  const loose = tactics.filter((t) => !TACTIC_GROUPS.some((g) => g.id === t.group));
  if (loose.length) groups.push({ id: 'more', title: 'More', rows: loose });
  return (
    <Panel
      title="Ready-made rules"
      hint={`${tacticsIntro(data.baseline, fmt.money)} Each one opens filled in and stays off until you have read and confirmed it.`}
      flush
    >
      <Load state={state} skeleton={<Skeleton rows={2} cols={2} />}>
        {() =>
          groups.length ? (
            groups.map((g) => (
              <div key={g.id}>
                <h4 className="adb-group-title">{g.title}</h4>
                <ul className="adb-rows">
                  {g.rows.map((t) => (
                    <TacticRow key={t.key} tactic={t} onUse={onUse} />
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p className="ok-none">No ready-made rule can be offered right now. Build your own with New rule.</p>
          )
        }
      </Load>
    </Panel>
  );
}
