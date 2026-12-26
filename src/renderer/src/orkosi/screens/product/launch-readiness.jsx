/**
 * Product › Product health — the live site checked against the launch rules, as a dashboard: the share of checks
 * ready on a dial, a score per section, what is ready and what to fix, why it matters and a task that fixes it, the
 * runs before this one and what Google measured. The check runs every hour by itself and whenever a person asks.
 *
 *   GET  /api/apps/:app/launch-readiness                the last check, every rule of it, and the checks before it
 *   GET  /api/apps/:app/launch-readiness/run            the check running now, if one is
 *   POST /api/apps/:app/launch-readiness/run            start one (429 RATE_LIMITED inside the cooldown)
 *   POST /api/apps/:app/launch-readiness/fix/estimate   { rule }: what the task would cost
 *   POST /api/apps/:app/launch-readiness/fix            { rule }: the task
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Empty,
  Facts,
  Icon,
  Load,
  Page,
  Panel,
  SearchBox,
  Skeleton,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { bare, withApp } from './_parts.jsx';
import { HealthHead, History, SectionScores, Signals } from './r2-prod-health.jsx';
import {
  SECTIONS,
  failedRunIsNews,
  isOpen,
  isPlatformOwned as isOurs,
  nextAllowedOf,
  readyCount,
  runRefusalWords,
  sectionOf,
  usualRunSeconds,
  waitSeconds,
} from './r2-prod-health-model.js';

const STATES = {
  pass: ['Ready', 'ok', 'circle-check'],
  fail: ['Fix', 'bad', 'circle-x'],
  warn: ['Worth a look', 'warn', 'triangle-alert'],
  skip: ['Not checked', 'muted', 'circle-dashed'],
  unavailable: ['Could not run', 'muted', 'circle-dashed'],
};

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

function Rule({ rule, n, onFix, busy, created }) {
  const { go } = useOrkosi();
  const [open, setOpen] = useState(false);
  const [word, tone, icon] = STATES[rule.status] || STATES.skip;
  const ours = isOpen(rule) && isOurs(rule);
  const lookedAfter = !isOpen(rule) && rule.status !== 'pass' && isOurs(rule);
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
        {created && <Badge tone="info">Task #{created}</Badge>}
        <Badge tone={ours ? 'info' : tone}>{ours ? 'Ours to fix' : lookedAfter ? 'Looked after by Orkosi' : word}</Badge>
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
          {(ours || lookedAfter) && (
            <p className="muted">{rule.owner_words || 'Orkosi takes care of this one. There is nothing for you to do.'}</p>
          )}
          {rule.status === 'unavailable' && (
            <p className="muted">This check could not run on our side. There is nothing for you to fix yet.</p>
          )}
          {isOpen(rule) &&
            !ours &&
            (created ? (
              <button type="button" className="btn btn-sm ph-created" onClick={() => go('tasks', { task: Number(created) })}>
                <Icon name="circle-check" /> Task #{created} created, open it
              </button>
            ) : (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onFix(rule)}>
                <Icon name="wrench" /> Create a fix task
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

/** The words of a paused product: since when, by whom, and whether anybody recorded why. */
function PausedNote({ paused }) {
  return (
    <p className={`pd-note ${paused.reason_missing ? 'is-warn' : ''}`} data-paused>
      <strong>Checks are paused: </strong>
      {paused.words
        ? `this product is ${paused.words}. `
        : `this product is paused${paused.since ? ` since ${fmt.date(paused.since)}` : ''}. `}
      {paused.reason_missing
        ? 'Nobody recorded why. If this pause is not yours, resume the product under Environments or ask support.'
        : 'Resume the product under Environments and the checks run again. The list below is from the last check before the pause.'}
    </p>
  );
}

function Report({ data, onFix, busy, running, created }) {
  const [show, setShow] = useState('open');
  const [section, setSection] = useState(null);
  const [words, setWords] = useState('');
  const rules = data.rules || [];
  const counts = readyCount(data);
  const mine = rules.filter((r) => isOpen(r) && !isOurs(r));
  const ours = rules.filter((r) => isOpen(r) && isOurs(r));
  const rest = rules.filter((r) => r.status === 'skip' || r.status === 'unavailable');
  const lists = { open: mine, ours, ready: rules.filter((r) => r.status === 'pass'), not: rest, all: rules };
  const wanted = words.trim().toLowerCase();
  const shown = lists[show]
    .filter((r) => !section || sectionOf(r) === section)
    .filter((r) => !wanted || `${r.title} ${r.summary || ''}`.toLowerCase().includes(wanted));
  let n = 0;
  return (
    <>
      {data.paused && <PausedNote paused={data.paused} />}
      {data.site_online === false && !data.paused && (
        <p className="pd-note is-warn">The site is not online yet. The checks that need it run once it is.</p>
      )}
      {data.status === 'error' && (
        <p className="pd-note is-warn">The last check could not run{data.error ? `: ${data.error}` : ''}. Check now to try again.</p>
      )}
      <HealthHead report={data} counts={counts} running={running} />
      <SectionScores rules={rules} selected={section} onSelect={setSection} />
      <div className="pd-bar">
        <Tabs
          label="Launch readiness status"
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
          action={
            section && (
              <button type="button" className="btn btn-sm" onClick={() => setSection(null)}>
                Show every section
              </button>
            )
          }
        >
          {show === 'open' && !wanted && !section ? 'Every check that is yours to act on passes.' : null}
        </Empty>
      )}
      {SECTIONS.map(([id, label]) => {
        const rows = shown.filter((r) => sectionOf(r) === id);
        if (!rows.length) return null;
        return (
          <Panel key={id} title={label} flush>
            {rows.map((r) => (
              <Rule key={r.id} rule={r} n={(n += 1)} onFix={onFix} busy={busy} created={created[r.id]} />
            ))}
          </Panel>
        );
      })}
      <Columns>
        <History trend={data.trend} />
        <Signals signals={data.seo_signals} />
      </Columns>
      {mine.length > 0 && <p className="muted">Each fix task appears under Tasks and is built, reviewed and deployed by itself.</p>}
    </>
  );
}

