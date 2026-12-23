/**
 * _blog-settings.jsx — "How they are written": the blog's name, the length, tone, language and pictures of the
 * articles Orkosi writes, what they may contain, the facts they must keep to, and which social accounts get a
 * draft post when an article is published. Every text keeps to the server's limit and shows how much is left.
 *
 *   GET|PUT /api/marketing/blog/settings?product_slug   the settings, with every choice under `options`
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Copy, Field, fmt, Load, Panel, Toggle, useAct, useLoad } from '../../kit.jsx';
import { LIMIT_OF, PICKS, sameSettings, settingsBody, settingsProblems, showsPage, startOf } from './_blog-settings.js';
import { ShareAccounts } from './_blog-settings-share.jsx';

function Count({ value, most }) {
  if (!most) return null;
  const n = (value || '').length;
  return (
    <span className={`bl-count ${n > most ? 'is-over' : ''}`}>
      {fmt.num(n)} of {fmt.num(most)}
    </span>
  );
}

function SettingsForm({ data, onSaved }) {
  const { product } = useOrkosi();
  const content = data.options?.content || [];
  const switches = [...content.map((c) => c.key), 'auto_promote', 'auto_share'];
  const start = startOf(data, switches);
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const { run, busy } = useAct();
  const limits = data.limits || {};
  const showPage = showsPage(data);
  const dirty = !sameSettings(form, start);
  const problems = settingsProblems(form, { limits, showPage });
  const shown = (key) => (tried || key === 'auto_share_account_ids' ? problems[key] : undefined);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const put = (key) => (e) => set(key, e.target.value);
  const turn = (key) => (on) => set(key, on);
  const most = (key) => limits[LIMIT_OF[key]];
  const save = async (e) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(problems).length) return;
    const body = settingsBody(form, { productSlug: product.slug, showPage });
    if (await run(() => api.put('/marketing/blog/settings', body), 'Saved.')) onSaved();
  };
  const text = (key, label, { rows, hint, placeholder } = {}) => (
    <Field label={label} hint={hint} error={shown(key)}>
      {rows ? (
        <textarea className="input" rows={rows} maxLength={most(key)} value={form[key]} onChange={put(key)} />
      ) : (
        <input className="input" maxLength={most(key)} value={form[key]} placeholder={placeholder} onChange={put(key)} />
      )}
      <Count value={form[key]} most={most(key)} />
    </Field>
  );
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
    <form className="ok-stack bl-settings" onSubmit={save} noValidate>
      <Panel title="The blog" hint="How the blog introduces itself on your site and in its feed.">
        <div className="ok-form">
          {text('blog_title', 'Name of the blog', {
            placeholder: data.default_blog_title,
            hint: data.default_blog_title ? `Leave it empty to use "${data.default_blog_title}".` : undefined,
          })}
          {text('blog_description', 'What it is about', { rows: 2, hint: 'One or two sentences about what you write about.' })}
          {text('default_author', 'Author shown on new articles', { hint: 'You can change it on each article.' })}
          {showPage && (
            <Field
              label="Blog page on your website"
              hint="The page where you placed the blog element. Links to your articles then point to it."
              error={shown('blog_page_url')}
            >
              <input
                className="input"
                type="url"
                inputMode="url"
                maxLength={limits.url || 2048}
                placeholder="https://yourwebsite.com/blog"
                value={form.blog_page_url}
                onChange={put('blog_page_url')}
              />
            </Field>
          )}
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
          {text('tone_instructions', 'More about the tone', { rows: 3 })}
          {text('fact_sheet', 'Facts to keep to', { rows: 5, hint: 'Prices, opening hours, names. Articles never say something else.' })}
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
              {text('image_style_instructions', 'More about the pictures', { rows: 2 })}
            </>
          )}
          <Toggle
            checked={form.auto_promote}
            label="Mention the business"
            hint="Where it fits, an article says what you offer."
            onChange={turn('auto_promote')}
          />
        </div>
      </Panel>
      <Panel title="Sharing" hint="What happens on your social accounts when an article is published.">
        <div className="ok-form">
          <Toggle
            checked={form.auto_share}
            label="Draft social posts"
            hint="A draft post for each ticked account. Nothing is posted until you publish the draft in Social."
            onChange={turn('auto_share')}
          />
          {form.auto_share && (
            <ShareAccounts
              value={form.auto_share_account_ids}
              onChange={(ids) => set('auto_share_account_ids', ids)}
              max={limits.share_accounts}
              disabled={busy}
              problem={shown('auto_share_account_ids')}
            />
          )}
        </div>
      </Panel>
      <div className="bl-save-bar">
        <span className="muted">
          {dirty ? 'Changes not saved yet.' : data.updated_at ? `Saved ${fmt.ago(data.updated_at)}.` : 'Nothing changed.'}
        </span>
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          {busy ? 'Saving' : 'Save'}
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
