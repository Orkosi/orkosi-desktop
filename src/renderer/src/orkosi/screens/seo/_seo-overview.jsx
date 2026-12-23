/**
 * _seo-overview.jsx — the Overview tab of SEO as a dashboard: where the website stands on one screen, read from
 * what is already known (opening it is free). Top to bottom: the lead (the health dial, its verdict, one sentence
 * and the ONE next step), four figures that are known, on their way or waiting for one step (never a 0 nobody
 * measured), the authority scores of several companies, the clicks from Google and where the keywords rank, the
 * quick wins and the pages losing traffic. While the first analysis runs the tab reads again by itself.
 *
 *   GET  /api/marketing/seo/sites/:id/overview            { audit, tracking, search, quick_wins, decay, backlinks, ai, authority }
 *   POST /api/marketing/seo/sites/:id/authority/refresh   reads the public authority scores again (free)
 */
import { api, itemOf } from '../../api.js';
import { Badge, Chart, Icon, Load, Meter, Panel, Skeleton, fmt, useLoad } from '../../kit.jsx';
import { useSeoPrices } from './_parts.jsx';
import { Schedules } from './_seo-settings.jsx';
import { Authority } from './_seo-overview-authority.jsx';
import {
  figureStates,
  healthVerdict,
  known,
  positionRows,
  primaryAction,
  quickWinAdvice,
  seoFirstRunGoing,
  standingSentence,
  whenKind,
} from './_seo-model.js';

/** "3 hours ago" within a week, "on 14 Nov 2026" after that. */
const when = (value) => {
  const kind = whenKind(value);
  return kind === 'ago' ? fmt.ago(value) : kind === 'date' ? `on ${fmt.date(value)}` : '';
};
const n = (v) => fmt.num(v);
const one = (count, word, words) => `${n(count)} ${Number(count) === 1 ? word : words}`;

/** Three cells that light one after the other: something that arrives by itself. */
const Cells = () => (
  <span className="se-cells" aria-hidden="true">
    <span />
    <span />
    <span />
  </span>
);

/** A button that opens another tab of the screen. */
const Open = ({ show, tab, children, primary = false }) => (
  <button type="button" className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-ghost'}`} onClick={() => show(tab)}>
    {children}
    {primary && <Icon name="arrow-right" />}
  </button>
);

/** The health score on a dial, 0 at the left and 100 at the right. Without a score it says why; never a 0. */
function Gauge({ score, firstRun }) {
  const has = known(score);
  const value = has ? Math.min(100, Math.max(0, Math.round(Number(score)))) : 0;
  const r = 56;
  const c = 2 * Math.PI * r;
  return (
    <div
      className="se-gauge"
      role="meter"
      aria-label="Site health"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={has ? value : undefined}
      aria-valuetext={has ? `${value} out of 100` : 'Not scored yet'}
    >
      <svg viewBox="0 0 132 132" aria-hidden="true">
        <circle className="is-track" cx="66" cy="66" r={r} fill="none" strokeWidth="10" />
        {has && (
          <circle className="is-arc" cx="66" cy="66" r={r} fill="none" strokeWidth="10" strokeDasharray={`${(value / 100) * c} ${c}`} />
        )}
      </svg>
      <div className="se-gauge-in">
        {has ? (
          <>
            <strong>{value}</strong>
            <span className="muted">out of 100</span>
          </>
        ) : firstRun ? (
          <span className="muted">
            <Cells />
            Auditing
          </span>
        ) : (
          <span className="muted">No score yet</span>
        )}
      </div>
    </div>
  );
}

