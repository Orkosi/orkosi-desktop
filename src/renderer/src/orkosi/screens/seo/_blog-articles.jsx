/**
 * _blog-articles.jsx — the articles of the blog: where published ones appear, what autopilot is doing, the ones
 * Orkosi is writing right now, then the list by state with a search, paging, and on each row what its state
 * allows (edit, open on the site, share, publish, unpublish, archive, delete).
 *
 *   GET /api/marketing/blog?product_slug&status&q&limit&offset   `{ data, page, meta: { counts, blog_url } }`
 *   POST /api/marketing/blog/:id/publish | unpublish | archive · DELETE /api/marketing/blog/:id
 *
 * Four outcomes, never mixed: reading (rows the shape of the list), refused (with the way to ask again), nothing
 * (no article yet, or none that matches) and the list.
 */
import { useEffect, useState } from 'react';
import { call } from '../../../desktop.js';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Empty,
  Icon,
  Load,
  Out,
  Panel,
  Picture,
  SearchBox,
  Skeleton,
  StatusBadge,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import AutopilotCard from './_blog-autopilot-card.jsx';
import { Share } from './_blog-dialogs.jsx';
import { actionsFor, statusBadgeOf, statusLine } from './_blog-helpers.js';
import { NOWHERE_NOTE, blogNowhere, ownBlogStatus } from './_blog-rules.js';
import { Runs, useBlogRuns } from './_blog-runs.jsx';
import BlogWhere from './_blog-where.jsx';
import { RowButton, hostOf } from './_parts.jsx';

const PAGE = 20;
const STATES = [
  { id: '', label: 'All' },
  { id: 'draft', label: 'Drafts' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'published', label: 'Published' },
  { id: 'archived', label: 'Archived' },
];

/** The line under a title: the one date that matters, the reading time, the views once it is out. */
function lineOf(a) {
  const parts = [statusLine(a, { day: fmt.date, time: fmt.time })];
  if (a.reading_time) parts.push(`${a.reading_time} min read`);
  if (a.status === 'published' && a.view_count !== null && a.view_count !== undefined)
    parts.push(`${fmt.num(a.view_count)} ${Number(a.view_count) === 1 ? 'view' : 'views'}`);
  if (a.status === 'published' && a.on_site && a.url) parts.push(`on ${hostOf(a.url)}`);
  return parts.join(', ');
}

const Slot = () => <span className="ok-slot" aria-hidden="true" />;

function Row({ article: a, withCovers, busy, onOpen, onShare, onAct, onDelete }) {
  const can = actionsFor(a.status);
  const own = ownBlogStatus(a);
  return (
    <li className="bl-article" data-status={a.status}>
      {withCovers && (
        <div className="bl-article-cover">{a.cover_image_url ? <Picture src={a.cover_image_url} alt="" /> : <Icon name="newspaper" />}</div>
      )}
      <div className="bl-article-words">
        <div className="bl-article-title">
          <button type="button" onClick={() => onOpen(a.id)}>
            {a.title}
          </button>
          <StatusBadge {...statusBadgeOf(a)} />
        </div>
        <span className="muted" title={own.problem || undefined}>
          {lineOf(a)}
        </span>
      </div>
      <div className="bl-article-right" aria-label={`Actions for ${a.title}`}>
        <RowButton icon="pen-line" label={`Edit: ${a.title}`} onClick={() => onOpen(a.id)} disabled={busy} />
        {/* every action has its place in every row, kept empty when the row does not have it, so they line up */}
        {a.status === 'published' && a.url && a.on_site !== false ? (
          <RowButton
            icon="external-link"
            label={`Open on your site: ${a.title}`}
            onClick={() => call('open:external', a.url).catch(() => {})}
          />
        ) : (
          <Slot />
        )}
        {can.share ? <RowButton icon="share-2" label={`Share: ${a.title}`} onClick={() => onShare(a)} disabled={busy} /> : <Slot />}
        {can.publish ? (
          <RowButton icon="send" label={`Publish now: ${a.title}`} onClick={() => onAct('publish', a)} disabled={busy} />
        ) : (
          <Slot />
        )}
        {can.unpublish ? (
          <RowButton
            icon="undo-2"
            label={`${a.status === 'scheduled' ? 'Cancel the schedule' : 'Unpublish'}: ${a.title}`}
            onClick={() => onAct('unpublish', a)}
            disabled={busy}
          />
        ) : (
          <Slot />
        )}
        {can.archive ? (
          <RowButton icon="archive" label={`Archive: ${a.title}`} onClick={() => onAct('archive', a)} disabled={busy} />
        ) : (
          <Slot />
        )}
        <RowButton icon="trash-2" label={`Delete: ${a.title}`} onClick={() => onDelete(a)} disabled={busy} />
      </div>
    </li>
  );
}

