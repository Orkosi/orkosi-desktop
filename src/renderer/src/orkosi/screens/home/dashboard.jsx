/**
 * Home › Overview — the product in front at a glance: how it is doing in one sentence, what waits for the person, its
 * goal and its mission, what to do and to build next, what is being built, what is connected, and every door.
 *
 *   GET  /api/customer-apps/:appId/greeting | /overview | /launch-readiness | /journey | /mission
 *   GET  /api/customer/tasks/needs-you             what waits for the person, across the workspace
 *   GET  /api/tasks?product=<slug>                 the latest tasks, with the counts by state (`meta.counts`)
 *   GET  /api/credits/balance
 *   GET  /api/billing/plan-limits                  every limit of a free plan with its use (PlanLimits.jsx)
 *   GET  /api/customer-apps/:appId/pending-changes, POST /api/apps/:appId/pending-changes/:number/apply | /dismiss
 *   (the goal: _goal.jsx; the next steps and tasks: _next.jsx; the widgets the person picks, the website's Home ›
 *   Widgets page, as the last section: _widgets-section.jsx)
 */
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Empty, Icon, Load, Out, Page, Panel, Rows, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { useApp } from './_app.jsx';
import { DOORS, LINKS } from './_doors.js';
import { Goal } from './_goal.jsx';
import { MISSION_WORDS } from './_mission.js';
import { NextSteps, NextTasks } from './_next.jsx';
import { Lines } from './_parts.jsx';
import { creditsFigure, money, stateOf } from './_words.js';
import { Notices, SiteDoors, StatusWord, useInsights } from './r2-home-notices.jsx';
import { SetupStrip } from './r2-home-strip.jsx';
import { Tiles } from './r2-home-widgets.jsx';
import { WidgetsSection } from './_widgets-section.jsx';
import { PlanLimits } from '../../PlanLimits.jsx';

/** What stopped the pipeline, by the kind the server names. */
const STUCK = {
  deploy_failed: 'Deploy failed',
  attempt_cap: 'Build stopped after repeated failures',
  review_loop_exit: 'Review could not finish',
  provisioning_error: 'Setup hit an error',
};

