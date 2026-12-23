/**
 * _blog-editor.jsx — one article, opened: its text written as text (headings with #, lists with -) and shown as it
 * reads, what search engines are told, its picture, and what can be done with it. Publishing, scheduling and taking
 * it down ask first, and what the server says about the website is said here in its own words.
 *
 *   GET|PATCH|DELETE /api/marketing/blog/:id        POST /api/marketing/blog   a new one, kept as a draft
 *   POST /api/marketing/blog/:id/publish            the article and `site: { live, message }`
 *   POST /api/marketing/blog/:id/schedule           `{ scheduled_at }`
 *   POST /api/marketing/blog/:id/unpublish | archive
 *   POST /api/marketing/blog/:id/share              `{ account_ids }` → a draft post for each account
 *   GET  /api/marketing/social/accounts?product_slug
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Facts,
  Field,
  Icon,
  Load,
  Modal,
  Out,
  Page,
  Panel,
  Picture,
  Prose,
  Tabs,
  fmt,
  toneOf,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { linesOf } from './_parts.jsx';
import PickPicture from './_picture.jsx';

const FIELDS = [
  'title',
  'slug',
  'excerpt',
  'content',
  'cover_image_url',
  'author_name',
  'meta_title',
  'meta_description',
  'primary_keyword',
];
const formOf = (a) => ({ ...Object.fromEntries(FIELDS.map((k) => [k, a?.[k] || ''])), tags: (a?.tags || []).join(', ') });
/** `2026-12-22T14:05` in this computer's time, as the date field writes it. */
const localInput = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function Schedule({ at, onClose, onPick, busy }) {
  const [value, setValue] = useState(localInput(at ? new Date(at) : new Date(Date.now() + 24 * 3600000)));
  const past = !value || new Date(value) <= new Date();
  return (
    <Modal
      title="Publish it later"
      hint="It goes out on its own at that moment, on the website and on the connected blogs."
      onClose={onClose}
      onSubmit={() => onPick(new Date(value).toISOString())}
      yes="Schedule it"
      busy={busy}
      disabled={past}
    >
      <Field label="Day and time" error={past ? 'Choose a moment that is still to come.' : undefined}>
        <input className="input" type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
    </Modal>
  );
}

function Share({ article, onClose }) {
  const { product, go } = useOrkosi();
  const accounts = useLoad(() => api.get('/marketing/social/accounts', { product_slug: product.slug }), [product.slug]);
  const [picked, setPicked] = useState([]);
  const { run, busy } = useAct();
  const rows = listOf(accounts.data, 'accounts');
  const share = async () => {
    const send = () => api.post(`/marketing/blog/${article.id}/share`, { account_ids: picked });
    if (await run(send, 'The posts are drafted. Read them under Social before they go out.')) onClose();
  };
  return (
    <Modal
      title="Share it on social"
      hint="Orkosi drafts a post for each account. Nothing is posted yet."
      onClose={onClose}
      onSubmit={share}
      yes="Draft the posts"
      busy={busy}
      disabled={!picked.length}
    >
      <Load
        state={accounts}
        isEmpty={() => !rows.length}
        empty={
          <p className="muted">
            No social account is connected.{' '}
            <button type="button" className="btn btn-sm" onClick={() => go('social')}>
              Go to Social
            </button>
          </p>
        }
      >
        {() =>
          rows.map((a) => (
            <label key={a.id} className="se-inline">
              <input
                type="checkbox"
                checked={picked.includes(a.id)}
                onChange={() => setPicked(picked.includes(a.id) ? picked.filter((x) => x !== a.id) : [...picked, a.id])}
              />
              {a.display_name || a.handle} <span className="muted">{fmt.words(a.platform)}</span>
            </label>
          ))
        }
      </Load>
    </Modal>
  );
}