export default function ArticlesTab({ settings, reloadKey = 0, onOpen, onNew, onGenerate, onGo }) {
  const { product, toast } = useOrkosi();
  const [status, setStatus] = useState('');
  const [words, setWords] = useState('');
  const [offset, setOffset] = useState(0);
  const [sharing, setSharing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run } = useAct();
  const query = { product_slug: product.slug, limit: PAGE, offset, ...(status ? { status } : {}), ...(words ? { q: words } : {}) };
  const read = useLoad(() => api.get('/marketing/blog', query), [product.slug, status, words, offset, reloadKey]);
  const reload = read.reload;
  const runs = useBlogRuns(product.slug, { reloadKey, onWritten: () => reload(true) });

  const { counts = {}, blog_url: blogUrl } = read.data?.meta || {};
  const all = Object.values(counts).reduce((n, v) => n + Number(v || 0), 0);
  const total = totalOf(read.data) || 0;
  const items = read.data ? listOf(read.data) : [];
  const filtered = Boolean(status || words);
  // the last article of a page went: step back instead of showing an empty page
  const stranded = read.data !== undefined && !read.loading && !items.length && total > 0 && offset > 0;
  useEffect(() => {
    if (stranded) setOffset((cur) => Math.max(cur - PAGE, 0));
  }, [stranded]);
  const filter = (set) => (value) => {
    set(value);
    setOffset(0);
  };

  const act = async (kind, a) => {
    if (kind === 'publish') {
      const body = blogNowhere(settings) ? NOWHERE_NOTE : 'Everyone can read it on the website and on the connected blogs within a minute.';
      if (!(await confirm({ title: `Publish "${a.title}"?`, body, yes: 'Publish it' }))) return;
    }
    if (kind === 'unpublish' && a.status === 'published') {
      if (
        !(await confirm({ title: 'Take it off the website?', body: 'Its link stops working. It stays here as a draft.', yes: 'Unpublish' }))
      )
        return;
    }
    if (kind === 'delete') {
      const body =
        a.status === 'published'
          ? `"${a.title}" comes off your site and its link stops working.`
          : `"${a.title}" is removed from your articles.`;
      if (!(await confirm({ title: 'Delete this article?', body, yes: 'Delete the article', danger: true }))) return;
    }
    const words = {
      publish: 'Published.',
      unpublish: a.status === 'scheduled' ? 'Kept as a draft.' : 'Taken off the website.',
      archive: 'Archived.',
      delete: 'Deleted.',
    };
    setBusyId(a.id);
    try {
      const out = await run(
        () =>
          kind === 'delete'
            ? api.del(`/marketing/blog/${a.id}`)
            : api.post(`/marketing/blog/${a.id}/${kind}`, { product_slug: product.slug }),
        words[kind],
      );
      if (out) {
        if (out?.data?.site?.message) toast(out.data.site.message);
        reload(true);
      }
    } finally {
      setBusyId(null);
    }
  };

  const withCovers = items.some((a) => a.cover_image_url);
  return (
    <div className="ok-stack">
      {asking}
      {sharing && <Share article={sharing} max={settings?.limits?.share_accounts} onClose={() => setSharing(null)} />}
      <BlogWhere settings={settings} onPublishing={() => onGo('publishing')} onSettings={() => onGo('settings')} />
      <AutopilotCard onOpen={() => onGo('autopilot')} />
      <Runs jobs={runs.jobs} />
      <div className="se-bar">
        <Tabs
          items={STATES.map((s) => ({ ...s, count: read.data ? (s.id ? Number(counts[s.id]) || 0 : all) : undefined }))}
          value={status}
          onChange={filter(setStatus)}
          label="Which articles"
        />
        <SearchBox value={words} onChange={filter(setWords)} placeholder="Search by title" />
      </div>
      <Panel flush label="Articles">
        <Load
          state={read}
          skeleton={<Skeleton rows={4} cols={3} />}
          isEmpty={(b) => !listOf(b).length && !stranded}
          empty={
            filtered ? (
              <Empty icon="newspaper" title="No article matches">
                Try another state or a different search.
              </Empty>
            ) : runs.active ? (
              <p className="ok-none muted">The first article is being written. It appears here when it is done.</p>
            ) : (
              <Empty
                icon="newspaper"
                title="No article yet"
                action={
                  <div className="ok-actions">
                    <button type="button" className="btn btn-sm btn-primary" onClick={onNew}>
                      <Icon name="pencil" /> Write the first article
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onGenerate()}>
                      <Icon name="sparkles" /> Let Orkosi draft one
                    </button>
                  </div>
                }
              >
                Write your first article, or let Orkosi draft one from a keyword, an AI question or a competitor.
              </Empty>
            )
          }
        >
          {(body) => (
            <ul className={`bl-articles ${read.loading ? 'is-rereading' : ''}`}>
              {listOf(body).map((a) => (
                <Row
                  key={a.id}
                  article={a}
                  withCovers={withCovers}
                  busy={busyId === a.id}
                  onOpen={onOpen}
                  onShare={setSharing}
                  onAct={act}
                  onDelete={(row) => act('delete', row)}
                />
              ))}
            </ul>
          )}
        </Load>
      </Panel>
      <div className="se-bar">
        {total > PAGE ? (
          <nav className="se-inline" aria-label="Pages of articles">
            <button
              type="button"
              className="btn btn-sm"
              disabled={!offset || read.loading}
              onClick={() => setOffset(Math.max(0, offset - PAGE))}
            >
              <Icon name="chevron-left" /> Previous
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={offset + PAGE >= total || read.loading}
              onClick={() => setOffset(offset + PAGE)}
            >
              Next <Icon name="chevron-right" />
            </button>
            <span className="muted">
              {offset + 1} to {Math.min(offset + PAGE, total)} of {fmt.num(total)}
            </span>
          </nav>
        ) : (
          <span />
        )}
        {blogUrl && <Out href={blogUrl}>See the blog</Out>}
      </div>
    </div>
  );
}
