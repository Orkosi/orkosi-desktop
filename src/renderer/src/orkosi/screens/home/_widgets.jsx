/**
 * _widgets.jsx — the widgets a person may put on Home › Widgets: what each is called, and the ones drawn from the one
 * read of the page (GET /api/customer-apps/:appId/insights). Those with a route of their own: _widgets-own.jsx.
 */
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Facts, Icon, Out, Panel, Rows, Stats, fmt, toneOf } from '../../kit.jsx';
import { NextSteps, NextTasks } from './_next.jsx';
import { Lines } from './_parts.jsx';
import { Checklist, Money, Site } from './_widgets-own.jsx';
import { money, stateOf } from './_words.js';

const Doing = ({ data }) => {
  const b = data.tasks?.board || {};
  return (
    <Panel title="Tasks running and done">
      <Stats
        items={[
          { label: 'Running', value: fmt.num(b.running ?? 0) },
          { label: 'Queued', value: fmt.num(b.queued ?? 0) },
          { label: 'Needs you', value: fmt.num(b.needs_you ?? 0), tone: b.needs_you ? 'warn' : undefined },
          { label: 'Done', value: fmt.num(b.done ?? 0) },
        ]}
      />
      <Chart
        label="Tasks a day"
        height={150}
        series={[
          { label: 'Created', points: (data.tasks?.activity || []).map((d) => ({ x: d.day, y: d.created })) },
          { label: 'Completed', points: (data.tasks?.activity || []).map((d) => ({ x: d.day, y: d.completed })) },
        ]}
      />
    </Panel>
  );
};

const Numbers = ({ data }) => (
  <Panel title="Key numbers">
    <Stats
      items={[
        { label: 'Credits', value: fmt.num(data.credits?.balance_cents, true), hint: money(data.credits?.balance_cents) },
        { label: 'Used in this period', value: money(data.credits?.debited_in_range_cents) },
        {
          label: 'Spent this month',
          value: money(data.spend?.current_month_cents),
          hint: `${money(data.spend?.previous_month_cents)} last month`,
        },
        { label: 'Open tasks', value: fmt.num(data.tasks?.open ?? 0) },
      ]}
    />
  </Panel>
);

const Visitors = ({ data }) => {
  const t = data.traffic || {};
  return (
    <Panel title="Visitors & sales">
      {t.tracking_installed === false && !t.visitors_7d ? (
        <p className="muted">Visits are not being counted yet. They appear once the site is live with its tracking.</p>
      ) : (
        <>
          <Stats
            items={[
              { label: 'Visitors, 7 days', value: fmt.num(t.visitors_7d) },
              { label: 'Pages seen, 7 days', value: fmt.num(t.pageviews_7d) },
            ]}
          />
          <Chart
            label="Visitors a day"
            height={150}
            series={[
              { label: 'Visitors', points: (t.daily || []).map((d) => ({ x: d.day, y: d.visitors })) },
              { label: 'Pages seen', points: (t.daily || []).map((d) => ({ x: d.day, y: d.pageviews })) },
            ]}
          />
        </>
      )}
      <Door page="analytics-revenue">See the sales</Door>
    </Panel>
  );
};

const Traffic = ({ data }) => (
  <Panel title="Traffic & growth" hint="The pages people see most" flush>
    <Rows
      items={(data.traffic?.top_pages || []).map((p) => ({ id: p.path, title: p.path, right: `${fmt.num(p.views)} views` }))}
      empty="No page was seen in this period yet."
    />
  </Panel>
);

const Recent = ({ data }) => {
  const { go } = useOrkosi();
  return (
    <Panel title="Tasks" flush>
      <Rows
        items={(data.tasks?.recent || []).slice(0, 8).map((t) => ({
          id: t.id,
          title: t.title,
          sub: fmt.ago(t.updated_at || t.created_at),
          right: <Badge tone={stateOf(t).tone}>{stateOf(t).label}</Badge>,
        }))}
        empty="No task yet."
        onOpen={(t) => go('tasks', { task: Number(t.id) })}
      />
    </Panel>
  );
};

const Health = ({ data }) => {
  const h = data.health || {};
  const known = h.status && h.status !== 'unknown';
  return (
    <Panel title="App health" actions={known && <Badge tone={toneOf(h.status)}>{fmt.words(h.status)}</Badge>}>
      {known || h.checks_total > 0 ? (
        <Facts
          items={[
            ['Online, 30 days', h.uptime_30d_pct === null || h.uptime_30d_pct === undefined ? null : fmt.pct(h.uptime_30d_pct, true)],
            ['Checks', h.checks_total > 0 ? `${h.checks_total - (h.checks_failing || 0)} of ${h.checks_total} pass` : null],
            ['Last looked at', fmt.ago(h.last_check_at)],
          ]}
        />
      ) : (
        <p className="muted">The app has not been checked yet.</p>
      )}
      <Door page="app-health">Open app health</Door>
    </Panel>
  );
};

