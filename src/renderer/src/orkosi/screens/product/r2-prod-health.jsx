/**
 * r2-prod-health.jsx — the dashboard of Product health: the dial of the last run with its one count, a score per
 * section, the strip and the chart of the runs before, and what Google measured on the site. Every figure is a field
 * of GET /api/apps/:app/launch-readiness or a ratio of two of them (r2-prod-health-model.js); a figure nobody
 * measured says so.
 */
import { Badge, Chart, Icon, Meter, Panel, fmt } from '../../kit.jsx';
import {
  NOT_CHECKED_WHY,
  barWords,
  dialWords,
  healthVerdict,
  lastRunWords,
  partialRunWords,
  sectionScores,
  seoSignalsSummary,
  timingWords,
  trendBars,
} from './r2-prod-health-model.js';
import './r2-prod.css';

/** The share of checks ready, on a dial from 0 at the left to 100 at the right. Without a score it says why. */
function Dial({ counts, words, running }) {
  const has = !words && counts.percent !== null;
  const value = has ? counts.percent : 0;
  const verdict = healthVerdict(has ? value : null);
  const r = 56;
  const c = 2 * Math.PI * r;
  return (
    <div
      className={`ph-dial is-${verdict.tone}`}
      role="meter"
      aria-label="Checks ready"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={has ? value : undefined}
      aria-valuetext={has ? `${value} out of 100` : words?.title || 'Not scored yet'}
      data-percent={has ? value : 'none'}
    >
      <svg viewBox="0 0 132 132" aria-hidden="true">
        <circle className="is-track" cx="66" cy="66" r={r} fill="none" strokeWidth="10" />
        {has && (
          <circle className="is-arc" cx="66" cy="66" r={r} fill="none" strokeWidth="10" strokeDasharray={`${(value / 100) * c} ${c}`} />
        )}
      </svg>
      <div className="ph-dial-in">
        {has ? (
          <>
            <strong>{value}%</strong>
            <span className="muted">ready</span>
          </>
        ) : (
          <span className="muted">{running ? 'Checking' : words?.title || 'Not scored yet'}</span>
        )}
      </div>
    </div>
  );
}

/**
 * The head of the page: the dial, its verdict, the one count line where every group adds up to the total, and the
 * words of the last run (when, by whom, how long it took, whether it was the short run of setup).
 */
export function HealthHead({ report, counts, running }) {
  const words = dialWords(report, counts);
  const verdict = words ? null : healthVerdict(counts.percent);
  const groups = [
    counts.failed > 0 && [`${fmt.num(counts.failed)} to fix`, 'bad'],
    counts.warn > 0 && [`${fmt.num(counts.warn)} worth a look`, 'warn'],
    counts.ours > 0 && [`${fmt.num(counts.ours)} ours to fix`, 'info'],
    counts.unavailable > 0 && [`${fmt.num(counts.unavailable)} could not run`, 'muted'],
    counts.notChecked > 0 && [`${fmt.num(counts.notChecked)} not checked`, 'muted'],
  ].filter(Boolean);
  const partial = partialRunWords(report?.ran_count, counts.total);
  return (
    <section className="ph-head" aria-label="The last check" data-state={running ? 'checking' : words ? 'waiting' : 'ready'}>
      <Dial counts={counts} words={words} running={running} />
      <div className="ph-head-words">
        <div className="ph-head-tags">
          <h2>{words ? words.title : `${fmt.num(counts.ready)} of ${fmt.num(counts.checked)} checks ready`}</h2>
          {verdict && <Badge tone={verdict.tone}>{verdict.label}</Badge>}
        </div>
        {words && <p className="muted">{words.text}</p>}
        <ul className="ph-groups" aria-label="The checks of the last run">
          {groups.map(([text, tone]) => (
            <li key={text} className={`is-${tone}`}>
              {text}
            </li>
          ))}
          <li className="muted">{fmt.num(counts.total)} checks in all</li>
        </ul>
        <p className="muted ph-run-words">
          {[lastRunWords(report, fmt.ago), timingWords(report?.timing, fmt.bytes)].filter(Boolean).join(' ')}
          {report?.checked_at ? ' It is checked again every hour.' : ''}
        </p>
        {partial ? <p className="muted">{partial}</p> : counts.notChecked > 0 && !words ? <p className="muted">{NOT_CHECKED_WHY}</p> : null}
      </div>
    </section>
  );
}

/** One tile per section: how many of its judged checks are ready, as a number and a meter. Pressing one shows its rules. */
export function SectionScores({ rules, selected, onSelect }) {
  const scores = sectionScores(rules);
  if (!scores.length) return null;
  return (
    <div className="ph-sections" role="group" aria-label="Score by section">
      {scores.map((s) => (
        <button
          key={s.id}
          type="button"
          className={`ph-section is-${s.tone} ${selected === s.id ? 'is-on' : ''}`}
          aria-pressed={selected === s.id}
          data-section={s.id}
          onClick={() => onSelect(selected === s.id ? null : s.id)}
        >
          <span className="ph-section-head">
            <Icon name={s.icon} size={13} />
            <span className="ph-section-label">{s.label}</span>
          </span>
          <strong>{s.percent === null ? 'Not checked' : `${s.percent}%`}</strong>
          <span className="muted">
            {s.percent === null
              ? s.ours
                ? `${s.ours} ours to fix`
                : 'nothing judged on this run'
              : `${s.ready} of ${s.checked} ready${s.open ? ` · ${s.open} open` : ''}${s.ours ? ` · ${s.ours} ours` : ''}`}
          </span>
          {s.percent !== null && <Meter value={s.ready} of={s.checked} tone={s.tone} />}
        </button>
      ))}
    </div>
  );
}

