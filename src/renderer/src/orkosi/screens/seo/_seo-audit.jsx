/**
 * _seo-audit.jsx — the Audit tab of SEO: the latest audit (score by category, pages read, when), what it advises
 * most urgent first, and the button that runs a new audit, which states its price and asks first.
 *
 *   GET  /api/marketing/seo/sites/:id/audits            the audits, newest first (queued, running, done, failed)
 *   GET  /api/marketing/seo/sites/:id/recommendations   `{ audit_id, score, finished_at, items }` of the last finished one
 *   POST /api/marketing/seo/sites/:id/audit             202 `{ audit, queue, price_cents }`; `already_running` when one waits
 */
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Meter, Panel, Table, fmt, toneOf, useAct, useLoad } from '../../kit.jsx';
import { inBrackets, numOr, scoreTone, useSeoPrices, useSpend } from './_parts.jsx';

const PRIORITY = { high: ['bad', 'Fix first'], medium: ['warn', 'Worth fixing'], low: ['muted', 'Minor'] };
const CATEGORY_WORDS = {
  technical: 'Technical',
  content: 'Content',
  meta: 'Titles and descriptions',
  performance: 'Speed',
  links: 'Links',
  mobile: 'Mobile',
  social: 'Social sharing',
};

/** A number, or `{ score }`, as the server writes a category's score. */
const scoreOf = (v) => (v && typeof v === 'object' ? v.score : v);

function Categories({ scores }) {
  const rows = Object.entries(scores || {})
    .map(([key, v]) => [key, scoreOf(v)])
    .filter(([, v]) => scoreTone(v));
  if (!rows.length) return <p className="muted">This audit kept no score by category.</p>;
  return (
    <div className="se-cats">
      {rows.map(([key, v]) => (
        <div key={key} className="se-cat">
          <span>{CATEGORY_WORDS[key] || fmt.words(key)}</span>
          <Meter value={v} of={100} tone={scoreTone(v)} />
          <span className="num">{Math.round(v)}</span>
        </div>
      ))}
    </div>
  );
}

function Issue({ item }) {
  const paths = Array.isArray(item.affected_paths) ? item.affected_paths : [];
  const [tone, words] = PRIORITY[item.priority] || ['muted', fmt.words(item.priority)];
  return (
    <div className="se-issue">
      <div className="se-issue-head">
        <Badge tone={tone}>{words}</Badge>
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
  const [ask, asking] = useSpend();
  const { run, busy } = useAct();
  const prices = useSeoPrices(site.id);
  const audits = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/audits`, { limit: 10 }), [site.id], { every: 10000 });
  const rows = listOf(audits.data);
  const waiting = rows.find((a) => a.status === 'queued' || a.status === 'running') || null;
  const lastDone = rows.find((a) => a.status === 'done') || null;
  // (the advice belongs to the last finished audit: read again when another one finishes)
  const advice = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/recommendations`), [site.id, lastDone?.id]);
  const price = prices.action('audit');

  const start = async () => {
    const yes = await ask({
      title: 'Run a new audit?',
      body: `Orkosi reads the pages of ${site.url} again and scores them.`,
      yes: 'Run the audit',
      price,
      balance: prices.balance,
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
    onChanged();
  };

  const hint = waiting
    ? `An audit is ${waiting.status === 'running' ? 'running' : 'waiting its turn'}, asked for ${fmt.ago(waiting.created_at)}.`
    : lastDone
      ? `Finished ${fmt.ago(lastDone.finished_at)}, ${fmt.num(lastDone.pages_crawled)} pages read.`
      : undefined;

  return (
    <div className="ok-stack">
      {asking}
      <Panel
        title="Latest audit"
        hint={hint}
        actions={
          <button type="button" className="btn btn-sm btn-primary" disabled={busy || Boolean(waiting) || !prices.ready} onClick={start}>
            <Icon name="clipboard-check" /> Run audit{inBrackets(price)}
          </button>
        }
      >
        <Load
          state={audits}
          isEmpty={(b) => listOf(b).length === 0}
          empty={
            <Empty icon="clipboard-check" title="No audit yet">
              Run one to see where the website stands and what to fix first.
            </Empty>
          }
        >
          {() => (
            <>
              {rows[0].status === 'failed' && (
                <p className="se-banner is-bad">
                  <Icon name="circle-alert" /> The last audit failed: {rows[0].error || 'the website could not be read.'}
                </p>
              )}
              {lastDone ? (
                <Categories scores={lastDone.category_scores} />
              ) : (
                waiting && <p className="muted">The first audit is on its way.</p>
              )}
            </>
          )}
        </Load>
      </Panel>
      <Panel title="What to fix" hint="Most urgent first, from the last finished audit." flush>
        <Load
          state={advice}
          isEmpty={(b) => listOf(b).length === 0}
          empty={<p className="ok-none muted">Nothing to fix was found, or no audit has finished yet.</p>}
        >
          {(body) => listOf(body).map((item, n) => <Issue key={item.check_id || n} item={item} />)}
        </Load>
      </Panel>
      {rows.length > 1 && (
        <Panel title="Earlier audits" flush>
          <Table
            label="Earlier audits"
            rows={rows.slice(1)}
            cols={[
              { key: 'created_at', label: 'When', render: (a) => fmt.time(a.created_at) },
              { key: 'status', label: 'State', render: (a) => <Badge tone={toneOf(a.status)}>{fmt.words(a.status)}</Badge> },
              { key: 'score', label: 'Score', align: 'right', render: (a) => numOr(a.score) },
              { key: 'pages_crawled', label: 'Pages read', align: 'right', render: (a) => numOr(a.pages_crawled) },
            ]}
          />
        </Panel>
      )}
    </div>
  );
}
