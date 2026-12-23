/**
 * _blog-generate.jsx — "Draft it for me": an article written from a followed keyword, a question asked to the AI
 * assistants, a competitor, or a topic typed here. It is a draft: nothing is published. The price is on the button.
 *
 *   GET  /api/marketing/blog/generate/options?product_slug   the choices, and what an article costs
 *   POST /api/marketing/blog/generate                        202 `{ data: { job } }` (spends). The same
 *                                                            idempotency_key is never charged twice
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Loading, Modal, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';

const SOURCES = [
  { id: 'custom', label: 'A topic' },
  { id: 'keyword', label: 'A keyword' },
  { id: 'prompt', label: 'A question' },
  { id: 'competitor', label: 'A competitor' },
];
const NONE = {
  keyword: 'No keyword is followed yet. Add some on the SEO page.',
  prompt: 'No question is asked to the AI assistants yet. Add some on the SEO page, under AI visibility.',
  competitor: 'No competitor yet. Add some on the SEO page.',
};

/** What an article costs in all, in cents: one price, or the words, the writing and the pictures added up. */
export function articleCents({ prices, article } = {}) {
  if (!prices) return null;
  if (prices.article_cents) return prices.article_cents;
  const pictures = Number(article?.pictures || 0) * Number(prices.picture_cents || 0);
  return (
    Number(prices.draft_cents || 0) + Number(prices.writing_cents || 0) + (article?.cover ? Number(prices.cover_cents || 0) : 0) + pictures
  );
}

export default function GenerateDialog({ onClose, onStarted }) {
  const { product } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/blog/generate/options', { product_slug: product.slug }), [product.slug]);
  const [source, setSource] = useState('custom');
  const [form, setForm] = useState({ topic: '', keyword: '', id: '', type: '' });
  const [key] = useState(() => crypto.randomUUID());
  const { run, busy } = useAct();
  const options = itemOf(read.data) || {};
  const list = { keyword: options.keywords, prompt: options.prompts, competitor: options.competitors }[source] || [];
  const types = (source === 'competitor' ? options.competitor_article_types : options.article_types) || [];
  const cents = articleCents(options);
  const put = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const ready = source === 'custom' ? form.topic.trim().length > 2 : Boolean(form.id);

  const start = async () => {
    const body = { product_slug: product.slug, source, idempotency_key: key };
    if (source === 'custom') {
      body.topic = form.topic.trim();
      if (form.keyword.trim()) body.keyword = form.keyword.trim();
    } else body[`${source}_id`] = Number(form.id);
    if (form.type) body[source === 'competitor' ? 'competitor_article_type' : 'article_type'] = form.type;
    if (await run(() => api.post('/marketing/blog/generate', body), 'The article is being written. It takes a few minutes.')) onStarted();
  };

  return (
    <Modal
      title="Draft an article"
      hint={`Orkosi writes the text and makes the pictures. It costs ${cents === null ? 'credits' : `about ${fmt.money(cents)}`}, from your credits. It stays a draft until you publish it.`}
      onClose={onClose}
      onSubmit={start}
      yes={`Write it${cents === null ? '' : ` (about ${fmt.money(cents)})`}`}
      busy={busy}
      disabled={!ready || cents === null}
    >
      <Tabs
        items={SOURCES}
        value={source}
        onChange={(next) => {
          setSource(next);
          setForm({ ...form, id: '', type: '' });
        }}
        label="Write it from"
      />
      {read.error && <p className="se-bad">{read.error.message}</p>}
      {read.loading && <Loading />}
      {source === 'custom' ? (
        <>
          <Field label="What should it be about?">
            <input
              className="input"
              autoFocus
              maxLength={300}
              value={form.topic}
              onChange={put('topic')}
              placeholder="How we roast our coffee"
            />
          </Field>
          <Field label="Keyword to be found for" hint="Optional.">
            <input className="input" maxLength={80} value={form.keyword} onChange={put('keyword')} />
          </Field>
        </>
      ) : list.length ? (
        <Field label={SOURCES.find((s) => s.id === source).label}>
          <select className="input select" value={form.id} onChange={put('id')}>
            <option value="">Choose one</option>
            {list.map((o) => (
              <option key={o.id} value={o.id}>
                {o.keyword || o.prompt || o.brand_name || o.domain || o.label}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        !read.loading && <p className="muted">{NONE[source]}</p>
      )}
      {types.length > 0 && (
        <Field label="Kind of article">
          <select className="input select" value={form.type} onChange={put('type')}>
            <option value="">Let Orkosi choose</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
      )}
    </Modal>
  );
}
