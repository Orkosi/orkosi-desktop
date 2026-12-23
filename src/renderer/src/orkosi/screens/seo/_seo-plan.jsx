/**
 * _seo-plan.jsx — the Plan tab of SEO: the action plan written from the latest audit as a to-do list. The summary
 * (the score, the headline, the ONE main button, the counts that jump to their part), the checklist bar ("2 of 9
 * fixes done", the order, hide done), the quick wins and the bigger fixes, each a unit to open, copy, follow and
 * tick (the ticks are the reader's own, kept on this computer per website and per audit), and the page rewrites.
 *
 *   GET /api/marketing/seo/sites/:id/action-plan   { audit_id, score, finished_at, action_plan: { summary, quick_wins, plan, page_rewrites, generated_at } }
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { Empty, Icon, Load, Meter, Panel, Skeleton, Toggle, useLoad } from '../../kit.jsx';
import { scoreTone, useSeoPrices } from './_parts.jsx';
import { PageRewrites, PlanItem, itemDomId } from './_seo-plan-item.jsx';
import { seoFirstRunGoing } from './_seo-model.js';
import { creditWords } from './_parts.jsx';
import {
  SORT_MODES,
  doneKey,
  fixBrief,
  planItems,
  planStamp,
  primaryAction,
  progressOf,
  readDone,
  sortItems,
  splitSummary,
  toggleId,
  writeDone,
} from './_seo-plan-model.js';

const PART_IDS = { quick: 'seo-plan-quick', steps: 'seo-plan-steps', rewrites: 'seo-plan-rewrites' };
const SORT_WORDS = { suggested: 'Suggested', impact: 'Impact', effort: 'Effort' };

/** The reader's checklist of one plan: which fixes are ticked, read from and saved on this computer. */
function usePlanDone(siteId, stamp) {
  const key = doneKey(siteId, stamp);
  const [state, setState] = useState(() => ({ key, ids: readDone(siteId, stamp) }));
  let ids = state.ids;
  if (state.key !== key) {
    ids = readDone(siteId, stamp);
    setState({ key, ids });
  }
  const toggle = useCallback(
    (id) => {
      const next = toggleId(ids, id);
      writeDone(siteId, stamp, next);
      setState({ key, ids: next });
    },
    [ids, siteId, stamp, key],
  );
  return { done: useMemo(() => new Set(ids), [ids]), toggle };
}

const reveal = (id) => document.getElementById(id)?.scrollIntoView?.({ behavior: 'auto', block: 'start' });

function Summary({ score, words, primary, onPrimary, counts, onJump, note }) {
  const [all, setAll] = useState(false);
  const long = words.rest.length > 220;
  const parts = [
    ['quick', counts.quick, 'Quick win', 'Quick wins'],
    ['steps', counts.steps, 'Bigger fix', 'Bigger fixes'],
    ['rewrites', counts.rewrites, 'Page rewrite', 'Page rewrites'],
  ].filter(([, count]) => count > 0);
  return (
    <div className="se-plan-head">
      {score !== null && (
        <div className={`se-score ${scoreTone(score) ? `is-${scoreTone(score)}` : ''}`}>
          <strong>{Math.round(score)}</strong>
          <span className="muted">Audit score</span>
        </div>
      )}
      <div className="se-plan-words">
        {words.headline && <p className="se-standing">{words.headline}</p>}
        {words.rest && (
          <p className={`muted se-line ${long && !all ? 'se-clamp' : ''}`}>
            {words.rest}{' '}
            {long && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAll((v) => !v)}>
                {all ? 'Show less' : 'Read the full summary'}
              </button>
            )}
          </p>
        )}
        {note && <p className="se-note">The plan&apos;s writer reported an issue ({note}). Some parts may be missing.</p>}
        <div className="se-plan-counts">
          {primary && (
            <button type="button" className="btn btn-primary" onClick={onPrimary}>
              {primary.label} <Icon name={primary.kind === 'audit' ? 'arrow-right' : 'chevron-down'} />
            </button>
          )}
          {parts.map(([part, count, one, many]) => (
            <button key={part} type="button" className="btn btn-sm se-count" onClick={() => onJump(part)}>
              <strong>{count}</strong> {count === 1 ? one : many}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ChecklistBar({ progress, sort, onSort, hideDone, onHideDone, auditPrice, onOpenAudit }) {
  return (
    <Panel label="Checklist">
      <div className="se-checkbar">
        <div className="se-checkbar-progress" role="status">
          <strong>
            {progress.done} of {progress.total} {progress.total === 1 ? 'fix' : 'fixes'} done
          </strong>
          <Meter value={progress.pct} of={100} tone={progress.done === progress.total ? 'ok' : 'info'} />
        </div>
        <div className="se-inline">
          <span className="muted se-note">Sort by</span>
          <div className="se-seg" role="group" aria-label="Sort by">
            {SORT_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                className={`btn btn-sm ${sort === mode ? 'is-on' : 'btn-ghost'}`}
                aria-pressed={sort === mode}
                onClick={() => onSort(mode)}
              >
                {SORT_WORDS[mode]}
              </button>
            ))}
          </div>
          <Toggle checked={hideDone} onChange={onHideDone} label="Hide done" />
        </div>
      </div>
      <p className="se-note">
        Ticking a fix is your own checklist, kept on this computer. It does not change your website. A new audit reads the website again and
        writes a fresh plan{auditPrice ? ` (${auditPrice})` : ''}.{' '}
        {onOpenAudit && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenAudit}>
            Go to the audit
          </button>
        )}
      </p>
    </Panel>
  );
}

