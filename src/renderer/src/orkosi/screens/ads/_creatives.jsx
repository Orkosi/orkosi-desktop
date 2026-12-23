/**
 * _creatives.jsx — the Creatives tab of Ads: the pictures and words ads are made of. Write one, change its words, or
 * let Orkosi write several (paid for each one, and for each picture).
 *
 *   GET    /api/marketing/ads/creatives?product
 *   POST   /api/marketing/ads/creatives             PATCH …/:id/copy (the words)   DELETE …/:id
 *   POST   /api/marketing/ads/creatives/generate    `{ count, brief, audience, tone, with_images }` → 201 (spends)
 *   POST   /api/marketing/ads/creatives/reference-images   a picture of the person's own (field `file`) → its address
 *   POST   /api/marketing/ads/creatives/:id/regenerate-image   a new picture for every format of a creative (spends)
 *   GET    /api/marketing/ads/objectives            the buttons an ad can have and the longest texts
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Load, Modal, Panel, Picture, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { costWords, ctaWords, usePrices } from './_parts.jsx';
import { CreativeCard, CreativesSkeleton } from './_creative-card.jsx';
import { creativeLabel, groupFamilies } from './_creative-model.js';

function EditCreative({ creative, rules, onClose, onSaved }) {
  const { product } = useOrkosi();
  const start = {
    headline: creative?.headline || '',
    primary_text: creative?.primary_text || '',
    description: creative?.description || '',
    cta: creative?.cta || 'LEARN_MORE',
    destination_url: creative?.destination_url || '',
    image_url: creative?.image_url || '',
  };
  const [form, setForm] = useState(start);
  const { run, busy } = useAct();
  const limits = { headline: 40, primary_text: 125, description: 30, ...rules?.limits };
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async () => {
    const { image_url: picture, ...copy } = form;
    const send = creative
      ? () => api.patch(`/marketing/ads/creatives/${creative.id}/copy`, copy)
      : () =>
          api.post('/marketing/ads/creatives', { product_slug: product.slug, name: form.headline, ...copy, image_url: picture || null });
    if (!(await run(send, creative ? 'Saved.' : 'The creative is made.'))) return;
    onSaved();
    onClose();
  };
  const upload = async (file) => {
    if (!file) return;
    const out = await run(() =>
      api.upload('/marketing/ads/creatives/reference-images', [{ field: 'file', file }], { product_slug: product.slug }),
    );
    if (out?.url) setForm((was) => ({ ...was, image_url: out.url }));
  };
  const length = (key) => `${form[key].length} letters. Up to ${limits[key]} are always shown.`;
  return (
    <Modal
      title={creative ? 'Change the words' : 'New creative'}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!form.headline.trim() || !form.primary_text.trim()}
    >
      <Field label="Headline" hint={length('headline')}>
        <input className="input" autoFocus value={form.headline} onChange={put('headline')} />
      </Field>
      <Field label="Main text" hint={length('primary_text')}>
        <textarea className="input" rows={4} value={form.primary_text} onChange={put('primary_text')} />
      </Field>
      <Field label="Line under the headline" hint={length('description')}>
        <input className="input" value={form.description} onChange={put('description')} />
      </Field>
      <div className="ok-form-row">
        <Field label="Button">
          <select className="input select" value={form.cta} onChange={put('cta')}>
            {(rules?.cta_types || [form.cta]).map((c) => (
              <option key={c} value={c}>
                {ctaWords(c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Page it opens">
          <input className="input" value={form.destination_url} placeholder="https://" onChange={put('destination_url')} />
        </Field>
      </div>
      {!creative && (
        <>
          <div className="ad-inline">
            {form.image_url && <Picture src={form.image_url} alt="The picture of the ad" size={64} />}
            <label className="btn btn-sm">
              <Icon name="upload" /> Choose a picture
              <input
                type="file"
                className="ad-file"
                accept="image/png,image/jpeg,image/webp"
                disabled={busy}
                onChange={(e) => upload(e.target.files[0])}
              />
            </label>
            <span className="muted">PNG, JPEG or WebP, up to 8 MB.</span>
          </div>
          <Field label="Or its address" hint="Orkosi can also make one: press Write them for me.">
            <input className="input" value={form.image_url} placeholder="https://" onChange={put('image_url')} />
          </Field>
        </>
      )}
    </Modal>
  );
}

function Generate({ rules, brief = '', onClose, onMade }) {
  const { product } = useOrkosi();
  const priceOf = usePrices();
  const [form, setForm] = useState({ count: 3, brief, audience: '', tone: '', pictures: true, url: '' });
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const words = priceOf('ads.creative_copy');
  const picture = priceOf('ads.creative_image');
  const cents = words === null || (form.pictures && picture === null) ? null : form.count * (words + (form.pictures ? picture : 0));
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const make = async () => {
    const n = `${form.count} ad${form.count === 1 ? '' : 's'}`;
    const body = `Orkosi writes ${n}${form.pictures ? ' and makes a picture for each' : ''}. ${costWords(cents)}`;
    if (!(await confirm({ title: `Write ${n}?`, body, yes: 'Write them' }))) return;
    const ask = { product_slug: product.slug, count: form.count, brief: form.brief.trim(), with_images: form.pictures };
    if (form.audience.trim()) ask.audience = form.audience.trim();
    if (form.tone.trim()) ask.tone = form.tone.trim();
    if (form.url.trim()) ask.destination_url = form.url.trim();
    if (!(await run(() => api.post('/marketing/ads/creatives/generate', ask), 'They are written. Read them before you use them.'))) return;
    onMade();
    onClose();
  };
  if (asking) return asking;
  return (
    <Modal
      title="Write ads for me"
      hint={cents === null ? undefined : `About ${fmt.money(cents)} in all.`}
      onClose={onClose}
      onSubmit={make}
      yes="Write them"
      busy={busy}
      disabled={!form.brief.trim()}
    >
      <Field label="What are they about?">
        <textarea
          className="input"
          rows={3}
          autoFocus
          value={form.brief}
          onChange={put('brief')}
          placeholder="Our new weekend brunch by the harbor"
        />
      </Field>
      <div className="ok-form-row">
        <Field label="Who are they for?">
          <input className="input" value={form.audience} onChange={put('audience')} />
        </Field>
        <Field label="Tone">
          <input className="input" value={form.tone} placeholder="Warm and short" onChange={put('tone')} />
        </Field>
      </div>
      <div className="ok-form-row">
        <Field label="How many">
          <select className="input select" value={form.count} onChange={(e) => setForm({ ...form, count: Number(e.target.value) })}>
            {Array.from({ length: rules?.limits?.max_creatives_per_batch || 10 }, (_v, n) => (
              <option key={n + 1} value={n + 1}>
                {n + 1}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Page they open">
          <input className="input" value={form.url} placeholder="https://" onChange={put('url')} />
        </Field>
      </div>
      <Toggle checked={form.pictures} label="Make a picture for each" onChange={(on) => setForm({ ...form, pictures: on })} />
    </Modal>
  );
}

/** `seed` is what another tab hands over to start from (`{ brief }`): the generator opens with it written in. */
export default function CreativesTab({ seed = null, onSeedUsed }) {
  const { product } = useOrkosi();
  const priceOf = usePrices();
  const [open, setOpen] = useState(seed?.brief ? 'generate' : null); // 'new' | 'generate' | a creative
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get('/marketing/ads/creatives', { product: product.slug, limit: 100 }), [product.slug]);
  const rules = useLoad(() => api.get('/marketing/ads/objectives'), []);
  const reload = () => read.reload(true);
  const remove = async (c) => {
    const body = 'Every format of it goes. Ads already made from it stay as they are.';
    if (!(await confirm({ title: `Delete "${creativeLabel(c)}"?`, body, yes: 'Delete', danger: true }))) return;
    if (await run(() => api.del(`/marketing/ads/creatives/${c.id}`), 'Creative deleted.')) reload();
  };
  const remake = async (c) => {
    const body = `Orkosi makes a new picture for every format of "${creativeLabel(c)}". The words stay. ${costWords(priceOf('ads.creative_image'))}`;
    if (!(await confirm({ title: 'Make the picture again?', body, yes: 'Make it again' }))) return;
    const send = () => api.post(`/marketing/ads/creatives/${c.id}/regenerate-image`, { product_slug: product.slug });
    if (await run(send, 'A new picture is made for every format.')) reload();
  };
  const newOne = (
    <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen('generate')}>
      <Icon name="sparkles" /> Write them for me
    </button>
  );
  return (
    <div className="ok-stack">
      {asking}
      {open === 'generate' && (
        <Generate
          rules={rules.data}
          brief={seed?.brief || ''}
          onClose={() => {
            setOpen(null);
            onSeedUsed?.();
          }}
          onMade={reload}
        />
      )}
      {open && open !== 'generate' && (
        <EditCreative creative={open === 'new' ? null : open} rules={rules.data} onClose={() => setOpen(null)} onSaved={reload} />
      )}
      <Panel
        title="Creatives"
        hint="The pictures and words your ads are made of. One creative in several formats is one card."
        actions={
          <>
            <button type="button" className="btn btn-sm" onClick={() => setOpen('new')}>
              <Icon name="plus" /> New creative
            </button>
            {newOne}
          </>
        }
      >
        <Load
          state={read}
          skeleton={<CreativesSkeleton />}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="image" title="No creative yet" action={newOne}>
              A creative is a picture with its words. Let Orkosi write a few from one sentence, or make one here, then use it in the ads of
              a campaign.
            </Empty>
          }
        >
          {(body) => (
            <div className="ad-creatives is-cards">
              {groupFamilies(listOf(body)).map((family) => (
                <CreativeCard key={family.master.id} family={family} busy={busy} onEdit={setOpen} onRemake={remake} onDelete={remove} />
              ))}
            </div>
          )}
        </Load>
      </Panel>
    </div>
  );
}