const Environments = ({ data }) => (
  <Panel title="Environments" flush>
    <Lines
      items={[
        ['production', 'Live site'],
        ['dev', 'Test copy'],
      ]
        .filter(([key]) => data.environments?.[key])
        .map(([key, title]) => {
          const e = data.environments[key];
          return {
            id: key,
            title,
            sub: [e.last_deploy_at && `Deployed ${fmt.ago(e.last_deploy_at)}`, e.commit_sha?.slice(0, 7)].filter(Boolean).join(' · '),
            right: (
              <>
                {/^https?:/.test(e.url || '') && <Out href={e.url}>Open</Out>}
                <Badge tone={toneOf(e.status)}>{fmt.words(e.status)}</Badge>
              </>
            ),
          };
        })}
    />
  </Panel>
);

const Door = ({ page, children }) => {
  const { go } = useOrkosi();
  return (
    <button type="button" className="btn btn-sm hm-start" onClick={() => go(page)}>
      {children}
    </button>
  );
};

/** A page kept at hand: its name, what it is for, and the way there. */
const Shortcut = ({ page, icon, title, hint }) => {
  const { go } = useOrkosi();
  return (
    <button type="button" className="hm-shortcut" onClick={() => go(page)}>
      <Icon name={icon} />
      <span>
        <strong>{title}</strong>
        <span className="muted">{hint}</span>
      </span>
      <Icon name="chevron-right" size={12} />
    </button>
  );
};

const page = (to, icon) => (props) => <Shortcut page={to} icon={icon} title={props.label} hint={props.hint} />;

/** `[id, label, hint, component, on at the start]`, in the website's order. `wide`: takes the whole row. */
export const WIDGETS = [
  ['launch-checklist', 'Launch checklist', 'What is left before you launch', Checklist, true],
  ['site-preview', 'Your site', 'Its address and its preview', Site, true],
  ['next-steps', 'What to do next', 'The steps that block, complete or grow it', NextSteps, true],
  ['money', 'Revenue & first money', 'What it earns and what is left to its first sale', Money, true],
  ['overview-stats', 'Key numbers', 'Credits, spend and open tasks', Numbers, true],
  ['visitors-sales', 'Visitors & sales', 'Who came in the last days', Visitors, true],
  ['task-figures', 'Tasks running and done', 'The tasks by their state and by day', Doing, true],
  ['tasks', 'Tasks', 'The latest tasks', Recent, true],
  ['health', 'App health', 'Whether the app answers', Health, true],
  ['improve', 'Improve your product', 'What to build next', NextTasks, true],
  ['traffic-growth', 'Traffic & growth', 'The pages people see most', Traffic, true],
  ['environments', 'Environments', 'The live site and the test copy', Environments, true],
  ['link-tasks', 'Tasks board', 'Every task and its state', page('tasks', 'list-todo'), false],
  ['link-editor', 'Editor & preview', 'Change text, images and pages', page('editor', 'braces'), true],
  ['link-brand', 'Brand kit', 'Logo, colours and type', page('brand', 'palette'), false],
  ['link-analytics', 'Analytics', 'Who visits and from where', page('analytics-visitors', 'chart-column'), false],
  ['link-hosting', 'Hosting & domain', 'Where your site runs', page('hosting', 'boxes'), false],
  ['link-billing', 'Billing', 'Your plan and your credits', page('plan', 'credit-card'), false],
  ['link-integrations', 'Integrations', 'Services tied to the product', page('integrations', 'plug'), false],
  ['link-product-health', 'Product health', 'The checks of your site', page('launch-readiness', 'clipboard-check'), false],
  ['link-support', 'Support', 'Problems you reported', page('reports', 'bug'), false],
].map(([id, label, hint, Draw, on]) => ({ id, label, hint, Draw, on, link: id.startsWith('link-') }));

/** The numbers of the page could not be read: only the widgets that need them say so. */
export const NEEDS_NUMBERS = new Set([
  'overview-stats',
  'visitors-sales',
  'task-figures',
  'tasks',
  'health',
  'traffic-growth',
  'environments',
]);
export const NoWidgets = ({ onPick }) => (
  <Empty
    icon="presentation"
    title="No widget is on"
    action={
      <button type="button" className="btn btn-primary btn-sm" onClick={onPick}>
        Customize dashboard
      </button>
    }
  >
    Choose what you want to see here.
  </Empty>
);