function Lead({ overview, firstRun, show }) {
  const audit = overview?.audit || null;
  const verdict = healthVerdict(audit?.score);
  const action = primaryAction(overview, { firstRun });
  const change = Number(audit?.change);
  return (
    <section className="se-lead" aria-label="Site health" data-state={audit ? 'ready' : firstRun ? 'waiting' : 'empty'}>
      <Gauge score={audit?.score} firstRun={firstRun} />
      <div className="se-lead-words">
        <div className="se-lead-tags">
          <h2>Site health</h2>
          {audit && <Badge tone={verdict.tone}>{verdict.label}</Badge>}
          {audit && Number.isFinite(change) && change !== 0 && (
            <span className={`se-delta ${change > 0 ? 'is-ok' : 'is-bad'}`}>
              {change > 0 ? '+' : ''}
              {change} points since the audit before
            </span>
          )}
        </div>
        <p className="se-standing">{standingSentence(overview, { firstRun })}</p>
        <div className="row">
          {action && (
            <Open show={show} tab={action.tab} primary>
              {action.label}
            </Open>
          )}
          {audit?.finished_at && <span className="muted se-note">Audited {when(audit.finished_at)}.</span>}
        </div>
      </div>
    </section>
  );
}

/** One figure: its name, the figure (or the words that stand for it), what it is set against, and one step. */
function Figure({ id, label, icon, state, value, text, sub, action, onAction, children }) {
  return (
    <div className="se-figure" data-figure={id} data-state={state}>
      <div className="se-figure-head">
        <h3>{label}</h3>
        <Icon name={icon} size={14} />
      </div>
      {state === 'data' ? (
        <div className="se-figure-value">{value}</div>
      ) : (
        <div className="se-figure-text">
          {state === 'waiting' && <Cells />}
          {text}
        </div>
      )}
      <p className="muted">{sub}</p>
      {children}
      {action && state === 'todo' && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

function Figures({ overview, firstRun, show }) {
  const { tracking, search, ai, backlinks } = overview || {};
  const states = figureStates(overview, { firstRun });
  const now = search?.totals?.current;
  const tracked = Number(tracking?.keywords) || 0;
  const position = (p) => (known(p) ? String(Math.round(Number(p) * 10) / 10) : 'unknown');
  return (
    <div className="se-figures">
      <Figure
        id="visibility"
        label="Search visibility"
        icon="gauge"
        state={states.visibility}
        value={`${tracking?.visibility_pct ?? 0}%`}
        text={
          states.visibility === 'waiting'
            ? tracked
              ? 'Checking positions'
              : 'Finding keywords'
            : tracked
              ? 'Not checked yet'
              : 'No keywords yet'
        }
        sub={
          states.visibility === 'data'
            ? Number(tracking.average_position) > 0
              ? `Average position ${position(tracking.average_position)} across ${one(tracked, 'keyword', 'keywords')}.`
              : `The website is not in the top 100 for ${tracked === 1 ? 'its followed keyword' : `any of its ${n(tracked)} followed keywords`} yet.`
            : states.visibility === 'waiting'
              ? 'The first analysis is finding the searches to follow. This fills in by itself.'
              : tracked
                ? `${one(tracked, 'keyword is', 'keywords are')} followed. A check of their positions fills this in.`
                : 'The share of clicks the website gets on the searches it follows.'
        }
        action={tracked ? 'Check positions' : 'Find keywords'}
        onAction={() => show('keywords')}
      />
      <Figure
        id="clicks"
        label="Clicks, 28 days"
        icon="search-check"
        state={states.clicks}
        value={n(now?.clicks)}
        text={states.clicks === 'waiting' ? 'Waiting for Google' : 'Not connected'}
        sub={
          states.clicks === 'data'
            ? `${n(now.impressions)} times shown, at average position ${position(now.position)}.`
            : states.clicks === 'waiting'
              ? 'Search Console is connected. Google has not reported yet; the clicks show here by themselves.'
              : 'Connect Google Search Console to see the real clicks from Google.'
        }
        action="Connect Search Console"
        onAction={() => show('console')}
      />
      <Figure
        id="ai"
        label="AI visibility"
        icon="bot"
        state={states.ai}
        value={`${ai?.score ?? 0}%`}
        text="Not asked yet"
        sub={
          states.ai === 'data'
            ? `Over ${one(ai.answers, 'AI answer', 'AI answers')} in the last 30 days.`
            : 'How often AI assistants name the brand when people ask about its market.'
        }
        action="Check AI visibility"
        onAction={() => show('ai')}
      >
        {states.ai === 'data' && (
          <div className="se-rates">
            <span>Named</span>
            <Meter value={Number(ai.mention_rate) || 0} of={100} tone="info" />
            <span className="num">{Number(ai.mention_rate) || 0}%</span>
            <span>Linked</span>
            <Meter value={Number(ai.citation_rate) || 0} of={100} tone="info" />
            <span className="num">{Number(ai.citation_rate) || 0}%</span>
          </div>
        )}
      </Figure>
      <Figure
        id="backlinks"
        label="Backlinks"
        icon="link"
        state={states.backlinks}
        value={n(backlinks?.backlinks)}
        text="Not looked up yet"
        sub={
          states.backlinks === 'data'
            ? `From ${one(backlinks.referring_domains, 'website', 'websites')}. Checked ${when(backlinks.fetched_at)}.`
            : 'The links from other websites to this one. The Backlinks tab looks them up.'
        }
        action="Open backlinks"
        onAction={() => show('backlinks')}
      />
    </div>
  );
}

/** A part with nothing to draw: one line and, at most, one button; never a tall empty card. */
function Quiet({ title, waiting = false, action, children }) {
  return (
    <div className="se-quiet" data-state={waiting ? 'waiting' : 'empty'}>
      <p>
        <strong>{title}</strong>
        {waiting && <Cells />}
        <span className="muted">{children}</span>
      </p>
      {action}
    </div>
  );
}

function Clicks({ search, show }) {
  if (!(search?.points || []).length)
    return (
      <Quiet
        title="Clicks from Google"
        waiting={Boolean(search?.connected)}
        action={
          !search?.connected && (
            <Open show={show} tab="console">
              Connect Search Console
            </Open>
          )
        }
      >
        {search?.connected
          ? 'Waiting for Google to report. The last 28 days are read every day and the chart draws itself.'
          : 'Connect Google Search Console to see the real clicks, times shown and positions.'}
      </Quiet>
    );
  return (
    <Panel
      title="Clicks from Google"
      hint={
        search.synced_at
          ? `The last 28 days, from Google Search Console. Updated ${when(search.synced_at)}.`
          : 'The last 28 days, from Google Search Console.'
      }
      actions={
        <Open show={show} tab="console">
          Search Console
        </Open>
      }
    >
      <Chart label="Clicks from Google" series={[{ label: 'Clicks', points: search.points.map((p) => ({ x: p.date, y: p.clicks })) }]} />
    </Panel>
  );
}

function Ranks({ tracking, firstRun, show }) {
  const total = Number(tracking?.keywords) || 0;
  if (!total)
    return (
      <Quiet
        title="Where the keywords rank"
        waiting={firstRun}
        action={
          !firstRun && (
            <Open show={show} tab="keywords">
              Find keywords
            </Open>
          )
        }
      >
        {firstRun
          ? 'Finding the searches to follow. They show here as soon as the first analysis has them.'
          : 'No keywords are followed yet. Follow the searches you want to be found for to see where the website ranks.'}
      </Quiet>
    );
  const rows = positionRows(tracking.positions, tracking.not_checked);
  const checked = Math.max(0, total - (Number(tracking.not_checked) || 0));
  const up = Number(tracking.movement?.up) || 0;
  const down = Number(tracking.movement?.down) || 0;
  return (
    <Panel
      title="Where the keywords rank"
      hint={
        checked
          ? `${one(total, 'keyword', 'keywords')} on Google, by the position of the website.`
          : `No check has run yet for the ${one(total, 'followed keyword', 'followed keywords')}.`
      }
      actions={
        <Open show={show} tab="keywords">
          Keywords
        </Open>
      }
    >
      <ul className="se-bands">
        {rows.map((r) => (
          <li key={r.key} data-band={r.key}>
            <span className={r.count ? '' : 'is-none'}>{r.label}</span>
            <Meter
              value={r.share}
              of={100}
              tone={r.key === 'top_3' || r.key === 'top_10' ? 'ok' : r.key === 'not_ranking' || r.key === 'not_checked' ? 'muted' : 'info'}
            />
            <span className={`num ${r.count ? '' : 'is-none'}`}>{n(r.count)}</span>
          </li>
        ))}
      </ul>
      {checked > 0 && (
        <p className="se-note">
          <Badge tone={up ? 'ok' : 'muted'}>{n(up)} moved up</Badge> <Badge tone={down ? 'bad' : 'muted'}>{n(down)} moved down</Badge> since
          the check before.
        </p>
      )}
    </Panel>
  );
}

function Wins({ wins, firstRun, show }) {
  const items = wins?.items || [];
  if (!(Number(wins?.total) > 0) || !items.length)
    return (
      <Quiet title="Quick wins" waiting={firstRun}>
        {firstRun
          ? 'Still reading the website. This fills in once the keywords are in.'
          : 'None yet. A search shows here once the website ranks between positions 4 and 20 for it.'}
      </Quiet>
    );
  return (
    <Panel
      title="Quick wins"
      hint="Searches where the website is close to the top three."
      actions={
        <Open show={show} tab="opportunities">
          See all {n(wins.total)}
        </Open>
      }
    >
      <ul className="se-list">
        {items.map((w) => (
          <li key={w.keyword}>
            <span className="se-two">
              <span>{w.keyword}</span>
              <span className="muted">{quickWinAdvice(w)}</span>
            </span>
            <span className="se-right se-two">
              <span>Position {known(w.position) ? Math.round(Number(w.position) * 10) / 10 : 'unknown'}</span>
              <span className="is-ok">+{n(w.potential_clicks)} clicks</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Decay({ decay, knownClicks, show }) {
  const items = decay?.items || [];
  if (!(Number(decay?.total) > 0) || !items.length)
    return (
      <Quiet title="Pages losing traffic">
        {knownClicks
          ? 'No page lost a meaningful share of its clicks.'
          : 'Not known yet. It needs the clicks Google reports for this website.'}
      </Quiet>
    );
  return (
    <Panel
      title="Pages losing traffic"
      hint="Pages that got fewer clicks than in the 28 days before."
      actions={
        <Open show={show} tab="opportunities">
          See all {n(decay.total)}
        </Open>
      }
    >
      <ul className="se-list">
        {items.map((d) => (
          <li key={d.key}>
            <span className="se-two">
              <span title={d.key}>{d.key}</span>
            </span>
            <span className="se-right se-two">
              <span>
                {n(d.previous_clicks)} to {n(d.clicks)} clicks
              </span>
              <span className="is-bad">
                {known(d.change_pct)
                  ? `${Math.round(Number(d.change_pct) * 100)}%`
                  : known(d.change)
                    ? `${Math.round(Number(d.change))}%`
                    : ''}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const OverviewSkeleton = () => (
  <div className="ok-stack" data-state="loading">
    <Skeleton height={172} />
    <Skeleton tiles={4} />
    <Skeleton card />
    <Skeleton rows={4} cols={3} />
  </div>
);

export default function OverviewTab({ site, show }) {
  const prices = useSeoPrices(site.id);
  const firstRun = seoFirstRunGoing(site);
  // (the first analysis is filling the page in: read again by itself until it is done; reading is free)
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/overview`), [site.id, site.onboarding?.status || null], {
    every: firstRun ? 10000 : 0,
  });
  return (
    <div className="ok-stack">
      <Load state={read} skeleton={<OverviewSkeleton />}>
        {(body) => {
          const data = itemOf(body) || {};
          const knownClicks = (data.search?.points || []).length > 0;
          return (
            <>
              <Lead overview={data} firstRun={firstRun} show={show} />
              <Figures overview={data} firstRun={firstRun} show={show} />
              <Authority site={site} authority={data.authority} />
              <Clicks search={data.search} show={show} />
              <Ranks tracking={data.tracking} firstRun={firstRun} show={show} />
              <Wins wins={data.quick_wins} firstRun={firstRun} show={show} />
              <Decay decay={data.decay} knownClicks={knownClicks} show={show} />
            </>
          );
        }}
      </Load>
      <Schedules site={site} prices={prices} rows={['positions', 'ai_answers']} />
    </div>
  );
}
