/**
 * _seo-kw-parts.jsx — the pieces of the Keywords tab of SEO that say what is known: the cells of the table (a
 * position with its move, a figure or that none was read, a guess of the model marked as one), the state of a
 * position check (running with a bar, done with what it used, failed with why), and the detail of one keyword (its
 * position over time, its searches over the last year, who is in the results).
 *
 *   GET /api/marketing/seo/keywords/:kwId/rankings   `{ keyword, items: [{ date, position }] }`
 *   GET /api/marketing/seo/keywords/:kwId/detail     `{ data: { trend: [{ month, search_volume }], trend_change,
 *                                                      top_results: [{ position, url, domain, title, own }], results_date } }`
 *   (a press that spends goes through the area's one price gate, ./_price.jsx)
 */
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Chart, Columns, Icon, Load, Meter, Out, Panel, Skeleton, Table, fmt, useLoad } from '../../kit.jsx';
import { delta, figuresOf, positionWords, runShare, runWords, trendChange, trendPoints } from './_seo-kw-model.js';
import './seo-b.css';

/** The current position with its move since the check before, or the words of the state without a number. */
export function PositionCell({ keyword }) {
  const words = positionWords(keyword);
  if (words)
    return (
      <span className="muted" title={words.title} data-state={words.text}>
        {words.text}
      </span>
    );
  const moved = delta(keyword);
  const now = Number(keyword.current_position ?? keyword.position);
  if (!moved) return <span className="se-num">{now}</span>;
  return (
    <span className="se-num se-inline">
      {now}
      <span
        className={`se-delta ${moved.up ? 'is-up' : 'is-down'}`}
        title={`${moved.up ? 'Up' : 'Down'} ${moved.moved} since the check before`}
      >
        <Icon name={moved.up ? 'arrow-up' : 'arrow-down'} size={11} />
        {moved.moved}
      </span>
    </span>
  );
}

const NotRead = () => (
  <span className="muted" title="Search data has not been read for this keyword. Press Update search data.">
    Not read yet
  </span>
);
const Estimate = () => (
  <Badge
    tone="info"
    status="estimate"
    title="Estimated by the assistant that suggested this keyword. Update search data to replace it with a measured figure."
  >
    Estimate
  </Badge>
);

/** Monthly searches: the figure, or that none was read. Never a 0 that nobody measured. */
export function VolumeCell({ keyword }) {
  const { volume, estimate } = figuresOf(keyword);
  if (volume === null) return <NotRead />;
  return (
    <span className="se-num se-inline">
      {fmt.num(volume)} {estimate && <Estimate />}
    </span>
  );
}

/** Difficulty 0 to 100: the figure, marked when it is the model's low / medium / high and not a measurement. */
export function DifficultyCell({ keyword }) {
  const { difficulty, estimate } = figuresOf(keyword);
  if (difficulty === null) return <NotRead />;
  return (
    <span className="se-num se-inline">
      {difficulty} {estimate && <Estimate />}
    </span>
  );
}

/**
 * What a position check is doing, or how the last one ended. `run` is the server's view of it: `{ status, active,
 * total, done, charged_cents, since, finished_at, message, result }`; `joined`: this press joined a check already going.
 */
export function RefreshStatus({ run, joined = false }) {
  if (!run) return null;
  if (run.active)
    return (
      <div className="se-run" role="status" data-state="running">
        <p className="se-inline">
          <Icon name="loader-circle" className="spin" />
          Checking positions: {fmt.num(run.done)} of {fmt.num(run.total)} keywords. Started {fmt.ago(run.since)}.
        </p>
        <Meter value={runShare(run)} of={100} tone="ok" />
        <p className="muted">
          {joined ? 'A check was already running: this is the same one, nothing is charged twice. ' : ''}
          It runs in the background. You can leave this page; the positions show here as they are checked.
        </p>
      </div>
    );
  if (run.status === 'failed')
    return (
      <p className="se-run-end is-bad" role="status" data-state="failed">
        <Icon name="triangle-alert" />
        <span>
          The position check that started {fmt.ago(run.since)} did not finish. {run.message}{' '}
          {Number(run.charged_cents) > 0
            ? `${fmt.num(Math.round(run.charged_cents / 100))} credits were used for the keywords it did check.`
            : 'No credits were used.'}
        </span>
      </p>
    );
  return (
    <p className="se-run-end" role="status" data-state="done">
      <Icon name="circle-check" className="is-ok" />
      <span>
        Positions checked {fmt.ago(run.finished_at || run.since)}: {runWords(run)}.
      </span>
    </p>
  );
}

/** One keyword opened: its position at each check, its searches over the last year, and who is in the results. */
export function OneKeyword({ keyword }) {
  const ranks = useLoad(() => api.get(`/marketing/seo/keywords/${keyword.id}/rankings`), [keyword.id]);
  const detail = useLoad(() => api.get(`/marketing/seo/keywords/${keyword.id}/detail`), [keyword.id]);
  // (a check that did not find the website has no position: it is no point of the line, never a 0)
  const checks = listOf(ranks.data).filter((r) => r.position !== null && r.position !== undefined);
  const d = itemOf(detail.data) || {};
  const trend = trendPoints(d.trend);
  const change = trendChange(d.trend_change);
  return (
    <Columns>
      <Panel title={`"${keyword.keyword}" over time`} hint="The position at each check. Lower is better.">
        <Load state={ranks} skeleton={<Skeleton height={180} />}>
          {() =>
            checks.length ? (
              <Chart
                label={`Position of ${keyword.keyword}`}
                series={[{ label: 'Position', points: checks.map((r) => ({ x: r.date, y: r.position })) }]}
                format={(v) => String(Math.round(v))}
              />
            ) : (
              <p className="muted">It was not found in the results at any check so far.</p>
            )
          }
        </Load>
      </Panel>
      <Panel
        title="Searches a month"
        hint={
          trend.length && change !== null
            ? `${change > 0 ? 'Up' : 'Down'} ${fmt.pct(Math.abs(change), true)} over the last three months.`
            : 'The last twelve months.'
        }
      >
        <Load state={detail} skeleton={<Skeleton height={180} />}>
          {() =>
            trend.length ? (
              <Chart label={`Monthly searches for ${keyword.keyword}`} series={[{ label: 'Searches', points: trend }]} />
            ) : (
              <p className="muted">No search history for this keyword yet. Press Update search data to read the last twelve months.</p>
            )
          }
        </Load>
      </Panel>
      <Panel
        title="Who is in the results"
        hint={d.results_date ? `The first results on ${fmt.date(d.results_date)}.` : 'The first results of this search.'}
        flush
      >
        <Load
          state={detail}
          skeleton={<Skeleton rows={5} cols={2} />}
          isEmpty={(b) => !itemOf(b)?.top_results?.length}
          empty={<p className="ok-none muted">Not read yet. Check the positions to see who is in the results for this search.</p>}
        >
          {(body) => (
            <Table
              label="Who is in the results"
              rows={itemOf(body).top_results.slice(0, 10)}
              keyOf={(r) => `${r.position}-${r.url}`}
              cols={[
                { key: 'position', label: 'Position', align: 'right', width: 80 },
                {
                  key: 'domain',
                  label: 'Website',
                  render: (r) => (
                    <span className="se-two">
                      <span className="se-inline">
                        {r.url ? <Out href={r.url}>{r.title || r.domain}</Out> : r.title || r.domain}{' '}
                        {r.own && <Badge tone="ok">Yours</Badge>}
                      </span>
                      <span className="muted">{r.domain}</span>
                    </span>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
    </Columns>
  );
}
