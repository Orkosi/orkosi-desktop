/**
 * Product › Product health — the live site checked against the launch rules: what is ready, what to fix, why it
 * matters, and a task that fixes it. The check runs every hour by itself and whenever a person asks.
 *
 *   GET  /api/apps/:app/launch-readiness                the last check, every rule of it, and the checks before it
 *   GET  /api/apps/:app/launch-readiness/run            the check running now, if one is
 *   POST /api/apps/:app/launch-readiness/run            start one
 *   POST /api/apps/:app/launch-readiness/fix/estimate   { rule }: what the task would cost
 *   POST /api/apps/:app/launch-readiness/fix            { rule }: the task
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Chart,
  Columns,
  Empty,
  Facts,
  Icon,
  Load,
  Page,
  Panel,
  SearchBox,
  Stats,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { bare, withApp } from './_parts.jsx';

const SECTIONS = [
  ['launch', 'Launch readiness'],
  ['speed', 'Speed'],
  ['accessibility', 'Accessibility'],
  ['seo', 'Search and sharing'],
  ['security', 'Security'],
  ['code', 'Code and repository standards'],
  ['legal', 'Legal and trust'],
  ['conversion', 'Conversion basics'],
  ['design', 'Design'],
  ['forms', 'Forms'],
  ['analytics', 'Analytics'],
  ['other', 'Other'],
];
const KNOWN = new Set(SECTIONS.map(([id]) => id));
const STATES = {
  pass: ['Ready', 'ok', 'circle-check'],
  fail: ['Fix', 'bad', 'circle-x'],
  warn: ['Worth a look', 'warn', 'triangle-alert'],
  skip: ['Not checked', 'muted', 'circle-dashed'],
  unavailable: ['Could not run', 'muted', 'circle-dashed'],
};
const isOpen = (r) => r.status === 'fail' || r.status === 'warn';
const isOurs = (r) => r.owner === 'platform';

/** What the task would cost, from the server's own estimate; nothing is said when it gives no figure. */
function costWords(quote) {
  if (!quote) return 'It uses credits; the exact amount shows on the task once it runs.';
  const lo = Number(quote.low ?? quote.credits);
  const hi = Number(quote.high ?? quote.credits);
  const have = quote.balance_credits;
  if (!Number.isFinite(lo)) return 'It uses credits; the exact amount shows on the task once it runs.';
  const cost =
    hi > lo ? `about ${fmt.num(Math.round(lo))} to ${fmt.num(Math.round(hi))} credits` : `about ${fmt.num(Math.round(lo))} credits`;
  return `It costs ${cost}.${have !== null && have !== undefined ? ` You have ${fmt.num(Math.round(have))}.` : ''}${quote.sufficient === false ? ' That is not enough to start it.' : ''}`;
}

/** The server writes these as parts of a sentence: shown as one. */
const sentence = (words) => {
  const s = String(words).trim();
  return s ? `${s[0].toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? '' : '.'}` : '';
};

/** A detail of a rule is a line of words or a small record. */
const detailWords = (d) => (typeof d === 'string' ? d : d?.message || d?.text || d?.label || d?.url || d?.path || '');