/** Counts down to the moment the server allows the next check. */
function useCountdown() {
  const [until, setUntil] = useState(null);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!until) return undefined;
    const tick = () => {
      const s = waitSeconds(until);
      setLeft(s);
      if (!s) setUntil(null);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return [left, setUntil];
}

function Health({ app }) {
  const base = `/apps/${seg(app.id)}/launch-readiness`;
  const { product, role, go, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const report = useLoad(() => api.get(base).then(itemOf), [app.id]);
  const [watch, setWatch] = useState(false);
  const job = useLoad(() => api.get(`${base}/run`).then(itemOf), [app.id], { every: watch ? 3000 : 60000 });
  const running = job.data?.run?.status === 'running';
  const [wait, setWait] = useCountdown();
  const [created, setCreated] = useState({}); // rule id → the task it made, so the button cannot be pressed twice
  const was = useRef(false);
  const reload = report.reload;
  useEffect(() => {
    setWatch(running);
    if (was.current && !running) reload(true);
    was.current = running;
  }, [running, reload]);

  const start = async () => {
    try {
      const out = await api.post(`${base}/run`).then(itemOf);
      if (out) job.setData(out);
    } catch (err) {
      const next = nextAllowedOf(err);
      if (next) setWait(next);
      toast(runRefusalWords(err) || err.message);
    }
  };
  const fix = async (rule) => {
    const quote = await api.post(`${base}/fix/estimate`, { rule: rule.id }).then(itemOf, () => null);
    const yes = await confirm({
      title: 'Create a fix task?',
      body: `One task on ${product.name}: ${rule.title}. It is queued for the agent at once and shows under Tasks. A task that already exists for this rule is reused, not made twice. ${costWords(quote)}`,
      yes: 'Create the task',
    });
    if (!yes) return;
    const made = await run(() => api.post(`${base}/fix`, { rule: rule.id }).then(itemOf));
    if (!made?.task_id) return;
    setCreated((m) => ({ ...m, [rule.id]: made.task_id }));
    toast(made.deduplicated ? `A task for this already exists (#${made.task_id}).` : `Task #${made.task_id} is on its way.`, 'ok');
    go('tasks', { task: Number(made.task_id) });
  };

  const data = report.data;
  const failedRun = job.data?.run?.status === 'failed' && failedRunIsNews(job.data.run, data);
  return (
    <Page
      hint={data?.url ? `${bare(data.url)}, checked every hour: speed, accessibility, search, security, code and legal pages.` : undefined}
      actions={
        role !== 'viewer' && (
          <button type="button" className="btn btn-primary" disabled={busy || running || wait > 0} onClick={start}>
            <Icon name={running ? 'loader-circle' : 'scan-search'} className={running ? 'spin' : ''} />{' '}
            {running ? 'Checking…' : wait > 0 ? `Check again in ${wait} s` : 'Check now'}
          </button>
        )
      }
    >
      {asking}
      {running && (
        <p className="pd-note" role="status">
          {job.data.run.message || 'Checking your live site now.'} It usually takes about {usualRunSeconds(job.data.usual_seconds)} seconds.
          You can leave this page: the check keeps running and its result is saved.
        </p>
      )}
      {failedRun && (
        <p className="pd-note is-warn">{job.data.run.message || 'The check could not be completed on our side. Start it again.'}</p>
      )}
      <Load
        state={report}
        skeleton={
          <>
            <Skeleton height={164} card />
            <Skeleton tiles={4} />
            <Skeleton rows={6} cols={3} />
          </>
        }
        isEmpty={(d) => !d?.rules?.length && !d?.paused}
        empty={
          <Empty
            icon="clipboard-check"
            title="Not checked yet"
            action={
              role !== 'viewer' && (
                <button type="button" className="btn btn-sm btn-primary" disabled={busy || running} onClick={start}>
                  {running ? 'Checking…' : 'Check now'}
                </button>
              )
            }
          >
            Orkosi checks the site every hour once it is online: 100 and more points on launch readiness, speed, accessibility, search,
            security, code and legal pages.
          </Empty>
        }
      >
        {(d) => <Report data={d} onFix={fix} busy={busy || role === 'viewer'} running={running} created={created} />}
      </Load>
    </Page>
  );
}

export default withApp(Health);