const TONE_WORDS = { fail: 'Something to fix', warn: 'Something worth a look', pass: 'All ready', none: 'Could not run' };

/**
 * The runs before this one: one bar per run, oldest left, toned by its worst result, with the newest said in words;
 * under it the counts of each run as lines.
 */
export function History({ trend }) {
  const bars = trendBars(trend);
  if (!bars.length) return null;
  const last = bars[bars.length - 1];
  const series = [
    { label: 'Ready', points: bars.map((b) => ({ x: b.at, y: b.tone === 'none' ? null : b.pass })) },
    { label: 'To fix', points: bars.map((b) => ({ x: b.at, y: b.tone === 'none' ? null : b.fail })) },
    { label: 'Worth a look', points: bars.map((b) => ({ x: b.at, y: b.tone === 'none' ? null : b.warn })) },
  ];
  return (
    <Panel title="The runs before" hint={bars.length === 1 ? 'The last run.' : `The last ${bars.length} runs, oldest first.`}>
      <ol className="ph-strip" aria-label="One bar per run, oldest to newest">
        {bars.map((b) => (
          <li key={b.id} className={`is-${b.tone}`} title={`${fmt.time(b.at)}: ${barWords(b)}`} data-tone={b.tone}>
            <span className="ph-sr">
              {fmt.time(b.at)}: {barWords(b)}
            </span>
          </li>
        ))}
      </ol>
      <p className="muted ph-strip-words">
        Newest run, {fmt.time(last.at)}: {barWords(last)}.
      </p>
      <ul className="ph-legend" aria-label="What the colours mean">
        {Object.entries(TONE_WORDS).map(([tone, text]) => (
          <li key={tone}>
            <span className={`ph-swatch is-${tone}`} aria-hidden="true" /> {text}
          </li>
        ))}
      </ul>
      {bars.length > 1 && <Chart label="Checks by run" series={series} height={150} format={(v) => fmt.num(v)} />}
    </Panel>
  );
}

function Figure({ label, value, hint, good }) {
  return (
    <div className="ph-figure" data-figure={label.toLowerCase().replace(/\W+/g, '-')}>
      <span className="ok-stat-label">{label}</span>
      <strong className={good === true ? 'is-ok' : good === false ? 'is-warn' : ''}>{value ?? 'Not measured'}</strong>
      {hint && <span className="muted">{hint}</span>}
    </div>
  );
}

/** What Google measures on the live site, from the same run as the rules: speed on a phone, and search for 28 days. */
export function Signals({ signals }) {
  const s = seoSignalsSummary(signals);
  if (!s) return null;
  return (
    <Panel
      title="Speed and search"
      hint={
        s.checkedAt ? `What Google measures on your live site, read ${fmt.ago(s.checkedAt)}.` : 'What Google measures on your live site.'
      }
      actions={s.speed.badge && <Badge tone={s.speed.badge.tone}>{s.speed.badge.label}</Badge>}
    >
      <h3 className="ph-sub">
        <Icon name="gauge" size={13} /> Page speed on a phone
      </h3>
      {s.speed.available ? (
        <div className="ph-figures">
          <Figure label="Performance" value={s.speed.score === null ? null : `${s.speed.score} of 100`} />
          <Figure label="Main content shows in" value={s.speed.lcp} hint="good under 2.5 s" good={s.speed.lcpGood} />
          <Figure label="Layout shift" value={s.speed.cls} hint="good under 0.1" good={s.speed.clsGood} />
          <Figure label="Answers a tap in" value={s.speed.inp} hint="good under 200 ms" good={s.speed.inpGood} />
        </div>
      ) : (
        <p className="muted">{s.speed.note}</p>
      )}
      <h3 className="ph-sub">
        <Icon name="search" size={13} /> Google Search, last {s.search.days} days
      </h3>
      {s.search.available ? (
        <>
          <div className="ph-figures">
            <Figure label="Clicks" value={s.search.clicks === null ? null : fmt.num(s.search.clicks)} />
            <Figure label="Seen in results" value={s.search.impressions === null ? null : fmt.num(s.search.impressions)} />
            <Figure label="Click rate" value={s.search.ctr === null ? null : fmt.pct(s.search.ctr)} />
            <Figure label="Average position" value={s.search.position === null ? null : s.search.position.toFixed(1)} />
          </div>
          {s.search.topQueries.length > 0 && (
            <ul className="ph-queries" aria-label="The searches people find you with">
              {s.search.topQueries.slice(0, 8).map((q) => (
                <li key={q.query}>
                  <span>{q.query}</span>
                  <span className="muted">{fmt.num(q.clicks)} clicks</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="muted">{s.search.note}</p>
      )}
    </Panel>
  );
}
