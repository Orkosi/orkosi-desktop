/**
 * _rules.jsx — the rules that watch the campaigns and act on their own (pause, raise or lower a budget, tell).
 *
 * The one thing this panel must make a person do is switch a rule on knowing exactly what it will do. So every rule
 * shows its sentence (written by the server), a rule is only ever switched on through the confirm step with that
 * sentence sent back word for word, "Check now" tries it without changing anything, and the history says what it
 * did and why it held back. Under the list, the ready-made rules open the same form filled in from the workspace's
 * own numbers.
 *
 *   GET    /api/marketing/ads/rules | rules/options | rules/tactics?product | rules/:id
 *   POST   /api/marketing/ads/rules | rules/preview       PATCH /api/marketing/ads/rules/:id   DELETE …/rules/:id
 *   POST   /api/marketing/ads/rules/:id/enable  `{ confirm_summary }`     POST …/disable
 *   POST   /api/marketing/ads/rules/:id/dry-run          GET /api/marketing/ads/rules/:id/runs
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Panel, Skeleton, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { RowButton } from './_parts.jsx';
import RuleForm from './_rules-form.jsx';
import RuleTactics from './_rules-tactics.jsx';
import {
  BUDGET_ACTIONS,
  DEFAULT_LIMITS,
  STATE_LABELS,
  STATE_TONES,
  controlledNetworks,
  describeDryRun,
  describeRun,
  hoursAsSpan,
  lastCheckFailed,
  notifyOnlyNetworks,
  rowFootnote,
  ruleState,
} from './_rules-model.js';

/** The one place a rule is switched on: its sentence, sent back word for word. */
function Confirm({ rule, limits, onClose, onEnabled }) {
  const [current, setCurrent] = useState(rule);
  const { toast } = useOrkosi();
  const [busy, setBusy] = useState(false);
  const movesMoney = BUDGET_ACTIONS.includes(current.action) || ['pause', 'resume'].includes(current.action);
  const enable = async () => {
    setBusy(true);
    try {
      await api.post(`/marketing/ads/rules/${current.id}/enable`, { confirm_summary: current.summary });
      toast('The rule is on.', 'ok');
      onEnabled();
    } catch (err) {
      toast(err.message);
      // (the rule reads differently by now: show the sentence that would really run)
      if (err.status === 409) {
        const fresh = itemOf(await api.get(`/marketing/ads/rules/${current.id}`).catch(() => null));
        if (fresh) setCurrent(fresh);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Switch on "${current.name}"?`}
      hint="Read the rule once more. This is exactly what Orkosi will do."
      onClose={onClose}
      onSubmit={enable}
      yes="Switch it on"
      busy={busy}
    >
      <p className="adb-sentence">
        <strong>{current.summary}</strong>
      </p>
      <ul className="ad-notes">
        <li>It acts on its own, without asking you again.</li>
        <li>The first check comes within {limits.check_every_minutes} minutes of switching on.</li>
        <li>The rule waits when the numbers of a campaign are older than {limits.stale_after_minutes} minutes or missing.</li>
        {movesMoney && <li>The change is made on the ad network right away.</li>}
        {current.action === 'resume' && <li>A restarted campaign spends its daily budget again from the moment it is restarted.</li>}
        <li>Every time the rule acts, you get a notification and a line in its history.</li>
      </ul>
    </Modal>
  );
}

/** What the rule would do now, campaign by campaign; nothing is changed. */
function CheckNow({ rule, onClose }) {
  const read = useLoad(() => api.post(`/marketing/ads/rules/${rule.id}/dry-run`, {}), [rule.id]);
  return (
    <Modal title={`Check now: ${rule.name}`} hint={rule.summary} onClose={onClose} wide>
      <Load state={read} skeleton={<Skeleton rows={2} cols={2} />}>
        {(body) => {
          const out = itemOf(body) || body;
          const rows = out.results || [];
          const acts = Number(out.would_act) || 0;
          return (
            <div className="ok-stack">
              <p className="muted">
                {acts ? `It would act on ${acts} ${acts === 1 ? 'campaign' : 'campaigns'}.` : 'It would do nothing right now.'} Nothing was
                changed; this is what would happen at the next check.
              </p>
              {rows.length ? (
                <ul className="adb-rows">
                  {rows.map((r, n) => {
                    const said = describeDryRun(r, fmt.money);
                    return (
                      <li key={r.campaign_id ?? n}>
                        <div className="adb-rows-words">
                          <span className="ad-inline">
                            <strong>{r.campaign_name || 'A campaign'}</strong>
                            <Badge tone={said.acts ? 'warn' : 'muted'}>{said.title}</Badge>
                          </span>
                          <span className="muted">{said.detail}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="ok-none muted">No campaign for this rule to look at yet.</p>
              )}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

/** What the rule did, newest first. */
function History({ rule, onClose }) {
  const read = useLoad(() => api.get(`/marketing/ads/rules/${rule.id}/runs`, { limit: 50 }), [rule.id]);
  return (
    <Modal title={`History of ${rule.name}`} hint={rule.summary} onClose={onClose} wide>
      <Load state={read} skeleton={<Skeleton rows={3} cols={2} />}>
        {(body) => {
          const rows = listOf(body);
          if (!rows.length)
            return <p className="ok-none muted">It has done nothing yet. Every time it acts or holds back, a line appears here.</p>;
          return (
            <ul className="adb-rows">
              {rows.map((r) => {
                const said = describeRun(r, fmt.money);
                return (
                  <li key={r.id}>
                    <div className="adb-rows-words">
                      <span className="ad-inline">
                        <strong>{r.campaign_name || 'A campaign'}</strong>
                        <Badge tone={said.tone}>{said.title}</Badge>
                      </span>
                      <span className="muted">{said.detail}</span>
                    </div>
                    <div className="adb-rows-side muted">{fmt.ago(r.created_at)}</div>
                  </li>
                );
              })}
            </ul>
          );
        }}
      </Load>
    </Modal>
  );
}

function RuleRow({ rule, busy, onToggle, onCheck, onHistory, onEdit, onDelete }) {
  const state = ruleState(rule);
  return (
    <li data-rule={rule.id}>
      <div className="adb-rows-words">
        <span className="ad-inline">
          <strong>{rule.name}</strong>
          <Badge tone={STATE_TONES[state]} status={state}>
            {STATE_LABELS[state]}
          </Badge>
          {lastCheckFailed(rule) && <Badge tone="bad">The network refused the last action</Badge>}
        </span>
        <p>{rule.summary}</p>
        <span className="muted">{rowFootnote(rule, fmt.ago)}</span>
      </div>
      <div className="adb-rows-side">
        <RowButton
          icon={state === 'on' ? 'pause' : 'play'}
          label={`Switch ${state === 'on' ? 'off' : 'on'} ${rule.name}`}
          disabled={busy}
          onClick={() => onToggle(rule)}
        />
        <button type="button" className="btn btn-sm" aria-label={`Check now ${rule.name}`} onClick={() => onCheck(rule)}>
          <Icon name="flask-conical" /> Check now
        </button>
        <RowButton icon="history" label={`History of ${rule.name}`} onClick={() => onHistory(rule)} />
        <RowButton icon="pencil" label={`Change ${rule.name}`} disabled={busy} onClick={() => onEdit(rule)} />
        <RowButton icon="trash-2" label={`Delete ${rule.name}`} disabled={busy} onClick={() => onDelete(rule)} />
      </div>
    </li>
  );
}

export default function Rules({ campaigns }) {
  const { product, toast } = useOrkosi();
  const [open, setOpen] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const rules = useLoad(() => api.get('/marketing/ads/rules', { limit: 100 }), []);
  const options = useLoad(() => api.get('/marketing/ads/rules/options'), []);
  const tactics = useLoad(() => api.get('/marketing/ads/rules/tactics', { product: product.slug }), [product.slug]);
  const opts = itemOf(options.data) || null;
  const limits = { ...DEFAULT_LIMITS, ...(opts?.limits || {}) };
  const close = () => setOpen(null);
  // (a ready-made rule says whether a rule made from it is saved or running, so it is read again with the list)
  const reload = () => {
    rules.reload(true);
    tactics.reload(true);
  };

  const toggle = async (rule) => {
    if (!rule.enabled) return setOpen({ kind: 'confirm', rule });
    if (await run(() => api.post(`/marketing/ads/rules/${rule.id}/disable`, {}), 'The rule is off.')) reload();
  };
  const remove = async (rule) => {
    if (
      !(await confirm({
        title: `Delete "${rule.name}"?`,
        body: 'It stops watching, and its history goes with it.',
        yes: 'Delete',
        danger: true,
      }))
    )
      return;
    if (await run(() => api.del(`/marketing/ads/rules/${rule.id}`), 'Rule deleted.')) reload();
  };
  const saved = (rule, needs) => {
    toast(
      !open?.rule
        ? 'The rule is kept, switched off. Read it, then switch it on.'
        : needs
          ? 'Saved. It stays off until you read its new sentence and switch it on.'
          : 'Saved.',
      'ok',
    );
    close();
    reload();
  };
  const newRule = (
    <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen({ kind: 'edit' })}>
      <Icon name="plus" /> New rule
    </button>
  );
  const readOnly = notifyOnlyNetworks(opts);
  const controlled = controlledNetworks(opts);

  return (
    <>
      {asking}
      {open?.kind === 'edit' && (
        <RuleForm
          rule={open.rule || null}
          tactic={open.tactic || null}
          campaigns={campaigns}
          options={opts}
          onClose={close}
          onSaved={saved}
        />
      )}
      {open?.kind === 'confirm' && (
        <Confirm
          rule={open.rule}
          limits={limits}
          onClose={close}
          onEnabled={() => {
            close();
            reload();
          }}
        />
      )}
      {open?.kind === 'check' && <CheckNow rule={open.rule} onClose={close} />}
      {open?.kind === 'history' && <History rule={open.rule} onClose={close} />}
      <Panel
        title="Rules"
        hint="Let Orkosi watch your campaigns and act for you: pause one that got too expensive, give more budget to one that works, or just tell you."
        flush
        actions={newRule}
      >
        <Load state={rules} skeleton={<Skeleton rows={2} cols={2} />}>
          {(body) => {
            const list = listOf(body);
            if (!list.length)
              return (
                <Empty icon="zap" title="No rule yet" action={newRule}>
                  Start from a ready-made rule below, or build your own.
                </Empty>
              );
            return (
              <ul className="adb-rows">
                {list.map((rule) => (
                  <RuleRow
                    key={rule.id}
                    rule={rule}
                    busy={busy}
                    onToggle={toggle}
                    onCheck={(r) => setOpen({ kind: 'check', rule: r })}
                    onHistory={(r) => setOpen({ kind: 'history', rule: r })}
                    onEdit={(r) => setOpen({ kind: 'edit', rule: r })}
                    onDelete={remove}
                  />
                ))}
              </ul>
            );
          }}
        </Load>
      </Panel>
      <RuleTactics state={tactics} onUse={(tactic) => setOpen({ kind: 'edit', tactic })} />
      <div className="ok-stack">
        <p className="adb-how">
          Rules are checked every {limits.check_every_minutes} minutes. A rule never acts on numbers older than {limits.stale_after_minutes}{' '}
          minutes, and never raises a budget above its own maximum, more than once a day for a campaign, past a campaign's spending limit,
          or on the Orkosi ad account. A rule only restarts a campaign that a rule paused, after it rested at least{' '}
          {hoursAsSpan(limits.min_rest_hours)} and at most once every {hoursAsSpan(limits.restart_spacing_hours)} for a campaign.
        </p>
        {options.loading && options.data === undefined ? (
          <p className="adb-how">Reading what each network allows.</p>
        ) : (
          controlled.length > 0 && (
            <p className="adb-how">
              Orkosi can pause campaigns and change daily budgets on {controlled.join(', ')}.
              {readOnly.length > 0 && ` On ${readOnly.join(', ')} a rule can only tell you.`}
            </p>
          )
        )}
      </div>
    </>
  );
}
