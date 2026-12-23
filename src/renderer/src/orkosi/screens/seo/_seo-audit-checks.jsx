/**
 * _seo-audit-checks.jsx — the parts of the Audit tab that read one audit: its score ring, the strip of its pages,
 * the checks by section (pass, warning, fail; the pages a failing check touches and the fix), a wall note, and
 * the catalogue of what an audit checks, with the weight of each check.
 *
 *   GET /api/marketing/seo/checks   { items: [{ id, category, title, weight }], categories }
 */
import { useMemo, useState } from 'react';
import { api } from '../../api.js';
import { Badge, Icon, Load, Modal, Out, Skeleton, Stats, fmt, useLoad } from '../../kit.jsx';
import { scoreTone } from './_parts.jsx';
import { auditSectionLabel, auditStatusLabel, auditTone, groupChecks, pathOf } from './_seo-model.js';

export const IN_FLIGHT = new Set(['queued', 'running', 'pending']);

/** The score as a ring; while the audit is in flight the ring turns instead of a figure. No score is not a zero. */
export function ScoreRing({ score, status }) {
  const has = score !== null && score !== undefined && Number.isFinite(Number(score));
  const value = has ? Math.round(Number(score)) : null;
  const r = 34;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(value);
  return (
    <div className={`se-ring ${tone ? `is-${tone}` : ''}`} role="img" aria-label={has ? `Score ${value} out of 100` : 'No score yet'}>
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle className="is-track" cx="40" cy="40" r={r} fill="none" strokeWidth="6" />
        {has && (
          <circle className="is-arc" cx="40" cy="40" r={r} fill="none" strokeWidth="6" strokeDasharray={`${(value / 100) * c} ${c}`} />
        )}
      </svg>
      <div className="se-ring-in">
        {IN_FLIGHT.has(status) ? <Icon name="loader-circle" className="spin" /> : <strong>{has ? value : '—'}</strong>}
        <span className="muted">of 100</span>
      </div>
    </div>
  );
}

/** The pages of the audit in four figures. */
export function SummaryStrip({ summary }) {
  const items = [
    ['Pages fine', summary?.pages_ok],
    ['Pages with issues', summary?.pages_with_issues],
    ['Issues to fix first', summary?.issues_high],
    ['Pages search engines may list', summary?.indexable_pages],
  ]
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([label, value]) => ({ label, value: fmt.num(value) }));
  if (!items.length) return null;
  return <Stats items={items} />;
}

const MAX_AFFECTED = 8;

/** "affects N pages", and the pages behind one failing check with its fix. */
function Affected({ issue }) {
  const [open, setOpen] = useState(false);
  const urls = Array.isArray(issue.affected) ? issue.affected : [];
  const count = Number(issue.count ?? urls.length);
  if (!count) return null;
  return (
    <div className="se-aff">
      <button
        type="button"
        className="btn btn-sm btn-ghost"
        aria-expanded={open}
        disabled={!urls.length && !issue.fix}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name={open ? 'chevron-down' : 'chevron-right'} /> Affects {fmt.num(count)} {count === 1 ? 'page' : 'pages'}
      </button>
      {open && urls.length > 0 && (
        <ul className="se-aff-list">
          {urls.slice(0, MAX_AFFECTED).map((u) => (
            <li key={u}>
              <Out href={u}>{pathOf(u)}</Out>
            </li>
          ))}
          {urls.length > MAX_AFFECTED && <li className="muted">and {urls.length - MAX_AFFECTED} more (see the Pages tab)</li>}
        </ul>
      )}
      {open && issue.fix && (
        <p className="se-fix-words">
          <strong>Fix: </strong>
          {issue.fix}
        </p>
      )}
    </div>
  );
}

function CheckGroup({ group, issuesById }) {
  const [open, setOpen] = useState(group.checks.some((c) => c.status === 'fail'));
  return (
    <div className="se-group" data-audit-section={group.category}>
      <button type="button" className="se-group-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} />
        <span className="se-group-name">{auditSectionLabel(group.category)}</span>
        <span className="se-group-counts">
          {group.counts.map((c) => (
            <Badge key={c.status} tone={auditTone(c.status)} status={c.status}>
              {c.label}
            </Badge>
          ))}
        </span>
      </button>
      {open && (
        <ul className="se-check-list">
          {group.checks.map((c, i) => {
            const id = c.id ?? c.key ?? c.check_id;
            const issue = issuesById.get(id);
            return (
              <li key={id || i} className="se-check">
                <Badge tone={auditTone(c.status)} status={c.status}>
                  {auditStatusLabel(c.status)}
                </Badge>
                <div className="se-two">
                  <span>{c.title || c.name || id}</span>
                  {(c.message || c.detail || c.description) && (
                    <span className="muted se-wrap">{c.message || c.detail || c.description}</span>
                  )}
                  {issue && c.status !== 'pass' && <Affected issue={issue} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Every check of the audit, by section, the ones that failed open. */
export function Checks({ audit }) {
  const checks = useMemo(() => audit?.checks || audit?.results?.checks || [], [audit]);
  const groups = useMemo(() => groupChecks(checks), [checks]);
  const issuesById = useMemo(() => new Map((audit?.issues || []).filter((it) => it?.check_id).map((it) => [it.check_id, it])), [audit]);
  if (!groups.length) return null;
  return (
    <div className="se-groups">
      {groups.map((group) => (
        <CheckGroup key={group.category} group={group} issuesById={issuesById} />
      ))}
    </div>
  );
}

/** What an audit looks at, before paying for one: each check with its weight, by section. */
export function ChecksCatalogue({ onClose }) {
  const read = useLoad(() => api.get('/marketing/seo/checks'), []);
  return (
    <Modal title="What an audit checks" onClose={onClose} wide>
      <Load state={read} skeleton={<Skeleton rows={6} cols={3} />}>
        {(body) => {
          const items = body?.items || [];
          const groups = groupChecks(items, body?.categories || []);
          const total = groups.reduce((a, g) => a + g.weight, 0);
          return (
            <div className="ok-stack">
              <p className="muted se-line">
                {items.length} checks across {groups.length} sections. Each check has a weight; the score is the weighted share of the
                checks that pass, per section and overall.
              </p>
              {groups.map((g) => (
                <div key={g.category} className="se-cat-group">
                  <div className="se-cat-head">
                    <strong>
                      {auditSectionLabel(g.category)} <span className="muted">({g.checks.length})</span>
                    </strong>
                    <span className="muted num">
                      weight {g.weight}
                      {total ? ` · ${Math.round((g.weight / total) * 100)}% of the score` : ''}
                    </span>
                  </div>
                  <ul className="se-check-list">
                    {g.checks.map((c) => (
                      <li key={c.id} className="se-check">
                        <span className="se-two">
                          <span>{c.title || c.id}</span>
                        </span>
                        <span className="muted num">weight {c.weight}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}
