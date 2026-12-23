/**
 * _blog-settings.jsx — "How they are written": the blog's name, the length, tone, language and pictures of the
 * articles Orkosi writes, what they may contain, and the facts they must keep to.
 *
 *   GET|PUT /api/marketing/blog/settings?product_slug   the settings, with every choice under `options`
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Field, Load, Panel, Toggle, useAct, useLoad } from '../../kit.jsx';

const TEXTS = ['blog_title', 'blog_description', 'default_author', 'tone_instructions', 'image_style_instructions', 'fact_sheet'];
const PICKS = ['article_length', 'tone', 'language', 'image_style'];

function SettingsForm({ data, onSaved }) {
  const { product } = useOrkosi();
  const content = data.options?.content || [];
  const switches = [...content.map((c) => c.key), 'auto_promote', 'auto_share'];
  const start = Object.fromEntries([...TEXTS, ...PICKS, ...switches].map((k) => [k, data[k] ?? (switches.includes(k) ? false : '')]));
  const [form, setForm] = useState(start);
  const { run, busy } = useAct();
  const dirty = JSON.stringify(form) !== JSON.stringify(start);
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const turn = (key) => (on) => setForm({ ...form, [key]: on });
  const save = async (e) => {
    e.preventDefault();
    const body = { product_slug: product.slug, ...form };
    for (const key of TEXTS) body[key] = form[key].trim() || null;
    if (await run(() => api.put('/marketing/blog/settings', body), 'Saved.')) onSaved();
  };
  const pick = (key, label, list) => (
    <Field
      label={label}
      hint={(list || []).find((o) => o.id === form[key])?.words || (list || []).find((o) => o.id === form[key])?.description}
    >
      <select className="input select" value={form[key]} onChange={put(key)}>
        {(list || []).map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <form className="ok-stack" onSubmit={save}>
      <Panel title="The blog">
        <div className="ok-form">
          <Field label="Name of the blog">
            <input
              className="input"
              maxLength={120}
              value={form.blog_title}
              placeholder={data.default_blog_title}
              onChange={put('blog_title')}
            />
          </Field>
          <Field label="What it is about">
            <textarea className="input" rows={2} maxLength={300} value={form.blog_description} onChange={put('blog_description')} />
          </Field>
          <Field label="Author shown on new articles">
            <input className="input" maxLength={120} value={form.default_author} onChange={put('default_author')} />
          </Field>
          {data.feed_url && (
            <div>
              <Copy text={data.feed_url} label="Copy the address of the feed" />
            </div>
          )}
        </div>
      </Panel>
      <Panel title="How Orkosi writes">
        <div className="ok-form">
          <div className="ok-form-row">
            {pick('article_length', 'Length', data.options?.article_lengths)}
            {pick('tone', 'Tone', data.options?.tones)}
            {pick('language', 'Language', data.options?.languages)}
          </div>
          <Field label="More about the tone">
            <textarea
              className="input"
              rows={3}
              maxLength={data.limits?.tone_instructions}
              value={form.tone_instructions}
              onChange={put('tone_instructions')}
            />
          </Field>
          <Field label="Facts to keep to" hint="Prices, opening hours, names. Articles never say something else.">
            <textarea className="input" rows={5} maxLength={data.limits?.fact_sheet} value={form.fact_sheet} onChange={put('fact_sheet')} />
          </Field>
        </div>
      </Panel>
      <Panel title="What an article has">
        <div className="ok-form">
          {content.map((c) => (
            <Toggle key={c.key} checked={form[c.key]} label={c.label} hint={c.hint} onChange={turn(c.key)} />
          ))}
          {form.include_images && (
            <>
              {pick('image_style', 'Style of the pictures', data.options?.image_styles)}
              <Field label="More about the pictures">
                <textarea
                  className="input"
                  rows={2}
                  maxLength={data.limits?.image_style_instructions}
                  value={form.image_style_instructions}
                  onChange={put('image_style_instructions')}
                />
              </Field>
            </>
          )}
          <Toggle
            checked={form.auto_promote}
            label="Mention the business"
            hint="Where it fits, an article says what you offer."
            onChange={turn('auto_promote')}
          />
          <Toggle
            checked={form.auto_share}
            label="Draft social posts"
            hint="When an article is published, a post is drafted for the connected accounts."
            onChange={turn('auto_share')}
          />
        </div>
      </Panel>
      <div>
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          Save
        </button>
      </div>
    </form>
  );
}

export default function SettingsTab() {
  const { product } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/blog/settings', { product_slug: product.slug }), [product.slug]);
  return (
    <Load state={read}>
      {(body) => <SettingsForm key={itemOf(body).updated_at} data={itemOf(body)} onSaved={() => read.reload(true)} />}
    </Load>
  );
}
