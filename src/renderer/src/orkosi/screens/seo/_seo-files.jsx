/**
 * _seo-files.jsx — two tabs of SEO about what search engines are given: the Meta tags (the title and description of
 * each page, written or drafted, then put on the website by one task), and the Sitemap and site files (robots.txt,
 * llms.txt, humans.txt: what is there, what is wrong, and new ones to copy).
 *
 *   GET    /api/marketing/seo/sites/:id/meta-tags             the saved ones, `limits`, and `on_site` of each
 *   PUT|DELETE /api/marketing/seo/sites/:id/meta-tags/:path   `{ title, description }`
 *   POST   /api/marketing/seo/sites/:id/meta-tags/generate    `{ path }` → a draft (spends)
 *   POST   /api/marketing/seo/sites/:id/meta-tags/put-on-site one task that changes the pages
 *   POST   /api/marketing/seo/sites/:id/sitemap/crawl         finds the pages again
 *   GET    /api/marketing/seo/sites/:id/site-files            POST …/site-files/build → the three files as text
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Copy,
  Empty,
  Field,
  Icon,
  Load,
  Modal,
  Out,
  Panel,
  Skeleton,
  Table,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { RowButton, Score, useSeoPrices } from './_parts.jsx';
import { PriceNote, PricedButton, usePricedPress } from './_price.jsx';
import './seo-b.css';

const ON_SITE = {
  not_sent: ['muted', 'Not on the website'],
  working: ['info', 'Being put on the website'],
  done: ['ok', 'On the website'],
  changed: ['warn', 'Changed since'],
  not_done: ['bad', 'Could not be put on'],
};

function EditMeta({ site, tag, limits, onClose, onSaved }) {
  const [form, setForm] = useState({ path: tag?.path || '/', title: tag?.title || '', description: tag?.description || '' });
  const { run, busy } = useAct();
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async () => {
    const send = () =>
      api.put(`/marketing/seo/sites/${site.id}/meta-tags/${seg(form.path)}`, { title: form.title, description: form.description });
    if (!(await run(send, 'Saved.'))) return;
    onSaved();
    onClose();
  };
  const count = (key) => `${form[key].length} of ${limits[key]} letters.`;
  return (
    <Modal
      title={tag ? `Meta tags of ${tag.path}` : 'Add a page'}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!form.path.startsWith('/') || !form.title.trim()}
    >
      {!tag && (
        <Field label="Page" hint="Its address on the website, starting with /.">
          <input className="input" autoFocus value={form.path} onChange={put('path')} />
        </Field>
      )}
      <Field label="Title" hint={count('title')}>
        <input className="input" value={form.title} maxLength={200} onChange={put('title')} />
      </Field>
      <Field label="Description" hint={count('description')}>
        <textarea className="input" rows={3} value={form.description} maxLength={400} onChange={put('description')} />
      </Field>
      <div className="se-snippet" aria-label="How it looks in the results">
        <span className="muted">{`${site.url.replace(/\/$/, '')}${form.path}`}</span>
        <strong>{form.title || 'The title'}</strong>
        <span>{form.description || 'The description'}</span>
      </div>
    </Modal>
  );
}

/** The page a draft is written for: the button that writes it states its price and is gated by it. */
function Draft({ base, prices, onClose, onWritten }) {
  const [path, setPath] = useState('/');
  const { run, busy } = useAct();
  const press = usePricedPress(prices, prices.action('meta_generate'));
  const write = async () => {
    if (!(await run(() => api.post(`${base}/generate`, { path }), 'Written. Read them before they go on the website.'))) return;
    onWritten();
    onClose();
  };
  return (
    <Modal
      title="Write the meta tags of a page"
      hint="Orkosi reads the page and writes its title and description. They are kept here until you put them on the website."
      onClose={onClose}
      onSubmit={() => press.run(write)}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Close
          </button>
          <PricedButton
            type="submit"
            press={press}
            label="Write them"
            icon="sparkles"
            primary
            small={false}
            disabled={busy || !path.startsWith('/')}
          />
        </div>
      }
    >
      <Field label="Page" hint="Its address on the website, starting with /.">
        <input className="input" autoFocus value={path} onChange={(e) => setPath(e.target.value)} />
      </Field>
      <PriceNote press={press} />
    </Modal>
  );
}