function Section({
  id,
  title,
  hint,
  items,
  done,
  hideDone,
  onShowDone,
  isOpen,
  onOpenChange,
  onToggleDone,
  briefOf,
  rewrites,
  onSeeRewrites,
  onOpenTab,
}) {
  const shown = hideDone ? items.filter((it) => !done.has(it.id)) : items;
  const hidden = items.length - shown.length;
  const ticked = items.filter((it) => done.has(it.id)).length;
  return (
    <div id={id}>
      <Panel title={`${title} (${ticked} of ${items.length} done)`} hint={hint} flush>
        {shown.length > 0 && (
          <ul className="se-fixes">
            {shown.map((item) => (
              <PlanItem
                key={item.id}
                item={item}
                done={done.has(item.id)}
                open={isOpen(item.id)}
                onOpenChange={(open) => onOpenChange(item.id, open)}
                onToggleDone={() => onToggleDone(item.id)}
                brief={briefOf(item)}
                rewrites={rewrites}
                onSeeRewrites={onSeeRewrites}
                onOpenTab={onOpenTab}
              />
            ))}
          </ul>
        )}
        {hidden > 0 && (
          <p className="ok-none muted">
            {hidden} done {hidden === 1 ? 'fix is' : 'fixes are'} hidden.{' '}
            <button type="button" className="btn btn-sm btn-ghost" onClick={onShowDone}>
              Show done fixes
            </button>
          </p>
        )}
      </Panel>
    </div>
  );
}

const PlanSkeleton = () => (
  <div className="ok-stack" data-state="loading">
    <Skeleton height={140} />
    <Skeleton height={72} />
    <Skeleton rows={4} cols={2} />
  </div>
);

