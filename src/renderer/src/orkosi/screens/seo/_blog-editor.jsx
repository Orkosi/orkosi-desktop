/**
 * _blog-editor.jsx — one article, opened: its text written with a toolbar (Markdown, as the article is kept) and
 * shown as it reads; beside it the score ring, the address, where it is published, what search engines are told,
 * its picture, author and tags (_blog-editor-side.jsx). Saving is explicit and the chip says whether what is on
 * screen is what is stored. Publishing, scheduling and taking it down ask first, and what the server says about the
 * website is said here in its own words. Every limit is the server's (`settings.limits`).
 *
 *   GET|PATCH|DELETE /api/marketing/blog/:id        POST /api/marketing/blog   a new one, kept as a draft
 *   POST /api/marketing/blog/:id/publish            the article and `site: { live, message }`
 *   POST /api/marketing/blog/:id/schedule           `{ scheduled_at }`
 *   POST /api/marketing/blog/:id/unpublish | archive
 */
import { useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Copy,
  Facts,
  Field,
  Icon,
  Load,
  Out,
  Page,
  Panel,
  Picture,
  Prose,
  Skeleton,
  StatusBadge,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { calculateArticleScore } from './_blog-score.js';
import {
  SAVE_STATE_WORDS,
  changedFields,
  createBody,
  emptyForm,
  formFromPost,
  formProblems,
  slugPreview,
  statusBadgeOf,
  tagsOf,
} from './_blog-helpers.js';
import { NOWHERE_NOTE, blogNowhere } from './_blog-rules.js';
import { AddressCard, PictureCard, ScoreCard, SearchCard, WhereCard } from './_blog-editor-side.jsx';
import { Schedule, Share } from './_blog-dialogs.jsx';
import Toolbar from './_blog-toolbar.jsx';
import PickPicture from './_picture.jsx';

function Editor({ article, settings, onBack, onCreated, onChanged, onPublishing }) {
  const { product, toast } = useOrkosi();
  const limits = settings?.limits || {};
  const blogUrl = settings?.blog_url || null;
  const [saved, setSaved] = useState(() => (article ? formFromPost(article) : emptyForm({ author_name: settings?.default_author })));
  const [form, setForm] = useState(saved);
  const [tagText, setTagText] = useState(() => saved.tags.join(', '));
  const [view, setView] = useState('write');
  const [open, setOpen] = useState(null); // 'schedule' | 'share' | 'picture'
  const [showProblems, setShowProblems] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const box = useRef(null);
  const status = article?.status || 'draft';
  const pending = changedFields(saved, form);
  const dirty = Object.keys(pending).length > 0;
  const problems = formProblems(form, limits);
  const shown = showProblems ? problems : {};
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const { score, metrics } = calculateArticleScore({ ...form, slug: slugPreview(form.slug || form.title, limits.slug) });
  const saveState = busy ? 'saving' : dirty ? 'unsaved' : article ? 'saved' : 'new';

  const adopt = (row) => {
    const next = formFromPost(row);
    setSaved(next);
    setForm(next);
    setTagText(next.tags.join(', '));
  };
  const save = async (words = 'Saved.') => {
    if (Object.keys(problems).length) {
      setShowProblems(true);
      toast(Object.values(problems)[0]);
      return false;
    }
    const out = article
      ? await run(() => api.patch(`/marketing/blog/${article.id}`, pending), words)
      : await run(() => api.post('/marketing/blog', createBody(product.slug, form)), 'Kept as a draft.');
    if (!out) return false;
    const row = itemOf(out);
    adopt({ ...(article || {}), ...row });
    if (article) onChanged(row);
    else onCreated(row.id);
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
    const body = blogNowhere(settings) ? NOWHERE_NOTE : 'Everyone can read it on the website and on the connected blogs within a minute.';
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
  const sideProps = { form, put, limits, problems: shown };

  return (
    <Page
      title={form.title || 'A new article'}
      hint={article ? '' : 'It is kept as a draft until you publish it.'}
      back={{ label: 'Articles', onClick: leave }}
      actions={
        <>
          <Badge tone={saveState === 'unsaved' ? 'warn' : 'muted'} status={saveState}>
            {SAVE_STATE_WORDS[saveState]}
          </Badge>
          {article && <StatusBadge {...statusBadgeOf(article)} />}
          {['published', 'scheduled'].includes(status) && (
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
          title={form.title}
          busy={busy}
          onClose={() => setOpen(null)}
          onPick={(when) => act('schedule', { scheduled_at: when }, `It goes out ${fmt.time(when)}.`)}
        />
      )}
      {open === 'share' && <Share article={article} max={limits.share_accounts} onClose={() => setOpen(null)} />}
      {open === 'picture' && (
        <PickPicture
          title="The picture of the article"
          onClose={() => setOpen(null)}
          onPick={(url) => {
            setForm({ ...form, cover_image_url: url });
            setOpen(null);
          }}
        />
      )}
      <Columns wide>
        <div className="ok-stack">
          <Panel
            title="The article"
            actions={
              <>
                <Copy text={form.content} label="Copy the text" />
                <Tabs
                  items={[
                    { id: 'write', label: 'Write' },
                    { id: 'read', label: 'Read it' },
                  ]}
                  value={view}
                  onChange={setView}
                  label="How to show it"
                />
              </>
            }
          >
            {view === 'read' ? (
              <>
                {form.cover_image_url && <Picture src={form.cover_image_url} alt="The picture of the article" className="se-cover" />}
                {form.content ? <Prose text={form.content} /> : <p className="muted">Nothing is written yet.</p>}
              </>
            ) : (
              <div className="ok-stack bl-editor">
                <Field
                  label="Title"
                  hint={limits.title ? `${form.title.trim().length} of ${limits.title}.` : undefined}
                  error={shown.title}
                >
                  <input
                    className="input"
                    aria-label="Title"
                    maxLength={limits.title}
                    value={form.title}
                    autoFocus={!article}
                    onChange={put('title')}
                  />
                </Field>
                <Field label="Text">
                  <Toolbar box={box} value={form.content} onChange={(content) => setForm({ ...form, content })} disabled={busy} />
                  <textarea ref={box} className="input is-body" value={form.content} onChange={put('content')} />
                </Field>
                <Field
                  label="Summary"
                  hint={`${form.excerpt.trim().length}${limits.excerpt ? ` of ${limits.excerpt}` : ''} letters. Shown in the list of articles and used as the description when none is written.`}
                  error={shown.excerpt}
                >
                  <textarea className="input" rows={2} maxLength={limits.excerpt} value={form.excerpt} onChange={put('excerpt')} />
                </Field>
              </div>
            )}
          </Panel>
          {article && (
            <Panel title="About it">
              <Facts
                items={[
                  ['Published', fmt.time(article.published_at)],
                  ['Goes out', status === 'scheduled' ? fmt.time(article.scheduled_at) : null],
                  ['Last changed', fmt.ago(article.updated_at)],
                  ['Reading time', article.reading_time ? `${article.reading_time} min` : null],
                  ['Views', status === 'published' ? fmt.num(article.view_count || 0) : null],
                  ['Address', article.url && status === 'published' && article.on_site ? <Out href={article.url}>Open it</Out> : null],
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
        </div>
        <div className="ok-stack">
          <ScoreCard score={score} metrics={metrics} />
          <AddressCard {...sideProps} blogUrl={blogUrl} published={status === 'published'} problem={shown.slug} />
          {article && <WhereCard article={article} onManage={onPublishing} />}
          <SearchCard {...sideProps} url={article?.url || null} siteName={settings?.site_name} />
          <PictureCard
            {...sideProps}
            tagText={tagText}
            onTags={(text) => {
              setTagText(text);
              setForm({ ...form, tags: tagsOf(text) });
            }}
            onPick={() => setOpen('picture')}
            onRemove={() => setForm({ ...form, cover_image_url: '' })}
          />
        </div>
      </Columns>
    </Page>
  );
}

/**
 * @param {{ id: string|number, settings: object|null, onBack: () => void, onCreated: (id: any) => void, onPublishing?: () => void }} props
 *   `settings` is GET /marketing/blog/settings, read once by the Blog screen (the limits, the blog's address).
 */
export default function Article({ id, settings, onBack, onCreated, onPublishing }) {
  const isNew = id === 'new';
  const read = useLoad(() => api.get(`/marketing/blog/${id}`), [id], { skip: isNew });
  if (isNew) return <Editor settings={settings} onBack={onBack} onCreated={onCreated} onPublishing={onPublishing} />;
  if (read.data === undefined)
    return (
      <Page title="Article" back={{ label: 'Articles', onClick: onBack }}>
        <Load
          state={read}
          skeleton={
            <Columns wide>
              <Skeleton height={480} card />
              <Skeleton card height={320} />
            </Columns>
          }
        >
          {() => null}
        </Load>
      </Page>
    );
  // (an answer to a change has no text of the article in every case: it is laid over what is shown)
  const changed = (next) => read.setData((was) => ({ data: { ...itemOf(was), ...next } }));
  return <Editor article={itemOf(read.data)} settings={settings} onBack={onBack} onChanged={changed} onPublishing={onPublishing} />;
}
