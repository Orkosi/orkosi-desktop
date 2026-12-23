/**
 * _widgets-own.jsx — the widgets of Home › Widgets that read a route of their own: the launch checklist, the site and
 * what the product earns.
 *
 *   GET  /api/customer-apps/:appId/launch-checklist     { data: { items: [{ key, label, hint, kind, status, credits, section }], done, total } }
 *   POST …/launch-checklist/task { key }, POST …/launch-checklist/skip { key, skipped }
 *   GET  /api/customer-apps/:appId/insights/revenue     { data: { stripe, income, steps: [{ key, label, done, hint, section, cta }] } }
 *   GET  /api/customer-apps/:appId/overview, GET …/site-shot?url&viewport     its address, and a picture of it
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Facts, Icon, Load, Meter, Out, Panel, Picture, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines } from './_parts.jsx';
import { creditsFigure, pageOf, quoteWords } from './_words.js';

const SHOWN = {
  done: ['Done', 'ok'],
  in_progress: ['In progress', 'info'],
  attention: ['Needs you', 'warn'],
  todo: ['To do', 'muted'],
  skipped: ['Skipped', 'muted'],
};

export function Checklist({ base, canEdit }) {
  const { go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const read = useLoad(() => api.get(`${base}/launch-checklist`), [base]);
  const start = async (item) => {
    const price = item.credits_range
      ? quoteWords({ ...item.credits_range, range_only: true })
      : item.credits > 0
        ? `About ${creditsFigure(item.credits)}`
        : '';
    const body = `${item.hint} Orkosi builds it as a task, charged on what it actually uses. ${price}`.trim();
    if (!(await confirm({ title: item.label, body, yes: 'Create task' }))) return;
    const out = itemOf(await run(() => api.post(`${base}/launch-checklist/task`, { key: item.key })));
    if (!out) return;
    toast(out.deduplicated ? 'That task was already there.' : 'The task is created.', 'ok');
    read.reload(true);
  };
  const skip = async (item) => {
    if (await run(() => api.post(`${base}/launch-checklist/skip`, { key: item.key, skipped: item.status !== 'skipped' })))
      read.reload(true);
  };
  return (
    <Panel
      title="Launch checklist"
      hint={read.data ? `${itemOf(read.data).done || 0} of ${itemOf(read.data).total || 0} steps done` : undefined}
      flush
    >
      {asking}
      <Load state={read}>
        {(body) => {
          const list = itemOf(body);
          const open = (list.items || []).filter((i) => i.status !== 'done');
          return (
            <>
              <div className="hm-pad">
                <Meter value={list.done || 0} of={list.total || 0} tone="ok" />
              </div>
              <Lines
                empty="Everything is done."
                items={open.map((i) => {
                  const [word, tone] = SHOWN[i.status] || SHOWN.todo;
                  const page = pageOf(i.section);
                  return {
                    id: i.key,
                    title: i.label,
                    sub: i.hint,
                    right: (
                      <>
                        {i.status !== 'todo' && <Badge tone={tone}>{word}</Badge>}
                        {i.task_id ? (
                          <button type="button" className="btn btn-sm" onClick={() => go('tasks', { task: Number(i.task_id) })}>
                            See the task
                          </button>
                        ) : i.kind === 'link' && page ? (
                          <button type="button" className="btn btn-sm" onClick={() => go(page)}>
                            {i.cta || 'Open'}
                          </button>
                        ) : (
                          canEdit &&
                          i.kind === 'task' &&
                          i.status !== 'skipped' && (
                            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => start(i)}>
                              Create task
                            </button>
                          )
                        )}
                        {canEdit && (
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => skip(i)}>
                            {i.status === 'skipped' ? 'Bring back' : 'Skip'}
                          </button>
                        )}
                      </>
                    ),
                  };
                })}
              />
            </>
          );
        }}
      </Load>
    </Panel>
  );
}

export function Site({ base }) {
  const { go } = useOrkosi();
  const read = useLoad(() => api.get(`${base}/overview`), [base]);
  return (
    <Panel title="Your site">
      <Load state={read}>
        {(body) => {
          const o = itemOf(body) || {};
          const url = o.live_url || o.site_url;
          return url ? (
            <>
              <div className="hm-shot">
                <Picture
                  src={`/api${base}/site-shot?url=${encodeURIComponent(url)}&viewport=desktop`}
                  alt="The home page of the site"
                  fallback={<span className="hm-small">No picture of the site yet</span>}
                />
              </div>
              <p>
                <Out href={url}>{url.replace(/^https?:\/\//, '')}</Out>
              </p>
              <button type="button" className="btn btn-sm hm-start" onClick={() => go('preview')}>
                Preview it here
              </button>
            </>
          ) : (
            <p className="muted">The site is not online yet. Its address comes here once it is.</p>
          );
        }}
      </Load>
    </Panel>
  );
}

/** What the product earns, from its own payment account, and what is left before its first money. */
export function Money({ base }) {
  const { go } = useOrkosi();
  // (the first read of a large account takes longer than the server waits: it says "reading", and is asked again)
  const read = useLoad(() => api.get(`${base}/insights/revenue`), [base], { every: 30000 });
  return (
    <Panel title="Revenue & first money">
      <Load state={read}>
        {(body) => {
          const r = itemOf(body) || {};
          const income = r.income || {};
          const amount = (cents) => (cents === null || cents === undefined ? null : fmt.money(cents, income.currency));
          return (
            <>
              {income.status === 'ok' ? (
                <Facts
                  items={[
                    ['Sales this month', amount(income.month_cents)],
                    ['Recurring each month', amount(income.mrr_cents)],
                    ['Paying customers', income.paying_customers === null ? null : fmt.num(income.paying_customers)],
                  ]}
                />
              ) : (
                <p className="muted">
                  {income.status === 'reading' ? 'Your payment account is being read. The figures come in a moment.' : r.stripe?.sentence}
                </p>
              )}
              {income.monthly_12m?.length > 0 && (
                <Chart
                  label="Sales by month"
                  height={140}
                  kind="bars"
                  format={(v) => fmt.money(v, income.currency)}
                  series={[{ label: 'Sales', points: income.monthly_12m.map((m) => ({ x: `${m.month}-01`, y: m.cents })) }]}
                />
              )}
              <ul className="hm-points">
                {(r.steps || []).map((step) => (
                  <li key={step.key}>
                    <Icon name={step.done ? 'circle-check' : 'circle'} size={13} />
                    <span>
                      {step.label}
                      {!step.done && step.hint && <span className="muted hm-small"> {step.hint}</span>}
                    </span>
                    {!step.done && step.cta && pageOf(step.section) && (
                      <button type="button" className="hm-link" onClick={() => go(pageOf(step.section))}>
                        {step.cta}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Load>
    </Panel>
  );
}
