/**
 * _social-compose.jsx: writing a post for the connected accounts: the words (or a draft written by AI), pictures and
 * videos of this computer, and when it goes out: now, at a time, at the next free posting time, or kept as a draft.
 * Routes (`/marketing/social`): POST /posts, PATCH /posts/:id, POST /posts/generate, POST /media (a form with the
 * file), POST /queue/next-slot, GET /signatures, GET /account-sets; GET /marketing/prices for what publishing costs.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Empty, Field, Icon, Panel, Picture, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Checks, FileButton, FormModal, Pick, localInput, wordsOf } from './_parts.jsx';
import { channelName } from './_threads.jsx';

export const SOCIAL = '/marketing/social';
const MEDIA = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime';
const EMPTY = {
  content: '',
  media: [],
  link_url: '',
  hashtags: '',
  account_ids: [],
  first_comment: '',
  signature_id: '',
  needs_approval: false,
  repeat_every_days: '',
  own: {},
};

const fromPost = (p) =>
  p
    ? {
        ...EMPTY,
        content: p.content || '',
        media: p.media || [],
        link_url: p.link_url || '',
        hashtags: (p.hashtags || []).join(' '),
        account_ids: (p.targets || []).map((t) => t.account_id).filter(Boolean),
        first_comment: p.first_comment || '',
        signature_id: p.signature_id ? String(p.signature_id) : '',
        needs_approval: Boolean(p.needs_approval),
        repeat_every_days: p.repeat_every_days || '',
        own: Object.fromEntries(Object.entries(p.network_overrides || {}).map(([k, v]) => [k, v?.content || ''])),
      }
    : EMPTY;

/** What the networks picked will not take, said before the post is sent. */
function problems(v, networks, limitsOf) {
  const out = [];
  for (const id of networks) {
    const limits = limitsOf(id);
    const length = (v.own[id] || v.content).length;
    if (limits.maxChars && length > limits.maxChars)
      out.push(`${channelName(id)} takes ${fmt.num(limits.maxChars)} characters, this has ${fmt.num(length)}.`);
    if (limits.requiresVideo && !v.media.some((m) => m.type === 'video')) out.push(`${channelName(id)} needs a video.`);
    else if (limits.requiresMedia && !v.media.length) out.push(`${channelName(id)} needs a picture or a video.`);
    if (limits.maxMedia && v.media.length > limits.maxMedia) out.push(`${channelName(id)} takes at most ${limits.maxMedia} files.`);
    if (limits.noVideo && v.media.some((m) => m.type === 'video')) out.push(`${channelName(id)} takes no video here.`);
  }
  return out;
}

