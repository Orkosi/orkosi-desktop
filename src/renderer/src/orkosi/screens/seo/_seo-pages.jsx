/**
 * _seo-pages.jsx — two tabs of SEO read from the last finished audit: the Pages it read (All, With issues, Not
 * indexable; each with its result, its title and how long it is, its words and what to fix on it), and the History
 * of the score. The Plan tab lives in _seo-plan.jsx and is exported from here too, so seo.jsx keeps its one import.
 *
 *   GET /api/marketing/seo/sites/:id/pages           { items, total, finished_at }: the pages with their issues
 *   GET /api/marketing/seo/sites/:id/score-history   { items: [{ audit_id, score, pages_crawled, at }], current, best }
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Badge, Chart, Empty, Facts, Icon, Load, Modal, Out, Panel, Skeleton, Stats, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { numOr, scoreTone } from './_parts.jsx';
import { auditStatusLabel, auditTone, pageStatus, pathOf, seoFirstRunGoing } from './_seo-model.js';
import { lengthNote } from './_seo-plan-model.js';

export { default as PlanTab } from './_seo-plan.jsx';

const NoAudit = ({ children, firstRun, coming }) =>
  firstRun ? (
    <p className="se-banner">
      <Icon name="loader-circle" className="spin" /> {coming}
    </p>
  ) : (
    <Empty icon="clipboard-check" title="No finished audit yet">
      {children}
    </Empty>
  );

const FILTERS = [
  ['all', 'All'],
  ['issues', 'With issues'],
  ['noindex', 'Not indexable'],
];

function OnePage({ page, onClose }) {
  const issues = page.issues || [];
  return (
    <Modal title={page.title || pathOf(page.url || page.path)} hint={page.url} onClose={onClose} wide>
      <Facts
        items={[
          [
            'Result',
            <Badge key="r" tone={auditTone(page._status)}>
              {auditStatusLabel(page._status)}
            </Badge>,
          ],
          ['Score', numOr(page.score, 'None')],
          ['Title', page.title || 'Missing'],
          ['Description', page.description || 'Missing'],
          ['Main heading', page.h1 || 'None'],
          ['Headings H1', page.h1_count ?? (page.h1 ? 1 : 0)],
          ['Words', numOr(page.word_count)],
          ['Answered in', page.response_ms ? `${fmt.num(page.response_ms)} ms` : null],
          ['HTTP status', page.status ?? null],
          ['Canonical', page.canonical || null],
          ['Links to other pages of the website', numOr(page.internal_links)],
          [
            'Pictures',
            page.images !== undefined
              ? `${fmt.num(page.images)}${page.images_missing_alt ? `, ${fmt.num(page.images_missing_alt)} without a description` : ''}`
              : numOr(page.images_missing_alt)
                ? `${fmt.num(page.images_missing_alt)} without a description`
                : null,
          ],
          ['Search engines may list it', page.indexable === false ? 'No' : 'Yes'],
        ]}
      />
      <div>
        {issues.map((issue, i) => (
          <div key={issue.check_id || i} className="se-issue">
            <div className="se-issue-head">
              <Badge tone={auditTone(issue.status)}>{auditStatusLabel(issue.status)}</Badge>
              <strong>{issue.title || issue.check_id}</strong>
            </div>
            {issue.details && <p className="muted">{issue.details}</p>}
          </div>
        ))}
        {!issues.length && <p className="muted">Nothing to fix on this page.</p>}
      </div>
      {page.url && <Out href={page.url}>Open the page</Out>}
    </Modal>
  );
}

export function PagesTab({ site }) {
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState('all');
  const firstRun = seoFirstRunGoing(site);
  const read = useLoad(
    () => api.get(`/marketing/seo/sites/${site.id}/pages`, { limit: 100 }),
    [site.id, site.onboarding?.status || null, site.last_score],
  );
  return (
    <>
      {open && <OnePage page={open} onClose={() => setOpen(null)} />}
      <Load
        state={read}
        skeleton={<Skeleton rows={6} cols={5} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <NoAudit firstRun={firstRun} coming="Reading the pages. Every page the first audit reads appears here.">
            The pages an audit reads are listed here, each with what to fix on it.
          </NoAudit>
        }
      >
        {(body) => {
          const rows = listOf(body).map((p) => ({ ...p, _status: pageStatus(p), _path: p.path || pathOf(p.url) }));
          const counts = {
            all: rows.length,
            issues: rows.filter((p) => p._status !== 'pass').length,
            noindex: rows.filter((p) => p.indexable === false).length,
          };
          const shown = rows.filter((p) =>
            filter === 'issues' ? p._status !== 'pass' : filter === 'noindex' ? p.indexable === false : true,
          );
          return (
            <Panel
              title="Pages"
              hint={`${fmt.num(body.total ?? rows.length)} read in the latest audit. Press one to see what to fix on it.`}
              flush
            >
              <div className="se-pad">
                <Tabs
                  items={FILTERS.map(([id, label]) => ({ id, label, count: counts[id] }))}
                  value={filter}
                  onChange={setFilter}
                  label="Which pages"
                />
              </div>
              <Table
                label="Pages"
                rows={shown}
                keyOf={(p) => p.url || p._path}
                onRow={setOpen}
                empty="Nothing matches this filter. Good news if you were looking for problems."
                cols={[
                  {
                    key: 'path',
                    label: 'Page',
                    render: (p) => (
                      <span className="se-two">
                        <span>{p._path}</span>
                        {p.indexable === false && <span className="muted">not indexable</span>}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    label: 'Result',
                    render: (p) => <Badge tone={auditTone(p._status)}>{auditStatusLabel(p._status)}</Badge>,
                  },
                  {
                    key: 'title',
                    label: 'Title',
                    render: (p) => {
                      const note = lengthNote('title', p.title);
                      const bad = note.fit === 'empty' || note.fit === 'long';
                      return (
                        <span className="se-two">
                          <span className={p.title ? '' : 'muted'}>{p.title || 'Missing'}</span>
                          <span className={bad ? 'se-bad se-note' : 'muted'}>
                            {note.count} characters{note.fit === 'long' ? ', too long' : ''}
                          </span>
                        </span>
                      );
                    },
                  },
                  {
                    key: 'description_length',
                    label: 'Description',
                    align: 'right',
                    render: (p) => {
                      const len = p.description_length ?? (p.description ? p.description.length : 0);
                      return len > 0 ? `${len} ch.` : <span className="se-bad se-note">Missing</span>;
                    },
                  },
                  { key: 'h1_count', label: 'H1', align: 'right', render: (p) => p.h1_count ?? (p.h1 ? 1 : 0) },
                  { key: 'word_count', label: 'Words', align: 'right', render: (p) => numOr(p.word_count) },
                  { key: 'issues', label: 'Issues', align: 'right', render: (p) => (p.issues || []).length },
                ]}
              />
            </Panel>
          );
        }}
      </Load>
    </>
  );
}

/** The score of each finished audit over time, and the list. */
export function HistoryTab({ site }) {
  const firstRun = seoFirstRunGoing(site);
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/score-history`, { limit: 30 }), [site.id, site.last_score]);
  return (
    <Load
      state={read}
      skeleton={
        <div className="ok-stack" data-state="loading">
          <Skeleton tiles={2} />
          <Skeleton height={180} />
        </div>
      }
      isEmpty={(b) => listOf(b).length === 0}
      empty={
        <NoAudit firstRun={firstRun} coming="The first audit is running. Its score is the first point of the history.">
          The score of each audit is kept here, so you can see the website improve.
        </NoAudit>
      }
    >
      {(body) => {
        const items = listOf(body);
        const current = body.current ?? items[items.length - 1]?.score;
        const best = body.best ?? Math.max(...items.map((r) => Number(r.score) || 0));
        return (
          <div className="ok-stack">
            <Stats
              items={[
                { label: 'Score now', value: `${fmt.num(current)}/100`, tone: scoreTone(current) },
                { label: 'Best so far', value: `${fmt.num(best)}/100` },
                { label: 'Finished audits', value: fmt.num(items.length) },
              ]}
            />
            <Panel title="Score over time" hint="One point per finished audit.">
              <Chart
                label="Score over time"
                series={[{ label: 'Score', points: items.map((r) => ({ x: r.at, y: r.score })) }]}
                format={(v) => String(Math.round(v))}
              />
            </Panel>
            <Panel title="Finished audits" flush>
              <Table
                label="Finished audits"
                rows={[...items].reverse()}
                keyOf={(r, i) => r.audit_id ?? i}
                cols={[
                  { key: 'at', label: 'When', render: (r) => fmt.time(r.at) },
                  {
                    key: 'score',
                    label: 'Score',
                    align: 'right',
                    render: (r) => <Badge tone={scoreTone(r.score)}>{numOr(r.score)}</Badge>,
                  },
                  { key: 'pages_crawled', label: 'Pages read', align: 'right', render: (r) => numOr(r.pages_crawled) },
                ]}
              />
            </Panel>
          </div>
        );
      }}
    </Load>
  );
}