function Editor({ article, onBack, onCreated, onChanged }) {
  const { product, toast } = useOrkosi();
  const [form, setForm] = useState(formOf(article));
  const [saved, setSaved] = useState(form);
  const [view, setView] = useState('write');
  const [open, setOpen] = useState(null); // 'schedule' | 'share' | 'picture'
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const status = article?.status || 'draft';

  const save = async (words = 'Saved.') => {
    const body = { ...form, title: form.title.trim(), tags: linesOf(form.tags) };
    for (const key of FIELDS) if (key !== 'title' && key !== 'content' && !body[key]) body[key] = null;
    if (!body.slug) delete body.slug; // (left empty, the server writes one from the title)
    const out = article
      ? await run(() => api.patch(`/marketing/blog/${article.id}`, body), words)
      : await run(() => api.post('/marketing/blog', { product_slug: product.slug, ...body }), 'Kept as a draft.');
    if (!out) return false;
    setSaved(form);
    if (article) onChanged(itemOf(out));
    else onCreated(itemOf(out).id);
    return true;
  };
  /** Changes the article's state; what was typed and not saved goes with it. */
  const act = async (path, body, words) => {
    if (dirty && !(await save(null))) return;
    const out = await run(() => api.post(`/marketing/blog/${article.id}/${path}`, body || {}));
    if (!out) return;
    const site = itemOf(out).site;
    toast(site && !site.live && site.message ? site.message : words, 'ok');
    setOpen(null);
    onChanged(itemOf(out));
  };
  const publish = async () => {
    const body = 'Everyone can read it on the website and on the connected blogs within a minute.';
    if (await confirm({ title: `Publish "${form.title}"?`, body, yes: 'Publish it' })) act('publish', {}, 'Published.');
  };
  const takeDown = async () => {
    const title = status === 'scheduled' ? 'Keep it as a draft?' : 'Take it off the website?';
    const body =
      status === 'scheduled' ? 'It no longer goes out on its own.' : 'Nobody can read it any more. You can publish it again later.';
    if (await confirm({ title, body, yes: 'Yes', danger: status === 'published' })) act('unpublish', {}, 'It is a draft again.');
  };
  const remove = async () => {
    const body = status === 'published' ? 'It is taken off the website and cannot be brought back.' : 'It cannot be brought back.';
    if (!(await confirm({ title: 'Delete this article?', body, yes: 'Delete', danger: true }))) return;
    if (await run(() => api.del(`/marketing/blog/${article.id}`), 'Article deleted.')) onBack();
  };
  const leave = async () => {
    const body = 'What you typed since the last save is lost.';
    if (!dirty || (await confirm({ title: 'Leave without saving?', body, yes: 'Leave', danger: true }))) onBack();
  };

  return (
    <Page
      title={form.title || 'A new article'}
      hint={article ? '' : 'It is kept as a draft until you publish it.'}
      back={{ label: 'Articles', onClick: leave }}
      actions={
        <>
          {article && <Badge tone={toneOf(status)}>{fmt.words(status)}</Badge>}
          {status === 'published' && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen('share')}>
              <Icon name="send" /> Share
            </button>
          )}
          {['published', 'scheduled'].includes(status) && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={takeDown}>
              {status === 'scheduled' ? 'Keep as a draft' : 'Unpublish'}
            </button>
          )}
          {article && status !== 'published' && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen('schedule')}>
              <Icon name="calendar-days" /> {status === 'scheduled' ? 'Change the time' : 'Schedule'}
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${article && status !== 'published' ? '' : 'btn-primary'}`}
            disabled={busy || !dirty || !form.title.trim()}
            onClick={() => save()}
          >
            {article ? 'Save' : 'Save the draft'}
          </button>
          {article && status !== 'published' && (
            <button type="button" className="btn btn-sm btn-primary" disabled={busy || !form.title.trim()} onClick={publish}>
              Publish
            </button>
          )}
        </>
      }
    >
      {asking}
      {open === 'schedule' && (
        <Schedule
          at={article.scheduled_at}
          busy={busy}
          onClose={() => setOpen(null)}
          onPick={(when) => act('schedule', { scheduled_at: when }, `It goes out ${fmt.time(when)}.`)}
        />
      )}
      {open === 'share' && <Share article={article} onClose={() => setOpen(null)} />}
      {open === 'picture' && (
        <PickPicture
          onClose={() => setOpen(null)}
          onPick={(url) => {
            setForm({ ...form, cover_image_url: url });
            setOpen(null);
          }}
        />
      )}
      <Columns wide>
        <Panel
          title="The article"
          actions={
            <Tabs
              items={[
                { id: 'write', label: 'Write' },
                { id: 'read', label: 'Read it' },
              ]}
              value={view}
              onChange={setView}
              label="How to show it"
            />
          }
        >
          {view === 'read' ? (
            <>
              {form.cover_image_url && <Picture src={form.cover_image_url} alt="The picture of the article" className="se-cover" />}
              {form.content ? <Prose text={form.content} /> : <p className="muted">Nothing is written yet.</p>}
            </>
          ) : (
            <div className="ok-stack se-editor">
              <Field label="Title">
                <input className="input" maxLength={200} value={form.title} autoFocus={!article} onChange={put('title')} />
              </Field>
              <Field label="Text" hint="Start a line with ## for a heading and with - for a list. **Two stars** make words bold.">
                <textarea className="input is-body" value={form.content} onChange={put('content')} />
              </Field>
              <Field label="Summary" hint={`${form.excerpt.length} of 300 letters. Shown in the list of articles.`}>
                <textarea className="input" rows={2} maxLength={300} value={form.excerpt} onChange={put('excerpt')} />
              </Field>
            </div>
          )}
        </Panel>
        <div className="ok-stack">
          {article && (
            <Panel title="About it">
              <Facts
                items={[
                  ['Published', fmt.time(article.published_at)],
                  ['Goes out', status === 'scheduled' ? fmt.time(article.scheduled_at) : null],
                  ['Last changed', fmt.ago(article.updated_at)],
                  ['Reading time', article.reading_time ? `${article.reading_time} min` : null],
                  ['Views', status === 'published' ? fmt.num(article.view_count || 0) : null],
                  ['Address', article.url && status === 'published' ? <Out href={article.url}>Open it</Out> : null],
                ]}
              />
              <div className="se-inline">
                {status !== 'archived' && (
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act('archive', {}, 'Archived.')}>
                    Archive
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>
                  <Icon name="trash-2" /> Delete
                </button>
              </div>
            </Panel>
          )}
          <Panel title="For search engines">
            <div className="ok-stack">
              <Field label="Keyword to be found for">
                <input className="input" maxLength={80} value={form.primary_keyword} onChange={put('primary_keyword')} />
              </Field>
              <Field label="Title in the results" hint={`${form.meta_title.length} of 60 letters. Left empty, the title is used.`}>
                <input className="input" maxLength={70} value={form.meta_title} onChange={put('meta_title')} />
              </Field>
              <Field label="Description in the results" hint={`${form.meta_description.length} of 160 letters.`}>
                <textarea className="input" rows={3} maxLength={160} value={form.meta_description} onChange={put('meta_description')} />
              </Field>
              <Field label="Address" hint="The last part of its link. Left empty, it is made from the title.">
                <input className="input" maxLength={120} value={form.slug} onChange={put('slug')} />
              </Field>
            </div>
          </Panel>
          <Panel title="Picture, author and tags">
            <div className="ok-stack">
              {form.cover_image_url && <Picture src={form.cover_image_url} alt="The picture of the article" className="se-cover" />}
              <div className="se-inline">
                <button type="button" className="btn btn-sm" onClick={() => setOpen('picture')}>
                  <Icon name="image" /> Choose a picture
                </button>
                {form.cover_image_url && (
                  <button type="button" className="btn btn-sm" onClick={() => setForm({ ...form, cover_image_url: '' })}>
                    Remove it
                  </button>
                )}
              </div>
              <Field label="Or its address">
                <input className="input" value={form.cover_image_url} onChange={put('cover_image_url')} />
              </Field>
              <Field label="Author">
                <input className="input" maxLength={120} value={form.author_name} onChange={put('author_name')} />
              </Field>
              <Field label="Tags" hint="With commas between them, 10 at most.">
                <input className="input" value={form.tags} onChange={put('tags')} />
              </Field>
            </div>
          </Panel>
        </div>
      </Columns>
    </Page>
  );
}

export default function Article({ id, onBack, onCreated }) {
  const isNew = id === 'new';
  const read = useLoad(() => api.get(`/marketing/blog/${id}`), [id], { skip: isNew });
  if (isNew) return <Editor onBack={onBack} onCreated={onCreated} />;
  if (read.data === undefined)
    return (
      <Page title="Article" back={{ label: 'Articles', onClick: onBack }}>
        <Load state={read}>{() => null}</Load>
      </Page>
    );
  // (an answer to a change has no text of the article in every case: it is laid over what is shown)
  const changed = (next) => read.setData((was) => ({ data: { ...itemOf(was), ...next } }));
  return <Editor article={itemOf(read.data)} onBack={onBack} onChanged={changed} />;
}