export function Compose({ accounts, platforms, post, day, onDone, onConnect }) {
  const { product } = useOrkosi();
  const [v, setV] = useState(() => fromPost(post));
  const [when, setWhen] = useState(post?.scheduled_at || day ? 'time' : 'draft');
  const [at, setAt] = useState(localInput(post?.scheduled_at || (day && `${day}T10:00:00`) || new Date(Date.now() + 3600e3)));
  const [writing, setWriting] = useState(false);
  const [ideas, setIdeas] = useState([]);
  const signatures = useLoad(() => api.get(`${SOCIAL}/signatures`, { product: product.slug }), [product.slug]);
  const sets = useLoad(() => api.get(`${SOCIAL}/account-sets`, { product: product.slug }), [product.slug]);
  const prices = useLoad(() => api.get('/marketing/prices'), []);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const set = (more) => setV((old) => ({ ...old, ...more }));
  const limitsOf = (id) => platforms.find((p) => p.id === id)?.limits || {};
  const ready = accounts.filter((a) => a.status === 'active');
  const networks = [...new Set(accounts.filter((a) => v.account_ids.includes(a.id)).map((a) => a.platform))];
  const wrong = problems(v, networks, limitsOf);
  const price = listOf(prices.data).find((p) => p.key === 'social.publish')?.usd;
  const cost = price > 0 ? ` It costs ${fmt.money(Math.round(price * 100 * v.account_ids.length), 'USD')} in credits.` : '';
  const names = accounts
    .filter((a) => v.account_ids.includes(a.id))
    .map((a) => `${a.display_name || a.handle} on ${channelName(a.platform)}`)
    .join(', ');

  const attach = async (files) => {
    for (const file of files) {
      const up = itemOf(await run(() => api.upload(`${SOCIAL}/media`, [{ field: 'file', file }], { product_slug: product.slug })));
      if (up?.url) setV((old) => ({ ...old, media: [...old.media, { type: up.type, url: up.url }] }));
    }
  };
  const save = async () => {
    const own = Object.entries(v.own).filter(([id, text]) => text.trim() && networks.includes(id));
    const body = {
      content: v.content.trim(),
      platforms: networks,
      account_ids: v.account_ids,
      media: v.media,
      link_url: v.link_url.trim() || null,
      hashtags: v.hashtags
        .split(/[\s,]+/)
        .map((h) => h.replace(/^#/, ''))
        .filter(Boolean),
      first_comment: v.first_comment.trim() || null,
      signature_id: v.signature_id ? Number(v.signature_id) : null,
      needs_approval: v.needs_approval,
      ...(v.repeat_every_days ? { repeat_every_days: Number(v.repeat_every_days) } : {}),
      ...(own.length ? { network_overrides: Object.fromEntries(own.map(([id, content]) => [id, { content }])) } : {}),
    };
    const words = {
      draft: null,
      now: { title: 'Publish it now?', body: `It goes to ${names} right away, for everyone to see.${cost}`, yes: 'Publish now' },
      queue: {
        title: 'Add it to the queue?',
        body: `It goes out at your next free posting time, to ${names}.${cost}`,
        yes: 'Add to queue',
      },
      time: { title: 'Schedule it?', body: `It goes to ${names} on ${fmt.time(at)}.${cost}`, yes: 'Schedule' },
    }[when];
    if (words && !(await confirm(words))) return;
    if (when === 'time') body.scheduled_at = new Date(at).toISOString();
    if (when === 'now' && !post) body.publish_now = true;
    if (when === 'queue') body.add_to_queue = true;
    const done = { draft: 'Draft saved.', now: 'Published.', queue: 'Added to the queue.', time: 'Scheduled.' }[when];
    const out = await run(async () => {
      if (!post) return api.post(`${SOCIAL}/posts`, { ...body, product_slug: product.slug });
      const saved = await api.patch(`${SOCIAL}/posts/${post.id}`, body);
      return when === 'now' ? api.post(`${SOCIAL}/posts/${post.id}/publish`) : saved;
    }, done);
    if (out) onDone(itemOf(out));
  };

  if (!ready.length && !post)
    return (
      <Empty
        icon="at-sign"
        title="Connect an account first"
        action={
          <button type="button" className="btn btn-sm btn-primary" onClick={onConnect}>
            Connect an account
          </button>
        }
      >
        Your posts go out through the social accounts you connect.
      </Empty>
    );
  return (
    <>
      {asking}
      <Columns wide>
        <Panel
          title={post ? 'Change the post' : 'Your post'}
          actions={
            <button type="button" className="btn btn-sm" onClick={() => setWriting(true)}>
              <Icon name="sparkles" /> Write with AI
            </button>
          }
        >
          <div className="ok-stack">
            {ideas.map((idea, n) => (
              <div key={n} className="cm-note">
                <p className="cm-text">
                  <strong>{channelName(idea.platform)}</strong> {idea.caption}
                </p>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    set({ content: idea.caption, hashtags: (idea.hashtags || []).join(' ') });
                    setIdeas([]);
                  }}
                >
                  Use this one
                </button>
              </div>
            ))}
            <Field label="Text" hint={`${fmt.num(v.content.length)} characters`}>
              <textarea
                className="textarea input"
                rows={7}
                value={v.content}
                onChange={(e) => set({ content: e.target.value })}
                placeholder="What do you want to say?"
              />
            </Field>
            <div className="cm-media">
              {v.media.map((m) => (
                <button
                  key={m.url}
                  type="button"
                  className="btn"
                  aria-label="Take this file off"
                  title="Take it off"
                  onClick={() => set({ media: v.media.filter((x) => x !== m) })}
                >
                  {m.type === 'video' ? <Icon name="video" /> : <Picture src={m.url} size={72} />} <Icon name="x" size={11} />
                </button>
              ))}
              <FileButton label="Add a picture or video" icon="image-plus" accept={MEDIA} multiple disabled={busy} onFiles={attach} />
            </div>
            <div className="ok-form-row">
              <Field label="Link">
                <input
                  className="input"
                  type="url"
                  placeholder="https://"
                  value={v.link_url}
                  onChange={(e) => set({ link_url: e.target.value })}
                />
              </Field>
              <Field label="Hashtags">
                <input
                  className="input"
                  placeholder="coffee harbor"
                  value={v.hashtags}
                  onChange={(e) => set({ hashtags: e.target.value })}
                />
              </Field>
            </div>
            <Field label="First comment" hint="Posted by you under the post as soon as it is out, where the network allows it.">
              <input className="input" value={v.first_comment} onChange={(e) => set({ first_comment: e.target.value })} />
            </Field>
            {networks.length > 1 && (
              <details>
                <summary>Other words for one network</summary>
                <div className="ok-stack">
                  {networks.map((id) => (
                    <Field key={id} label={channelName(id)} hint="Empty, it gets the text above.">
                      <textarea
                        className="textarea input"
                        rows={2}
                        value={v.own[id] || ''}
                        onChange={(e) => set({ own: { ...v.own, [id]: e.target.value } })}
                      />
                    </Field>
                  ))}
                </div>
              </details>
            )}
          </div>
        </Panel>
        <Panel title="Where and when">
          <div className="ok-stack">
            {listOf(sets.data).length > 0 && (
              <Pick
                label="Account set"
                value=""
                onChange={(id) => {
                  const s = listOf(sets.data).find((x) => String(x.id) === id);
                  if (s) set({ account_ids: s.account_ids, content: v.content || s.caption_template || '' });
                }}
                options={[
                  { id: '', label: 'Pick a set of accounts' },
                  ...listOf(sets.data).map((s) => ({ id: String(s.id), label: s.name })),
                ]}
              />
            )}
            <Checks
              value={v.account_ids}
              onChange={(account_ids) => set({ account_ids })}
              options={accounts.map((a) => ({
                id: a.id,
                label: `${channelName(a.platform)}: ${a.display_name || a.handle}`,
                disabled: a.status !== 'active',
              }))}
            />
            {listOf(signatures.data).length > 0 && (
              <Field label="Signature">
                <Pick
                  label="Signature"
                  value={v.signature_id}
                  onChange={(signature_id) => set({ signature_id })}
                  options={[{ id: '', label: 'None' }, ...listOf(signatures.data).map((s) => ({ id: String(s.id), label: s.name }))]}
                />
              </Field>
            )}
            <Field label="When">
              <Pick
                label="When"
                value={when}
                onChange={setWhen}
                options={[
                  { id: 'draft', label: 'Keep it as a draft' },
                  { id: 'now', label: 'Publish it now' },
                  { id: 'time', label: 'At a time I choose' },
                  { id: 'queue', label: 'At my next posting time' },
                ]}
              />
            </Field>
            {when === 'time' && (
              <Field label="Day and time">
                <input className="input" type="datetime-local" min={localInput()} value={at} onChange={(e) => setAt(e.target.value)} />
              </Field>
            )}
            {(when === 'time' || when === 'queue') && (
              <Field label="Repeat every (days)" hint="Empty, it goes out once.">
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={365}
                  value={v.repeat_every_days}
                  onChange={(e) => set({ repeat_every_days: e.target.value })}
                />
              </Field>
            )}
            <Toggle
              checked={v.needs_approval}
              label="Somebody approves it first"
              hint="It waits, even past its time, until it is approved."
              onChange={(needs_approval) => set({ needs_approval })}
            />
            {wrong.map((w) => (
              <p key={w} className="cm-note is-warn">
                {w}
              </p>
            ))}
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || (!v.content.trim() && !v.media.length) || !v.account_ids.length || (when !== 'draft' && wrong.length > 0)}
              onClick={save}
            >
              {{ draft: 'Save draft', now: 'Publish now', time: 'Schedule', queue: 'Add to queue' }[when]}
            </button>
          </div>
        </Panel>
      </Columns>
      {writing && (
        <FormModal
          title="Write with AI"
          hint="It writes a few captions in the voice of your brand. You pick one and change it. It uses credits."
          yes="Write"
          fields={[
            { key: 'topic', label: 'What it is about', type: 'area', rows: 3, required: true },
            { key: 'tone', label: 'Tone', placeholder: 'Warm and short' },
            { key: 'count', label: 'How many', type: 'number', min: 1, max: 5, empty: 3 },
          ]}
          onClose={() => setWriting(false)}
          onSave={async (f) => {
            const body = { ...f, platforms: networks.length ? networks : wordsOf(ready[0]?.platform), product_slug: product.slug };
            setIdeas(listOf(await api.post(`${SOCIAL}/posts/generate`, body)));
          }}
        />
      )}
    </>
  );
}