function Rule({ rule, n, onFix, busy }) {
  const [open, setOpen] = useState(false);
  const [word, tone, icon] = STATES[rule.status] || STATES.skip;
  const ours = isOpen(rule) && isOurs(rule);
  const details = (rule.details || []).map(detailWords).filter(Boolean);
  return (
    <div className="pd-rule" data-rule={rule.id}>
      <button type="button" className="pd-rule-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="pd-rule-n">{n}</span>
        <Icon name={icon} className={`is-${tone}`} />
        <span className="ok-row-words">
          <span className="ok-row-title">{rule.title}</span>
          {rule.summary && <span className="muted">{sentence(rule.summary)}</span>}
        </span>
        <Badge tone={ours ? 'info' : tone}>{ours ? 'Ours to fix' : word}</Badge>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      {open && (
        <div className="pd-rule-body">
          {isOpen(rule) && !ours && rule.customer && <p>{sentence(rule.customer)}</p>}
          <Facts
            items={[
              ['Why it matters', rule.why && sentence(rule.why)],
              ['What is checked', rule.measures && sentence(rule.measures)],
            ]}
          />
          {details.length > 0 && (
            <ul className="pd-list muted">
              {details.slice(0, 8).map((words, i) => (
                <li key={i}>{words}</li>
              ))}
              {details.length > 8 && <li>And {details.length - 8} more.</li>}
            </ul>
          )}
          {ours && <p className="muted">{rule.owner_words || 'Orkosi takes care of this one. There is nothing for you to do.'}</p>}
          {isOpen(rule) && !ours && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onFix(rule)}>
              <Icon name="wrench" /> Create a fix task
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SearchSignals({ signals }) {
  const speed = signals?.pagespeed;
  const found = signals?.search_console;
  if (!speed?.performance_score && !found?.impressions) return null;
  return (
    <Panel title="Speed and search" hint={signals.checked_at ? `Read ${fmt.ago(signals.checked_at)}` : undefined}>
      <Facts
        items={[
          ['Speed score', speed?.performance_score ? `${speed.performance_score} of 100` : null],
          ['Main content shows in', speed?.lcp_ms ? `${(speed.lcp_ms / 1000).toFixed(1)} s` : null],
          ['Seen in Google', found?.impressions ? `${fmt.num(found.impressions)} times in ${found.days || 28} days` : null],
          ['Clicks from Google', found?.impressions ? fmt.num(found.clicks) : null],
        ]}
      />
    </Panel>
  );
}

function Report({ data, onFix, busy }) {
  const [show, setShow] = useState('open');
  const [words, setWords] = useState('');
  const rules = data.rules || [];
  const checked = rules.filter((r) => ['pass', 'fail', 'warn'].includes(r.status));
  const mine = rules.filter((r) => isOpen(r) && !isOurs(r));
  const ours = rules.filter((r) => isOpen(r) && isOurs(r));
  const rest = rules.filter((r) => r.status === 'skip' || r.status === 'unavailable');
  const lists = { open: mine, ours, ready: rules.filter((r) => r.status === 'pass'), not: rest, all: rules };
  const wanted = words.trim().toLowerCase();
  const shown = lists[show].filter((r) => !wanted || `${r.title} ${r.summary || ''}`.toLowerCase().includes(wanted));
  const trend = [...(data.trend || [])].reverse();
  let n = 0;
  return (
    <>
      {data.paused && (
        <p className="pd-note is-warn">
          This product is paused{data.paused.since ? ` since ${fmt.date(data.paused.since)}` : ''}. The list below is from the last check
          before that.
        </p>
      )}
      {data.site_online === false && !data.paused && (
        <p className="pd-note is-warn">The site is not online yet. The checks that need it run once it is.</p>
      )}
      <Stats
        items={[
          {
            label: 'Ready',
            value: `${fmt.num(checked.filter((r) => r.status === 'pass').length)} of ${fmt.num(checked.length)}`,
            tone: 'ok',
          },
          {
            label: 'To fix',
            value: fmt.num(mine.filter((r) => r.status === 'fail').length),
            tone: mine.some((r) => r.status === 'fail') ? 'bad' : undefined,
          },
          { label: 'Worth a look', value: fmt.num(mine.filter((r) => r.status === 'warn').length) },
          { label: 'Ours to fix', value: fmt.num(ours.length) },
          { label: 'Not checked', value: fmt.num(rest.length) },
        ]}
      />
      <div className="pd-bar">
        <Tabs
          value={show}
          onChange={setShow}
          items={[
            { id: 'open', label: 'For you', count: mine.length },
            { id: 'ours', label: 'Ours to fix', count: ours.length },
            { id: 'ready', label: 'Ready', count: lists.ready.length },
            { id: 'not', label: 'Not checked', count: rest.length },
            { id: 'all', label: 'All', count: rules.length },
          ]}
        />
        <span className="pd-push">
          <SearchBox value={words} onChange={setWords} placeholder="Find a check" />
        </span>
      </div>
      {!shown.length && (
        <Empty
          icon="circle-check"
          title={wanted ? 'No check has these words' : show === 'open' ? 'Nothing for you to fix' : 'Nothing here'}
        >
          {show === 'open' && !wanted ? 'Every check that is yours to act on passes.' : null}
        </Empty>
      )}
      {SECTIONS.map(([id, label]) => {
        const rows = shown.filter((r) => (KNOWN.has(r.section) ? r.section : 'other') === id);
        if (!rows.length) return null;
        return (
          <Panel key={id} title={label} flush>
            {rows.map((r) => (
              <Rule key={r.id} rule={r} n={(n += 1)} onFix={onFix} busy={busy} />
            ))}
          </Panel>
        );
      })}
      <Columns>
        {trend.length > 1 && (
          <Panel title="Checks before this one" hint="How many checks passed each time.">
            <Chart
              label="Checks that passed"
              series={[
                { label: 'Ready', points: trend.map((t) => ({ x: t.checked_at, y: t.pass })) },
                { label: 'To fix', points: trend.map((t) => ({ x: t.checked_at, y: t.fail })) },
              ]}
            />
          </Panel>
        )}
        <SearchSignals signals={data.seo_signals} />
      </Columns>
    </>
  );
}

function Health({ app }) {
  const base = `/apps/${seg(app.id)}/launch-readiness`;
  const { product, role, go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const report = useLoad(() => api.get(base).then(itemOf), [app.id]);
  const [watch, setWatch] = useState(false);
  const job = useLoad(() => api.get(`${base}/run`).then(itemOf), [app.id], { every: watch ? 3000 : 60000 });
  const running = job.data?.run?.status === 'running';
  const was = useRef(false);
  const reload = report.reload;
  useEffect(() => {
    setWatch(running);
    if (was.current && !running) reload(true);
    was.current = running;
  }, [running, reload]);

  const start = async () => {
    const out = await run(() => api.post(`${base}/run`).then(itemOf));
    if (out) job.setData(out);
  };
  const fix = async (rule) => {
    const quote = await api.post(`${base}/fix/estimate`, { rule: rule.id }).then(itemOf, () => null);
    const yes = await confirm({
      title: 'Create a fix task?',
      body: `One task on ${product.name}: ${rule.title}. It is queued for the agent at once and shows under Tasks. A task that already exists for this rule is reused, not made twice. ${costWords(quote)}`,
      yes: 'Create the task',
    });
    if (!yes) return;
    const made = await run(() => api.post(`${base}/fix`, { rule: rule.id }).then(itemOf), 'The task is on its way.');
    if (made?.task_id) go('tasks', { task: Number(made.task_id) });
  };

  const data = report.data;
  return (
    <Page
      hint={
        data?.checked_at
          ? `${data.url ? `${bare(data.url)}, checked` : 'Checked'} ${fmt.ago(data.checked_at)}. It is checked again every hour.`
          : undefined
      }
      actions={
        role !== 'viewer' && (
          <button type="button" className="btn btn-primary" disabled={busy || running} onClick={start}>
            <Icon name={running ? 'loader-circle' : 'scan-search'} className={running ? 'spin' : ''} />{' '}
            {running ? 'Checking…' : 'Check now'}
          </button>
        )
      }
    >
      {asking}
      {running && (
        <p className="pd-note">
          {job.data.run.message || 'The check is running.'}
          {job.data.usual_seconds ? ` It usually takes ${job.data.usual_seconds} seconds.` : ''}
        </p>
      )}
      {job.data?.run?.status === 'failed' && <p className="pd-note is-warn">{job.data.run.message || 'The last check did not finish.'}</p>}
      <Load
        state={report}
        isEmpty={(d) => !d?.rules}
        empty={
          <Empty icon="clipboard-check" title="Not checked yet">
            Orkosi checks the site once it is online: speed, accessibility, search, security, code and legal pages.
          </Empty>
        }
      >
        {(d) => <Report data={d} onFix={fix} busy={busy || role === 'viewer'} />}
      </Load>
    </Page>
  );
}

export default withApp(Health);
