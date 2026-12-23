/**
 * knowledge-base.jsx: Knowledge base. The help articles people read in the product's messenger and help pages, in
 * collections, each published or kept as a draft.
 * Routes (`/customer-apps/:app/user-chats/help`): GET, POST/PATCH/DELETE `/collections[/:id]` and `/articles[/:id]`.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Empty,
  Icon,
  Load,
  Page,
  Panel,
  Prose,
  Rows,
  SearchBox,
  Skeleton,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { Fields, FormModal, withApp } from './_parts.jsx';
import { helpfulWords, publishedLine, sameId } from './r2-inbox-model.js';

const NO_SEARCHES = 'The help center does not keep what readers searched for yet, so there is no list of missed questions to show.';

const byOrder = (a, b) => a.sort_order - b.sort_order || a.id - b.id;

function Article({ base, article, collections, onSaved, onBack }) {
  const [values, setValues] = useState({ published: false, body_md: '', ...article, collection_id: article.collection_id ?? '' });
  const [preview, setPreview] = useState(false);
  const { run, busy } = useAct();
  const save = async (e) => {
    e.preventDefault();
    const body = {
      title: values.title.trim(),
      body_md: values.body_md,
      published: Boolean(values.published),
      // (an id the server numbered is sent back as a number; one it wrote as words goes back as it came)
      collection_id:
        values.collection_id === ''
          ? null
          : Number.isFinite(Number(values.collection_id))
            ? Number(values.collection_id)
            : values.collection_id,
      ...(values.slug?.trim() ? { slug: values.slug.trim() } : {}),
      ...(article.id ? {} : { sort_order: article.sort_order }),
    };
    const out = await run(
      () => (article.id ? api.patch(`${base}/articles/${article.id}`, body) : api.post(`${base}/articles`, body)),
      'Article saved.',
    );
    if (out) onSaved();
  };
  return (
    <Page
      title={article.id ? article.title : 'New article'}
      hint={
        article.id
          ? `/help/${article.slug} · ${helpfulWords(article) || 'Nobody has rated it yet'}`
          : 'Written once, read by everyone who asks.'
      }
      back={{ label: 'Knowledge base', onClick: onBack }}
    >
      <form className="ok-stack" onSubmit={save}>
        <Panel title="About the article">
          <div className="ok-form">
            <Fields
              values={values}
              set={(k, v) => setValues((old) => ({ ...old, [k]: v }))}
              fields={[
                { key: 'title', label: 'Title', required: true, max: 200, placeholder: 'How do I change my order?' },
                {
                  key: 'slug',
                  label: 'Address (slug)',
                  hint: 'The end of its address: /help/change-my-order. Left empty, it is made from the title.',
                },
                {
                  key: 'collection_id',
                  label: 'Collection',
                  type: 'select',
                  options: [{ id: '', label: 'No collection' }, ...collections.map((c) => ({ id: c.id, label: c.title }))],
                },
                { key: 'published', label: 'Published', type: 'toggle', hint: 'Off, only your team sees it.' },
              ]}
            />
          </div>
        </Panel>
        <Panel
          title="Body"
          hint="Plain text with simple marks: # for a heading, - for a list, **bold**."
          actions={
            <button type="button" className="btn btn-sm" onClick={() => setPreview(!preview)}>
              <Icon name={preview ? 'pencil' : 'eye'} /> {preview ? 'Write' : 'Preview'}
            </button>
          }
        >
          {preview ? (
            <Prose text={values.body_md || 'Nothing written yet.'} />
          ) : (
            <textarea
              className="textarea input"
              aria-label="Body"
              rows={16}
              value={values.body_md}
              onChange={(e) => setValues({ ...values, body_md: e.target.value })}
            />
          )}
        </Panel>
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !values.title?.trim() || !values.body_md?.trim()}>
            Save article
          </button>
        </div>
      </form>
    </Page>
  );
}

function KnowledgeBase({ app }) {
  const { role } = useOrkosi();
  const base = `/customer-apps/${app}/user-chats/help`;
  const help = useLoad(() => api.get(base), [base]);
  const [at, setAt] = useState('all');
  const [q, setQ] = useState('');
  const [article, setArticle] = useState(null);
  const [collection, setCollection] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const canWrite = role !== 'viewer';
  const { collections = [], articles = [] } = itemOf(help.data) || {};
  const groups = [...collections].sort(byOrder);
  const inside = articles
    .filter((a) => (at === 'all' ? true : at === 'none' ? !a.collection_id : sameId(a.collection_id, at)))
    .filter((a) => !q || `${a.title} ${a.body_md}`.toLowerCase().includes(q.toLowerCase()))
    .sort(byOrder);

  const change = async (act, done) => (await run(act, done)) && help.reload(true);
  /** Two neighbours change places: each takes the other's number, or the place in the list when they were equal. */
  const swap = (kind, rows, n, by) => {
    const [a, b] = [rows[n], rows[n + by]];
    const same = a.sort_order === b.sort_order;
    return change(async () => {
      await api.patch(`${base}/${kind}/${a.id}`, { sort_order: same ? n + by : b.sort_order });
      await api.patch(`${base}/${kind}/${b.id}`, { sort_order: same ? n : a.sort_order });
    });
  };
  const remove = async (kind, row, body) => {
    if (await confirm({ title: `Delete "${row.title}"?`, body, yes: 'Delete', danger: true })) {
      await change(() => api.del(`${base}/${kind}/${row.id}`), 'Deleted.');
      if (kind === 'collections') setAt('all');
    }
  };
  const countIn = (c) => articles.filter((a) => sameId(a.collection_id, c.id)).length;
  const moves = (kind, rows, n) => (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Move ${rows[n].title} up`}
        disabled={busy || n === 0}
        onClick={() => swap(kind, rows, n, -1)}
      >
        <Icon name="arrow-up" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Move ${rows[n].title} down`}
        disabled={busy || n === rows.length - 1}
        onClick={() => swap(kind, rows, n, 1)}
      >
        <Icon name="arrow-down" />
      </button>
    </>
  );
  if (article)
    return (
      <Article
        base={base}
        article={article}
        collections={groups}
        onBack={() => setArticle(null)}
        onSaved={() => {
          setArticle(null);
          help.reload(true);
        }}
      />
    );
  const write = () =>
    setArticle({
      collection_id: at !== 'all' && at !== 'none' ? at : null,
      title: '',
      sort_order: Math.max(0, ...articles.map((a) => a.sort_order + 1)),
    });
  return (
    <Page
      actions={
        canWrite && (
          <>
            <button type="button" className="btn btn-sm" onClick={() => setCollection({ title: '' })}>
              New collection
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={write}>
              <Icon name="plus" /> New article
            </button>
          </>
        )
      }
    >
      {asking}
      <Load
        state={help}
        skeleton={<Skeleton rows={5} cols={2} />}
        isEmpty={() => !collections.length && !articles.length}
        empty={
          <Empty
            icon="library-big"
            title="No help article yet"
            action={
              canWrite && (
                <button type="button" className="btn btn-sm btn-primary" onClick={write}>
                  Write the first one
                </button>
              )
            }
          >
            Answer the questions people ask most. They read the articles in your messenger and help pages, and AI replies are written from
            them.
          </Empty>
        }
      >
        {() => (
          <Columns>
            <Panel title="Collections" hint={publishedLine(articles)} flush>
              <Rows
                current={at}
                onOpen={(row) => setAt(row.id)}
                items={[
                  { id: 'all', title: 'All articles', icon: 'library-big', right: articles.length },
                  ...groups.map((c) => ({
                    id: c.id,
                    title: c.title,
                    icon: 'folder',
                    right: countIn(c),
                  })),
                  { id: 'none', title: 'No collection', icon: 'file', right: articles.filter((a) => !a.collection_id).length },
                ]}
              />
              <p className="cm-more muted">{NO_SEARCHES}</p>
              {at !== 'all' && at !== 'none' && canWrite && (
                <div className="cm-more cm-actions">
                  {moves(
                    'collections',
                    groups,
                    groups.findIndex((c) => sameId(c.id, at)),
                  )}
                  <button type="button" className="btn btn-sm" onClick={() => setCollection(groups.find((c) => sameId(c.id, at)))}>
                    Rename
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      remove(
                        'collections',
                        groups.find((c) => sameId(c.id, at)),
                        'Its articles stay, without a collection.',
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              )}
            </Panel>
            <Panel title="Articles" flush actions={<SearchBox value={q} onChange={setQ} placeholder="Search the articles" />}>
              <Rows
                empty={q ? 'No article has these words.' : 'No article here yet.'}
                items={inside.map((a, n) => ({
                  id: a.id,
                  title: canWrite ? (
                    <button type="button" className="cm-link" onClick={() => setArticle(a)}>
                      {a.title}
                    </button>
                  ) : (
                    a.title
                  ),
                  sub: `/help/${a.slug} · ${helpfulWords(a) || 'Nobody has rated it yet'}`,
                  right: (
                    <>
                      <Badge tone={a.published ? 'ok' : 'warn'}>{a.published ? 'Published' : 'Draft'}</Badge>
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy}
                            onClick={() =>
                              change(
                                () => api.patch(`${base}/articles/${a.id}`, { published: !a.published }),
                                a.published ? 'Taken back to a draft.' : 'Published.',
                              )
                            }
                          >
                            {a.published ? 'Unpublish' : 'Publish'}
                          </button>
                          {!q && at !== 'all' && moves('articles', inside, n)}
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Delete ${a.title}`}
                            onClick={() => remove('articles', a, 'It is gone from your help pages for good.')}
                          >
                            <Icon name="trash-2" />
                          </button>
                        </>
                      )}
                    </>
                  ),
                }))}
              />
            </Panel>
          </Columns>
        )}
      </Load>
      {collection && (
        <FormModal
          title={collection.id ? 'Rename the collection' : 'New collection'}
          start={collection}
          fields={[
            { key: 'title', label: 'Title', required: true, max: 120 },
            { key: 'description', label: 'Description', type: 'area', rows: 2, empty: '' },
          ]}
          onClose={() => setCollection(null)}
          onSave={async (v) => {
            if (collection.id) await api.patch(`${base}/collections/${collection.id}`, v);
            else await api.post(`${base}/collections`, { ...v, sort_order: Math.max(0, ...groups.map((c) => c.sort_order + 1)) });
            await help.reload(true);
          }}
        />
      )}
    </Page>
  );
}

export default withApp(KnowledgeBase);
