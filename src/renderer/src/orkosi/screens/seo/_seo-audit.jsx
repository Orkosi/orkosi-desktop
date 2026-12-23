/**
 * _seo-audit.jsx — the Audit tab of SEO: the latest audit with its score, its pages, every check by section (the
 * pages a failing check touches and the fix), what it advises most urgent first, and the button that runs a new
 * audit, which states its price and asks first. An audit in flight is read again every 3 s until it ends; an idle
 * tab reads nothing again.
 *
 *   GET  /api/marketing/seo/sites/:id/audits            the audits, newest first (queued, running, done, failed)
 *   GET  /api/marketing/seo/audits/:auditId             { audit (checks, issues, summary), queue: { ahead, attempts } }
 *   GET  /api/marketing/seo/sites/:id/recommendations   `{ items }` of the last finished one
 *   POST /api/marketing/seo/sites/:id/audit             202 `{ audit, queue, price_cents }`; `already_running` when one waits
 */
import { useEffect, useRef, useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Meter, Panel, Skeleton, StatusBadge, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { numOr, scoreTone, useSeoPrices } from './_parts.jsx';
import { PricedButton, usePaidAsk } from './_price.jsx';
import { Checks, ChecksCatalogue, IN_FLIGHT, ScoreRing, SummaryStrip } from './_seo-audit-checks.jsx';
import { WallNote } from './_seo-start.jsx';
import { auditPriorityLabel, auditQueueNote, auditSectionLabel, auditTone, auditWalledNote, seoFirstRunGoing } from './_seo-model.js';

/** A number, or `{ score }`, as the server writes a category's score. */
const scoreOf = (v) => (v && typeof v === 'object' ? v.score : v);

function Categories({ scores }) {
  const rows = Object.entries(scores || {})
    .map(([key, v]) => [key, scoreOf(v)])
    .filter(([, v]) => scoreTone(v));
  if (!rows.length) return null;
  return (
    <div className="se-cats">
      {rows.map(([key, v]) => (
        <div key={key} className="se-cat">
          <span>{auditSectionLabel(key)}</span>
          <Meter value={v} of={100} tone={scoreTone(v)} />
          <span className="num">{Math.round(v)}</span>
        </div>
      ))}
    </div>
  );
}

function Issue({ item }) {
  const paths = Array.isArray(item.affected_paths) ? item.affected_paths : [];
  return (
    <div className="se-issue">
      <div className="se-issue-head">
        <Badge tone={auditTone(item.priority)}>{auditPriorityLabel(item.priority)}</Badge>
        <strong>{item.title}</strong>
        {item.count > 1 && <span className="muted">{fmt.num(item.count)} pages</span>}
      </div>
      {item.details && <p className="muted">{item.details}</p>}
      {item.description && <p>{item.description}</p>}
      {paths.length > 0 && (
        <div className="se-paths">
          {paths.slice(0, 4).join('  ')}
          {paths.length > 4 ? `  and ${paths.length - 4} more` : ''}
        </div>
      )}
    </div>
  );
}

export default function AuditTab({ site, onChanged }) {
  const { toast } = useOrkosi();
  const prices = useSeoPrices(site.id);
  const paid = usePaidAsk(prices);
  const { run, busy } = useAct();
  const [catalogue, setCatalogue] = useState(false);
  const firstRun = seoFirstRunGoing(site);
  const audits = useLoad(
    () => api.get(`/marketing/seo/sites/${site.id}/audits`, { limit: 10 }),
    [site.id, site.onboarding?.status || null],
  );
  const rows = listOf(audits.data);
  const latestId = rows[0]?.id;
  const listStatus = rows[0]?.status;
  // the latest audit in full: its checks, its pages and, while it waits, its place in the queue
  const [detailStatus, setDetailStatus] = useState(null);
  const inFlight = IN_FLIGHT.has(detailStatus || listStatus);
  const detail = useLoad(() => api.get(`/marketing/seo/audits/${latestId}`), [latestId], { skip: !latestId, every: inFlight ? 3000 : 0 });
  const current = detail.data?.audit || (latestId ? rows[0] : null) || null;
  const queue = detail.data?.queue || null;
  // (when the audit in flight ends, the list, the advice and the page's score are read again, once)
  const was = useRef(null);
  const status = current?.status || null;
  const reloadAudits = audits.reload;
  useEffect(() => {
    setDetailStatus(status);
    if (was.current && IN_FLIGHT.has(was.current) && status && !IN_FLIGHT.has(status)) {
      reloadAudits(true);
      onChanged?.();
    }
    was.current = status;
  }, [status, reloadAudits, onChanged]);
  const lastDone = rows.find((a) => a.status === 'done') || null;
  const advice = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/recommendations`), [site.id, lastDone?.id]);

  const start = async () => {
    const yes = await paid.askAtPress({
      pick: (p) => p.actions?.audit,
      title: 'Run a new audit?',
      yes: 'Run the audit',
      effects: [
        `The pages of ${site.url} are read again, page by page, and scored`,
        'The action plan is written again from what is found',
        'It runs in the background and takes a few minutes',
      ],
    });
    if (!yes) return;
    const out = await run(() => api.post(`/marketing/seo/sites/${site.id}/audit`, {}));
    if (!out) return;
    toast(
      out.already_running
        ? 'An audit of this website is already on its way.'
        : 'The audit is on its way. The score appears here when it is done.',
      'ok',
    );
    audits.reload(true);
    prices.reload();
  };

  const blocked = status === 'failed' ? current?.summary?.blocked : null;
  const hint = inFlight
    ? `An audit is ${status === 'running' ? 'running' : 'waiting its turn'}, asked for ${fmt.ago(current?.created_at)}.`
    : current?.finished_at
      ? `Finished ${fmt.ago(current.finished_at)}${current.pages_crawled !== null && current.pages_crawled !== undefined ? `, ${fmt.num(current.pages_crawled)} pages read` : ''}.`
      : 'Reads every page it can find, up to your plan, and checks about 40 things.';
  const label = !inFlight ? 'Run audit' : status === 'running' ? 'Running' : queue?.ahead > 0 ? `Queued (${queue.ahead} ahead)` : 'Queued';

  return (
    <div className="ok-stack">
      {paid.asking}
      {catalogue && <ChecksCatalogue onClose={() => setCatalogue(false)} />}
      <Panel
        title="Site audit"
        hint={hint}
        actions={
          <>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCatalogue(true)}>
              What is checked?
            </button>
            <PricedButton
              prices={prices}
              price={prices.action('audit')}
              label={label}
              bare={inFlight}
              icon={inFlight ? 'loader-circle' : 'clipboard-check'}
              primary
              disabled={busy || inFlight}
              onPress={start}
            />
          </>
        }
      >
        <Load
          state={audits}
          skeleton={<Skeleton height={96} />}
          isEmpty={(b) => listOf(b).length === 0}
          empty={
            firstRun ? (
              <p className="se-banner">
                <Icon name="loader-circle" className="spin" /> The first audit is starting. Its score and what to fix show here.
              </p>
            ) : (
              <Empty icon="clipboard-check" title="No audit yet">
                Run one to see where the website stands and what to fix first.
              </Empty>
            )
          }
        >
          {() => (
            <div className="se-audit-lead">
              <ScoreRing score={current?.score} status={status} />
              <div className="ok-stack se-audit-words">
                <div className="se-inline">
                  <StatusBadge status={status || 'done'} />
                  {current?.pages_crawled !== null && current?.pages_crawled !== undefined && (
                    <span className="muted">{fmt.num(current.pages_crawled)} pages read</span>
                  )}
                  {current?.trigger === 'onboarding' && <span className="muted">from the first analysis</span>}
                  {current?.trigger === 'scheduled' && <span className="muted">on its own</span>}
                </div>
                {inFlight && <p className="se-note">{auditQueueNote(status, queue)}</p>}
                {inFlight && !Object.keys(current?.category_scores || {}).length && (
                  <p className="se-note">The results appear here as soon as the pages are read.</p>
                )}
                {auditWalledNote(current?.summary?.walled) && <p className="se-note">{auditWalledNote(current.summary.walled)}</p>}
                {status === 'failed' && current?.error && !blocked && <p className="se-bad">The last audit failed: {current.error}</p>}
                <Categories scores={current?.category_scores} />
                <WallNote blocked={blocked} />
              </div>
            </div>
          )}
        </Load>
      </Panel>
      {current?.summary && !inFlight && <SummaryStrip summary={current.summary} />}
      {latestId && detail.loading && !detail.data && <Skeleton rows={4} cols={2} />}
      {(current?.checks || []).length > 0 && (
        <Panel title="Checks" hint="Every check of the latest audit, by section. The ones that failed are open." flush>
          <Checks audit={current} />
        </Panel>
      )}
      <Panel title="What to fix" hint="Most urgent first, from the last finished audit." flush>
        <Load
          state={advice}
          skeleton={<Skeleton lines={4} className="se-pad" />}
          isEmpty={(b) => listOf(b).length === 0}
          empty={
            <p className="ok-none muted">{lastDone ? 'Nothing to fix was found.' : 'The advice shows here once an audit has finished.'}</p>
          }
        >
          {(body) => listOf(body).map((item, i) => <Issue key={item.check_id || i} item={item} />)}
        </Load>
      </Panel>
      {rows.length > 1 && (
        <Panel title="Earlier audits" flush>
          <Table
            label="Earlier audits"
            rows={rows.slice(1)}
            cols={[
              { key: 'created_at', label: 'When', render: (a) => fmt.time(a.created_at) },
              { key: 'status', label: 'State', render: (a) => <StatusBadge status={a.status} /> },
              { key: 'score', label: 'Score', align: 'right', render: (a) => numOr(a.score, 'None') },
              { key: 'pages_crawled', label: 'Pages read', align: 'right', render: (a) => numOr(a.pages_crawled, '') },
            ]}
          />
        </Panel>
      )}
    </div>
  );
}