export function MetaTab({ site }) {
  const { go } = useOrkosi();
  const base = `/marketing/seo/sites/${site.id}/meta-tags`;
  const prices = useSeoPrices(site.id);
  const [editing, setEditing] = useState(null); // a saved tag, or 'new'
  const [drafting, setDrafting] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(base), [site.id]);
  const rows = listOf(read.data);
  const price = prices.action('meta_generate');
  const waiting = rows.filter((t) => ['not_sent', 'changed', 'not_done'].includes(t.on_site?.state || 'not_sent')).length;

  const written = () => {
    read.reload(true);
    prices.reload(true);
  };
  const putOn = async () => {
    const body = `Orkosi makes one task that writes ${fmt.num(waiting)} title${waiting === 1 ? '' : 's'} and descriptions into the pages of the website. The task is paid like any other.`;
    if (!(await confirm({ title: 'Put them on the website?', body, yes: 'Make the task' }))) return;
    if (await run(() => api.post(`${base}/put-on-site`, {}), 'The task is made. Follow it under Tasks.')) read.reload(true);
  };
  const remove = async (t) => {
    const body = 'What is on the website stays as it is.';
    if (!(await confirm({ title: `Remove the meta tags of ${t.path}?`, body, yes: 'Remove', danger: true }))) return;
    if (await run(() => api.del(`${base}/${seg(t.path)}`), 'Removed.')) read.reload(true);
  };

  return (
    <div className="ok-stack">
      {asking}
      {editing && (
        <EditMeta
          site={site}
          tag={editing === 'new' ? null : editing}
          limits={{ title: 70, description: 160, ...read.data?.limits }}
          onClose={() => setEditing(null)}
          onSaved={() => read.reload(true)}
        />
      )}
      {drafting && <Draft base={base} prices={prices} onClose={() => setDrafting(false)} onWritten={written} />}
      <Panel
        title="Titles and descriptions"
        hint="What people read about each page in the search results."
        flush
        actions={
          <>
            <PricedButton
              prices={prices}
              price={price}
              label="Write for me"
              icon="sparkles"
              disabled={busy}
              onPress={() => setDrafting(true)}
            />
            <button type="button" className="btn btn-sm" onClick={() => setEditing('new')}>
              <Icon name="plus" /> Add a page
            </button>
            {rows.length > 0 && (
              <button type="button" className="btn btn-sm btn-primary" disabled={busy || !waiting} onClick={putOn}>
                Put on the website
              </button>
            )}
          </>
        }
      >
        <Load
          state={read}
          skeleton={<Skeleton rows={4} cols={4} />}
          isEmpty={() => !rows.length}
          empty={
            <Empty icon="tag" title="No meta tags yet">
              Write the title and description of a page, or let Orkosi draft them. They are kept here until you put them on the website.
            </Empty>
          }
        >
          {() => (
            <Table
              label="Titles and descriptions"
              rows={rows}
              keyOf={(t) => t.path}
              onRow={setEditing}
              cols={[
                { key: 'path', label: 'Page', mono: true },
                {
                  key: 'title',
                  label: 'Title and description',
                  render: (t) => (
                    <span className="se-two">
                      <span>{t.title || 'No title'}</span>
                      <span className="muted">{t.description}</span>
                      {(t.warnings || []).map((w) => (
                        <span key={w.message} className="se-warn">
                          {w.message}
                        </span>
                      ))}
                    </span>
                  ),
                },
                {
                  key: 'on_site',
                  label: 'State',
                  render: (t) => {
                    const [tone, words] = ON_SITE[t.on_site?.state] || ON_SITE.not_sent;
                    return <Badge tone={tone}>{words}</Badge>;
                  },
                },
                {
                  key: 'x',
                  label: '',
                  align: 'right',
                  render: (t) => (
                    <>
                      {t.on_site?.task_id && (
                        <RowButton icon="list-checks" label="Open its task" onClick={() => go('tasks', { task: t.on_site.task_id })} />
                      )}
                      <RowButton icon="trash-2" label={`Remove ${t.path}`} disabled={busy} onClick={() => remove(t)} />
                    </>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
    </div>
  );
}

const FILES = [
  { id: 'robots_txt', label: 'robots.txt' },
  { id: 'llms_txt', label: 'llms.txt' },
  { id: 'humans_txt', label: 'humans.txt' },
];
const SEVERITY = { high: 'bad', medium: 'warn', low: 'muted' };
/** Whether one AI reader may read the website, as robots.txt says: allowed, blocked, or allowed in part. */
const MAY_READ = {
  allowed: ['ok', 'Yes'],
  blocked: ['bad', 'No'],
  partial: ['warn', 'In part'],
};
const mayRead = (status) => MAY_READ[status] || ['muted', 'Not known'];

/** New files from what Orkosi knows and what is written here: text to copy, nothing is published. */
function BuildFiles({ site, crawlers, onClose }) {
  const [form, setForm] = useState({ summary: '', contact: '' });
  const [blocked, setBlocked] = useState(crawlers.filter((c) => c.status === 'blocked').map((c) => c.agent));
  const [out, setOut] = useState(null);
  const [file, setFile] = useState('robots_txt');
  const { run, busy } = useAct();
  const build = async () => {
    const body = { crawlers: Object.fromEntries(crawlers.map((c) => [c.agent, blocked.includes(c.agent) ? 'block' : 'allow'])) };
    if (form.summary.trim()) body.summary = form.summary.trim();
    if (form.contact.trim()) body.contact = form.contact.trim();
    const made = await run(() => api.post(`/marketing/seo/sites/${site.id}/site-files/build`, body));
    if (made) setOut(itemOf(made));
  };
  if (out)
    return (
      <Modal title="Your site files" hint="Copy each one to the top folder of the website." onClose={onClose} wide>
        <Tabs items={FILES} value={file} onChange={setFile} label="File" />
        <pre className="se-file">{out[file]}</pre>
        <Copy text={out[file]} label={`Copy ${FILES.find((f) => f.id === file).label}`} />
      </Modal>
    );
  return (
    <Modal
      title="Write the site files"
      hint="It is free, and nothing is published."
      onClose={onClose}
      onSubmit={build}
      yes="Write them"
      busy={busy}
    >
      <Field label="What the business does" hint="One or two sentences, for the AI assistants.">
        <textarea
          className="input"
          rows={3}
          value={form.summary}
          maxLength={600}
          onChange={(e) => setForm({ ...form, summary: e.target.value })}
        />
      </Field>
      <Field label="How to reach you">
        <input className="input" value={form.contact} maxLength={120} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
      </Field>
      <fieldset className="se-fields">
        <legend>AI assistants that may read the website</legend>
        {crawlers.map((c) => (
          <label key={c.agent} className="se-inline">
            <input
              type="checkbox"
              checked={!blocked.includes(c.agent)}
              onChange={() => setBlocked(blocked.includes(c.agent) ? blocked.filter((a) => a !== c.agent) : [...blocked, c.agent])}
            />
            {c.agent} <span className="muted">{c.operator}</span>
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}

export function FilesTab({ site }) {
  const [building, setBuilding] = useState(false);
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/site-files`), [site.id]);
  const data = itemOf(read.data);
  const crawl = async () => {
    const out = await run(() => api.post(`/marketing/seo/sites/${site.id}/sitemap/crawl`, {}));
    if (out) toast(`${fmt.num(out.pages_crawled)} pages found for the sitemap.`, 'ok');
  };
  const there = (file) => (file?.found ? <Badge tone="ok">There</Badge> : <Badge tone="warn">Missing</Badge>);
  return (
    <div className="ok-stack">
      {building && data && <BuildFiles site={site} crawlers={data.crawlers || []} onClose={() => setBuilding(false)} />}
      <Load
        state={read}
        skeleton={
          <>
            <Panel title="Sitemap">
              <Skeleton lines={2} />
            </Panel>
            <Panel title="Ready for search and for AI">
              <Skeleton tiles={3} />
            </Panel>
          </>
        }
      >
        {() => (
          <>
            <Panel
              title="Sitemap"
              hint="The list of pages search engines read first."
              actions={
                <button type="button" className="btn btn-sm" disabled={busy} onClick={crawl}>
                  <Icon name="refresh-cw" /> Find the pages again
                </button>
              }
            >
              {data.robots?.sitemaps?.length ? (
                data.robots.sitemaps.map((url) => (
                  <p key={url} className="se-line">
                    <Out href={url}>{url}</Out>
                  </p>
                ))
              ) : (
                <p className="muted" data-state="empty">
                  The website does not tell search engines where its sitemap is. Write the files below: the robots.txt names it.
                </p>
              )}
            </Panel>
            <Panel
              title="Ready for search and for AI"
              actions={
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setBuilding(true)}>
                  Write the files
                </button>
              }
            >
              <div className="se-top">
                <Score value={data.score} />
                <ul className="se-signals">
                  <li>robots.txt {there(data.robots)}</li>
                  <li>llms.txt {there(data.llms)}</li>
                  <li>humans.txt {there(data.humans)}</li>
                </ul>
              </div>
            </Panel>
            <Columns>
              <Panel title="What to change" flush>
                {(data.issues || []).length ? (
                  data.issues.map((issue) => (
                    <div key={issue.id} className="se-issue se-issue-head">
                      <Badge tone={SEVERITY[issue.severity] || 'muted'}>{fmt.words(issue.severity)}</Badge>
                      <span className="se-wrap">{issue.text}</span>
                    </div>
                  ))
                ) : (
                  <p className="ok-none muted">Nothing.</p>
                )}
              </Panel>
              <Panel title="Which AI assistants may read it" flush>
                <Table
                  label="AI assistants"
                  rows={data.crawlers || []}
                  keyOf={(c) => c.agent}
                  cols={[
                    {
                      key: 'agent',
                      label: 'Reader',
                      render: (c) => (
                        <span className="se-two">
                          <span>{c.agent}</span>
                          <span className="muted">{c.operator}</span>
                        </span>
                      ),
                    },
                    {
                      key: 'status',
                      label: 'May read',
                      align: 'right',
                      render: (c) => {
                        const [tone, words] = mayRead(c.status);
                        return (
                          <Badge tone={tone} status={c.status}>
                            {words}
                          </Badge>
                        );
                      },
                    },
                  ]}
                />
              </Panel>
            </Columns>
          </>
        )}
      </Load>
    </div>
  );
}
