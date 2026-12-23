/**
 * _blog-articles.jsx — the articles of the blog by state, with a search, and above them the ones Orkosi is writing.
 *
 *   GET /api/marketing/blog?product_slug&status&q&limit&offset   `{ data, page, meta: { counts, blog_url } }`
 *   GET /api/marketing/blog/jobs?product_slug                    the drafts being written: phase, words, progress
 */
import { useEffect, useRef, useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Load, Meter, Out, Panel, Rows, SearchBox, Tabs, fmt, toneOf, useLoad } from '../../kit.jsx';

const PAGE = 25;
const STATES = [
  { id: '', label: 'All' },
  { id: 'draft', label: 'Drafts' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'published', label: 'Published' },
  { id: 'archived', label: 'Archived' },
];

/** What there is to say about an article under its title. */
const whenWords = (a) =>
  a.status === 'published'
    ? `Published ${fmt.date(a.published_at)}`
    : a.status === 'scheduled'
      ? `Goes out ${fmt.time(a.scheduled_at)}`
      : `Changed ${fmt.ago(a.updated_at)}`;

/** The drafts being written now, and the ones that could not be written in the last day. */
function Writing({ jobs }) {
  if (!jobs.length) return null;
  return (
    <Panel title="Being written" hint="It takes a few minutes. You can leave this page.">
      {jobs.map((job) => (
        <div key={job.id} className="se-job">
          <strong>{job.title || 'A new article'}</strong>
          {job.status === 'failed' ? (
            <span className="se-bad">{job.error || 'It could not be written. Nothing was charged.'}</span>
          ) : (
            <>
              <span className="muted">{job.status === 'queued' ? 'Waiting its turn' : job.phase_description || fmt.words(job.phase)}</span>
              <Meter value={job.progress || 0} of={100} tone="ok" />
            </>
          )}
        </div>
      ))}
    </Panel>
  );
}

export default function ArticlesTab({ onOpen }) {
  const { product } = useOrkosi();
  const [status, setStatus] = useState('');
  const [words, setWords] = useState('');
  const [offset, setOffset] = useState(0);
  const query = { product_slug: product.slug, limit: PAGE, offset, ...(status ? { status } : {}), ...(words ? { q: words } : {}) };
  const read = useLoad(() => api.get('/marketing/blog', query), [product.slug, status, words, offset]);
  const jobs = useLoad(() => api.get('/marketing/blog/jobs', { product_slug: product.slug }), [product.slug], { every: 8000 });
  const running = listOf(jobs.data, 'jobs').filter((j) => j.status !== 'done');
  // (one fewer being written: its draft is in the list now)
  const before = useRef(0);
  const reload = read.reload;
  useEffect(() => {
    if (running.length < before.current) reload(true);
    before.current = running.length;
  }, [running.length, reload]);

  const { counts = {}, blog_url: blogUrl } = read.data?.meta || {};
  const all = Object.values(counts).reduce((n, v) => n + Number(v || 0), 0);
  const total = totalOf(read.data) || 0;
  const filter = (set) => (value) => {
    set(value);
    setOffset(0);
  };
  return (
    <div className="ok-stack">
      <Writing jobs={running} />
      <div className="se-bar">
        <Tabs
          items={STATES.map((s) => ({ ...s, count: read.data ? (s.id ? counts[s.id] : all) : undefined }))}
          value={status}
          onChange={filter(setStatus)}
          label="Which articles"
        />
        <SearchBox value={words} onChange={filter(setWords)} placeholder="Search the articles" />
      </div>
      <Panel flush label="Articles">
        <Load
          state={read}
          isEmpty={(b) => !listOf(b).length}
          empty={
            words || status ? (
              <p className="ok-none muted">No article matches.</p>
            ) : (
              <Empty icon="newspaper" title="No article yet">
                Write the first one, or let Orkosi draft it from a keyword or a question your customers ask.
              </Empty>
            )
          }
        >
          {(body) => (
            <Rows
              onOpen={(row) => onOpen(row.id)}
              items={listOf(body).map((a) => ({
                id: a.id,
                title: a.title,
                picture: a.cover_image_url || undefined,
                icon: 'file-text',
                sub: [whenWords(a), a.primary_keyword && `for "${a.primary_keyword}"`, a.view_count > 0 && `${fmt.num(a.view_count)} views`]
                  .filter(Boolean)
                  .join(' · '),
                right: <Badge tone={toneOf(a.status)}>{fmt.words(a.status)}</Badge>,
              }))}
            />
          )}
        </Load>
      </Panel>
      <div className="se-bar">
        {total > PAGE ? (
          <div className="se-inline">
            <button type="button" className="btn btn-sm" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
              Newer
            </button>
            <button type="button" className="btn btn-sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
              Older
            </button>
            <span className="muted">
              {offset + 1} to {Math.min(offset + PAGE, total)} of {fmt.num(total)}
            </span>
          </div>
        ) : (
          <span />
        )}
        {blogUrl && <Out href={blogUrl}>See the blog</Out>}
      </div>
    </div>
  );
}