export default function PlanTab({ site, show }) {
  const prices = useSeoPrices(site.id);
  const firstRun = seoFirstRunGoing(site);
  const read = useLoad(
    () => api.get(`/marketing/seo/sites/${site.id}/action-plan`),
    [site.id, site.onboarding?.status || null, site.last_score],
    {
      every: firstRun ? 10000 : 0,
    },
  );
  const plan = read.data?.action_plan || null;
  const { quick, steps } = useMemo(() => planItems(plan), [plan]);
  const rewrites = useMemo(() => (Array.isArray(plan?.page_rewrites) ? plan.page_rewrites : []), [plan]);
  const hasContent = Boolean(plan && (plan.summary || quick.length || steps.length || rewrites.length));
  const stamp = planStamp(read.data);
  const { done, toggle } = usePlanDone(site.id, stamp);
  const [sort, setSort] = useState('suggested');
  const [hideDone, setHideDone] = useState(false);
  const all = useMemo(() => [...quick, ...steps], [quick, steps]);

  // which fixes are open: a plan opens on its first fix that is not ticked, the rest stay closed
  const planKey = `${site.id}|${stamp}`;
  const [opened, setOpened] = useState({ key: null, ids: new Set() });
  if (all.length && opened.key !== planKey) {
    const first = all.find((it) => !done.has(it.id));
    setOpened({ key: planKey, ids: new Set(first ? [first.id] : []) });
  }
  const setOpen = useCallback((id, open) => {
    setOpened((cur) => {
      const ids = new Set(cur.ids);
      if (open) ids.add(id);
      else ids.delete(id);
      return { ...cur, ids };
    });
  }, []);
  const toggleDone = useCallback(
    (id) => {
      if (!done.has(id)) setOpen(id, false);
      toggle(id);
    },
    [done, toggle, setOpen],
  );
  const [target, setTarget] = useState(null);
  useEffect(() => {
    if (!target) return;
    reveal(itemDomId(target));
    setTarget(null);
  }, [target]);
  const jump = (part) => reveal(PART_IDS[part]);
  const primary = primaryAction(quick, steps, done, rewrites.length);
  const onPrimary = () => {
    if (!primary) return;
    if (primary.kind === 'audit') show('audit');
    else if (primary.kind === 'rewrites') jump('rewrites');
    else {
      setOpen(primary.id, true);
      setTarget(primary.id);
    }
  };
  const briefOf = useCallback((item) => fixBrief(item, { rewrites }), [rewrites]);
  const list = {
    done,
    hideDone,
    onShowDone: () => setHideDone(false),
    isOpen: (id) => opened.ids.has(id),
    onOpenChange: setOpen,
    onToggleDone: toggleDone,
    briefOf,
    rewrites: rewrites.length,
    onSeeRewrites: () => jump('rewrites'),
    onOpenTab: show,
  };
  const score = read.data?.score;

  return (
    <Load
      state={read}
      skeleton={<PlanSkeleton />}
      isEmpty={() => !hasContent}
      empty={
        firstRun ? (
          <p className="se-banner">
            <Icon name="loader-circle" className="spin" /> Writing the action plan. It is written from the first audit and the keywords, and
            shows here when it is done.
          </p>
        ) : (
          <Empty
            icon="list-checks"
            title="No action plan yet"
            action={
              <button type="button" className="btn btn-sm" onClick={() => show('audit')}>
                Go to the audit
              </button>
            }
          >
            {plan?.error
              ? 'The last audit finished but the plan could not be written. Run a new audit to try again.'
              : 'Each finished audit writes a plan: what to do first, why it matters and how.'}
          </Empty>
        )
      }
    >
      {() => (
        <div className="ok-stack" data-state="ready">
          <Panel
            title="Action plan"
            hint={
              read.data?.finished_at
                ? `From the audit of ${new Date(read.data.finished_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.`
                : 'What to fix, in order, written for people who are not SEO experts.'
            }
            actions={
              <button type="button" className="btn btn-sm" disabled={read.loading} onClick={() => read.reload(true)}>
                <Icon name="rotate-cw" className={read.loading ? 'spin' : ''} /> Refresh plan
              </button>
            }
          >
            <Summary
              score={score !== null && score !== undefined && Number.isFinite(Number(score)) ? Number(score) : null}
              words={splitSummary(plan.summary)}
              primary={primary}
              onPrimary={onPrimary}
              counts={{ quick: quick.length, steps: steps.length, rewrites: rewrites.length }}
              onJump={jump}
              note={plan.error || null}
            />
          </Panel>
          {all.length > 0 && (
            <ChecklistBar
              progress={progressOf(all, done)}
              sort={sort}
              onSort={setSort}
              hideDone={hideDone}
              onHideDone={setHideDone}
              auditPrice={creditWords(prices.action('audit'))}
              onOpenAudit={() => show('audit')}
            />
          )}
          {quick.length > 0 && (
            <Section
              id={PART_IDS.quick}
              title="Quick wins"
              hint="Small changes with a noticeable effect. Start here."
              items={sortItems(quick, sort)}
              {...list}
            />
          )}
          {steps.length > 0 && (
            <Section
              id={PART_IDS.steps}
              title="Bigger fixes"
              hint="Bigger improvements, in the order we suggest doing them."
              items={sortItems(steps, sort)}
              {...list}
            />
          )}
          {rewrites.length > 0 && <PageRewrites id={PART_IDS.rewrites} rewrites={rewrites} onOpenTab={show} />}
        </div>
      )}
    </Load>
  );
}