export default function Overview() {
  const { product, go, role } = useOrkosi();
  const app = useApp();
  const none = { skip: !app.base };
  const minute = { every: 60000, live: 'task' };
  const tasks = useLoad(() => api.get('/tasks', { product: product.slug, limit: 30 }), [product.slug], minute);
  const needs = useLoad(() => api.get('/customer/tasks/needs-you'), [product.slug], minute);
  const balance = useLoad(() => api.get('/credits/balance'), [], { live: 'credit' });
  const greeting = useLoad(() => api.get(`${app.base}/greeting`), [app.base], none);
  const overview = useLoad(() => api.get(`${app.base}/overview`), [app.base], none);
  const health = useLoad(() => api.get(`${app.base}/launch-readiness`), [app.base], none);
  const insights = useInsights(app.base);

  const works = role !== 'viewer';
  const waiting = listOf(needs.data).filter((n) => !n.product_slug || n.product_slug === product.slug);
  const board = tasks.data?.meta?.counts?.board || {};
  const seen = itemOf(overview.data) || {};
  const site = seen.live_url || seen.site_url;
  const checks = itemOf(health.data);
  const healthy = checks?.ran_count > 0 ? Math.round((checks.pass_count / checks.ran_count) * 100) : null;
  const credits = itemOf(balance.data)?.credits;
  const failure = seen.pipeline_failure;
  // (the health of a site that is not online, or that nobody checked yet, is a word, never a percent nobody measured)
  const healthTile =
    healthy !== null
      ? {
          value: `${healthy}%`,
          hint: `${checks.pass_count} of ${checks.ran_count} checks pass`,
          tone: healthy < 50 ? 'bad' : healthy < 90 ? 'warn' : 'ok',
        }
      : seen.has_site === false || (overview.data && !site)
        ? { value: 'Not online yet', hint: 'The checks run once the site is online' }
        : { value: 'Not checked yet', hint: 'Open the checks to run them' };
  return (
    <Page
      title={product.name}
      hint={itemOf(greeting.data)?.summary || product.tagline || product.description || ''}
      actions={
        <>
          <StatusWord insights={insights} />
          <SiteDoors insights={insights} fallback={site} />
          {works && (
            <button type="button" className="btn btn-primary" onClick={() => go('tasks', { new: true })}>
              <Icon name="plus" /> New task
            </button>
          )}
        </>
      }
    >
      {app.base && <Notices insights={insights} />}
      <Tiles
        items={[
          {
            label: 'Waits for you',
            value: fmt.num(waiting.length),
            tone: waiting.length ? 'warn' : undefined,
            page: 'tasks',
            params: { state: 'needs_you' },
          },
          {
            label: 'Being built',
            value: tasks.data ? fmt.num(board.running ?? 0) : 'Not counted yet',
            page: 'tasks',
            params: { state: 'running' },
          },
          { label: 'Done', value: tasks.data ? fmt.num(board.done ?? 0) : 'Not counted yet', page: 'tasks', params: { state: 'done' } },
          app.base &&
            health.data !== undefined && { label: 'Product health', ...healthTile, page: 'launch-readiness', testId: 'r2-health' },
          credits !== undefined && { label: 'Credits', value: fmt.num(credits), hint: `${money(credits)} · ${credits > 0 ? 'Buy more any time' : 'Add credits to run the next task'}`, tone: credits > 0 ? undefined : 'warn', page: 'credits' }, // prettier-ignore
        ]}
      />
      {app.base && <SetupStrip base={app.base} />}
      {/* a free workspace sees every limit of its plan on the first screen (GET /billing/plan-limits); a paid one nothing here */}
      <PlanLimits onlyFree />

      {failure?.kind && (
        <div className="hm-note is-bad" role="status">
          <strong>
            {STUCK[failure.kind] || 'Pipeline stopped'} {fmt.ago(failure.since)}: we are fixing it
          </strong>
          <p>
            {failure.title
              ? `"${failure.title}" is waiting on the fix. Nothing is running for it until then.`
              : 'Nothing is running for this product until the fix lands.'}
          </p>
          <button
            type="button"
            className="btn btn-sm hm-start"
            onClick={() => (failure.task_id ? go('tasks', { task: Number(failure.task_id) }) : go('pipeline'))}
          >
            {failure.task_id ? 'See the task' : 'See the pipeline'}
          </button>
        </div>
      )}
      <Columns wide>
        <div className="ok-stack">
          {waiting.length > 0 && (
            <Panel title="Waits for you" flush>
              <Rows
                items={waiting.slice(0, 6).map((n) => ({
                  id: n.id,
                  icon: 'message-circle-question-mark',
                  title: n.title,
                  sub: n.line || n.question,
                  right: <Badge tone="warn">{fmt.words(n.waits_for || 'your answer')}</Badge>,
                }))}
                onOpen={(n) => go('tasks', { task: Number(n.id) })}
              />
            </Panel>
          )}
          {app.base && <Changes appId={app.id} base={app.base} canEdit={works} />}
          {app.base && <Goal base={app.base} canEdit={works} />}
          {app.base && <NextSteps base={app.base} canEdit={works} />}
          {app.base && <NextTasks base={app.base} canEdit={works} most={4} />}
          <Panel
            title="Latest tasks"
            flush
            actions={
              <button type="button" className="btn btn-sm" onClick={() => go('tasks')}>
                All tasks
              </button>
            }
          >
            <Load
              state={tasks}
              isEmpty={(body) => listOf(body, 'tasks').length === 0}
              empty={
                <Empty icon="list-todo" title="No task yet">
                  Say what you want built or changed and Orkosi starts on it.
                </Empty>
              }
            >
              {(body) => (
                <Rows
                  items={listOf(body, 'tasks')
                    .slice(0, 8)
                    .map((t) => ({
                      id: t.id,
                      title: t.title,
                      sub: `#${t.id} · ${fmt.ago(t.updated_at || t.created_at)}`,
                      right: <Badge tone={stateOf(t).tone}>{stateOf(t).label}</Badge>,
                    }))}
                  onOpen={(t) => go('tasks', { task: Number(t.id) })}
                />
              )}
            </Load>
          </Panel>
        </div>
        <div className="ok-stack">
          {app.base && <Mission base={app.base} />}
          {app.base && <Connected base={app.base} />}
          {DOORS.map((group) => (
            <Panel key={group.title} title={group.title} flush>
              <Rows
                items={group.doors.map(([page, icon, label, hint]) => ({
                  id: page,
                  icon,
                  title: label,
                  sub: hint,
                  right: <Icon name="chevron-right" size={12} />,
                }))}
                onOpen={(d) => go(d.id)}
              />
            </Panel>
          ))}
        </div>
      </Columns>
      {app.base && <WidgetsSection base={app.base} />}
    </Page>
  );
}

