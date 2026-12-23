/**
 * _seo-pages.jsx — three tabs of SEO read from the last finished audit: the Plan (what to do, why and how), the
 * Pages it read with what is wrong on each, and the History of the score.
 *
 *   GET /api/marketing/seo/sites/:id/action-plan     `action_plan.plan`: `{ title, why, how, pages, effort, impact }`
 *   GET /api/marketing/seo/sites/:id/pages           the pages with their score, words, answer time and issues
 *   GET /api/marketing/seo/sites/:id/score-history   the score of each finished audit, oldest first
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Badge, Chart, Empty, Facts, Load, Modal, Out, Panel, Table, fmt, useLoad } from '../../kit.jsx';
import { numOr, scoreTone } from './_parts.jsx';

const LEVEL = { high: 'High', medium: 'Medium', low: 'Low' };

const NoAudit = ({ children }) => (
  <Empty icon="clipboard-check" title="No finished audit yet">
    {children}
  </Empty>
);

export function PlanTab({ site, show }) {
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/action-plan`), [site.id]);
  return (
    <Load
      state={read}
      isEmpty={(b) => !b?.action_plan?.plan?.length}
      empty={
        <Empty
          icon="list-checks"
          title="No plan yet"
          action={
            <button type="button" className="btn btn-sm" onClick={() => show('audit')}>
              Go to the audit
            </button>
          }
        >
          Each finished audit writes a plan: what to do first, why it matters and how.
        </Empty>
      }
    >
      {(body) => (
        <Panel title="What to do, in order" hint={`Written from the audit of ${fmt.date(body.finished_at)}.`} flush>
          {body.action_plan.plan.map((step, n) => {
            const pages = Array.isArray(step.pages) ? step.pages : [];
            return (
              <div key={step.title || n} className="se-issue">
                <div className="se-issue-head">
                  <span className="se-n">{n + 1}</span>
                  <strong>{step.title}</strong>
                  {step.impact && <Badge tone="info">Impact: {LEVEL[step.impact] || step.impact}</Badge>}
                  {step.effort && <Badge>Effort: {LEVEL[step.effort] || step.effort}</Badge>}
                </div>
                {step.why && <p className="muted">{step.why}</p>}
                {step.how && <p>{step.how}</p>}
                {pages.length > 0 && <div className="se-paths">{pages.slice(0, 6).join('  ')}</div>}
              </div>
            );
          })}
        </Panel>
      )}
    </Load>
  );
}

const ISSUE_TONE = { fail: ['bad', 'To fix'], warn: ['warn', 'Warning'] };

function OnePage({ page, onClose }) {
  return (
    <Modal title={page.title || page.path} hint={page.url} onClose={onClose} wide>
      <Facts
        items={[
          ['Score', numOr(page.score)],
          ['Title', page.title || 'None'],
          ['Description', page.description || 'None'],
          ['Main heading', page.h1 || 'None'],
          ['Words', numOr(page.word_count)],
          ['Answered in', page.response_ms ? `${fmt.num(page.response_ms)} ms` : null],
          ['Links to other pages of the website', numOr(page.internal_links)],
          ['Pictures without a description', numOr(page.images_missing_alt)],
          ['Search engines may list it', page.indexable === false ? 'No' : 'Yes'],
        ]}
      />
      <div>
        {(page.issues || []).map((issue, n) => (
          <div key={issue.check_id || n} className="se-issue">
            <div className="se-issue-head">
              <Badge tone={ISSUE_TONE[issue.status]?.[0]}>{ISSUE_TONE[issue.status]?.[1] || fmt.words(issue.status)}</Badge>
              <strong>{issue.title}</strong>
            </div>
            {issue.details && <p className="muted">{issue.details}</p>}
          </div>
        ))}
        {!page.issues?.length && <p className="muted">Nothing to fix on this page.</p>}
      </div>
      {page.url && <Out href={page.url}>Open the page</Out>}
    </Modal>
  );
}

export function PagesTab({ site }) {
  const [open, setOpen] = useState(null);
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/pages`, { limit: 100 }), [site.id]);
  return (
    <>
      {open && <OnePage page={open} onClose={() => setOpen(null)} />}
      <Load
        state={read}
        isEmpty={(b) => !listOf(b).length}
        empty={<NoAudit>The pages an audit reads are listed here, each with what to fix on it.</NoAudit>}
      >
        {(body) => (
          <Panel title="Pages" hint={`${fmt.num(body.total ?? listOf(body).length)} read. Press one to see what to fix on it.`} flush>
            <Table
              label="Pages"
              rows={listOf(body)}
              keyOf={(p) => p.path || p.url}
              onRow={setOpen}
              cols={[
                {
                  key: 'path',
                  label: 'Page',
                  render: (p) => (
                    <span className="se-two">
                      <span>{p.title || 'No title'}</span>
                      <span className="muted">{p.path}</span>
                    </span>
                  ),
                },
                {
                  key: 'score',
                  label: 'Score',
                  align: 'right',
                  render: (p) => <Badge tone={scoreTone(p.score)}>{numOr(p.score, 'None')}</Badge>,
                },
                { key: 'issues', label: 'To look at', align: 'right', render: (p) => (p.issues || []).length },
                { key: 'word_count', label: 'Words', align: 'right', render: (p) => numOr(p.word_count) },
                {
                  key: 'response_ms',
                  label: 'Answered in',
                  align: 'right',
                  render: (p) => (p.response_ms ? `${fmt.num(p.response_ms)} ms` : ''),
                },
              ]}
            />
          </Panel>
        )}
      </Load>
    </>
  );
}

/** The score of each finished audit over time, and the list. */
export function HistoryTab({ site }) {
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/score-history`, { limit: 30 }), [site.id]);
  return (
    <Load
      state={read}
      isEmpty={(b) => listOf(b).length === 0}
      empty={<NoAudit>The score of each audit is kept here, so you can see the website improve.</NoAudit>}
    >
      {(body) => (
        <div className="ok-stack">
          <Panel title="Score over time">
            <Chart
              label="Score over time"
              series={[{ label: 'Score', points: listOf(body).map((r) => ({ x: r.at, y: r.score })) }]}
              format={(v) => String(Math.round(v))}
            />
          </Panel>
          <Panel title="Finished audits" flush>
            <Table
              label="Finished audits"
              rows={[...listOf(body)].reverse()}
              keyOf={(r, n) => r.audit_id ?? n}
              cols={[
                { key: 'at', label: 'When', render: (r) => fmt.time(r.at) },
                { key: 'score', label: 'Score', align: 'right', render: (r) => numOr(r.score) },
                { key: 'pages_crawled', label: 'Pages read', align: 'right', render: (r) => numOr(r.pages_crawled) },
              ]}
            />
          </Panel>
        </div>
      )}
    </Load>
  );
}