/** The mission in one line: what it works towards and what it used, or the way to give the product one. */
function Mission({ base }) {
  const { go } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/mission`), [base]);
  const view = itemOf(read.data);
  if (!view) return null;
  const m = view.has_mission ? view.mission : null;
  const [word, tone] = MISSION_WORDS[m?.state] || [];
  return (
    <Panel
      title="Mission"
      actions={
        <>
          {word && <Badge tone={tone}>{word}</Badge>}
          <button type="button" className="btn btn-sm" onClick={() => go('mission')}>
            {m ? 'Open' : 'Start one'}
          </button>
        </>
      }
    >
      {m ? (
        <>
          <p className="hm-clamp">{m.aim}</p>
          <p className="muted hm-small">
            {money(m.spent_credits)} of {money(m.allowance_credits)} used ({creditsFigure(m.spent_credits)})
          </p>
        </>
      ) : (
        <p className="muted">Say what this product should achieve and how much it may spend, and Orkosi works towards it on its own.</p>
      )}
    </Panel>
  );
}

/** The first connections of a product: what is tied in, and the page where the others are. */
function Connected({ base }) {
  const { go } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/journey`), [base]);
  const features = itemOf(read.data)?.features?.features || [];
  const done = (link) => Boolean(features.find((f) => f.id === link.feature)?.steps?.find((s) => s.id === link.step)?.done);
  if (!features.length) return null;
  const items = LINKS.filter((link) => features.some((f) => f.id === link.feature));
  const left = items.filter((link) => !done(link)).length;
  return (
    <Panel title="Connections" hint={left ? `${left} left to connect` : 'Everything is connected'} flush>
      <Rows
        items={items.map((link) => ({
          id: `${link.feature}-${link.step}`,
          page: link.page,
          icon: link.icon,
          title: link.label,
          sub: link.hint,
          right: done(link) ? <Badge tone="ok">Connected</Badge> : <span className="hm-go">{link.todo || 'Connect'}</span>,
        }))}
        onOpen={(link) => go(link.page)}
      />
    </Panel>
  );
}

/** Changes that are ready and go in only with the person's yes. */
function Changes({ appId, base, canEdit }) {
  const read = useLoad(() => api.get(`${base}/pending-changes`), [base]);
  const { run, busy } = useAct();
  const { toast } = useOrkosi();
  const [confirm, asking] = useConfirm();
  const list = listOf(read.data);
  if (!list.length) return null;
  const decide = async (change, act) => {
    const apply = act === 'apply';
    const yes = await confirm({
      title: apply ? 'Apply this change?' : 'Dismiss this change?',
      body: apply ? `"${change.title}" goes into the product.` : `"${change.title}" is closed and does not go in.`,
      yes: apply ? 'Apply' : 'Dismiss',
      danger: !apply,
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`/apps/${appId}/pending-changes/${change.number}/${act}`)));
    if (!out) return;
    // (decided before this press: the server says what became of it)
    toast(out.already && out.message ? out.message : apply ? 'The change is applied.' : 'The change is dismissed.', 'ok');
    read.reload(true);
  };
  return (
    <Panel title="Changes waiting for you" flush>
      {asking}
      <Lines
        items={list.map((c) => ({
          id: c.number,
          title: c.title,
          sub: c.can_apply ? c.summary : c.reason || c.summary,
          right: canEdit && (
            <>
              {/^https?:/.test(c.preview_url || '') && <Out href={c.preview_url}>Preview</Out>}
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => decide(c, 'dismiss')}>
                Dismiss
              </button>
              <button type="button" className="btn btn-sm btn-primary" disabled={busy || !c.can_apply} onClick={() => decide(c, 'apply')}>
                Apply
              </button>
            </>
          ),
        }))}
      />
    </Panel>
  );
}
