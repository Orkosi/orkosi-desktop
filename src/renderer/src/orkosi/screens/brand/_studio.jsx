/**
 * _studio.jsx — "Make a card": the person's own words on the templates of the brand, saved into the pictures of the
 * product. Free: the cards are drawn from the brand kit, not by an engine.
 *
 *   GET  /api/media/studio/templates                       the templates by group, the longest words, the grounds
 *   GET  /api/media/studio/previews?set=templates&theme=   each template in the product's brand
 *   POST /api/media/studio/background                      a form: `file`, with `product_slug`; answers its key
 *   POST /api/media/studio/render                          the card with the words typed so far (_card-preview.jsx)
 *   POST /api/media/studio/save                            { variants, theme, copy, background } draws and keeps them
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Columns, Field, Icon, Load, Panel, Picture, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { Download } from '../creative/_download.jsx';
import { CardPreview } from './_card-preview.jsx';
import { PickCards, PickFile } from './_parts.jsx';

const GROUNDS = { brand: 'Your brand paper', gradient: 'A gradient of your colours', image: 'A photo of your own' };

export function CardStudio({ onSaved }) {
  const templates = useLoad(() => api.get('/media/studio/templates').then(itemOf), []);
  return <Load state={templates}>{(t) => <Form catalogue={t} onSaved={onSaved} />}</Load>;
}

function Form({ catalogue, onSaved }) {
  const { product, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [theme, setTheme] = useState('light');
  const [ground, setGround] = useState('brand');
  const [photo, setPhoto] = useState(null);
  const [group, setGroup] = useState(catalogue.groups[0]?.id);
  const [picked, setPicked] = useState([]);
  const [copy, setCopy] = useState({ title: product.name, subtitle: product.tagline || '', cta: '', badge: '' });
  const [shown, setShown] = useState(null); // the picked card that is previewed
  const [made, setMade] = useState(null);
  const previews = useLoad(
    () => api.get('/media/studio/previews', { product_slug: product.slug, set: 'templates', theme }).then(itemOf),
    [product.slug, theme],
  );
  const all = catalogue.templates?.length ? catalogue.templates : catalogue.groups.flatMap((g) => g.templates);
  const chosen = all.filter((t) => picked.includes(t.variant));
  const limits = catalogue.limits || {};
  const flip = (id) => {
    setPicked(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
    setShown(id);
  };
  const words = (key, label, hint) => (
    <Field label={label} hint={hint}>
      <input className="input" value={copy[key]} maxLength={limits[key]} onChange={(e) => setCopy({ ...copy, [key]: e.target.value })} />
    </Field>
  );
  /** What the server draws from, the same for the preview and for the card that is kept. */
  const cardOf = () => ({
    product_slug: product.slug,
    theme,
    copy: Object.fromEntries(
      Object.entries(copy)
        .map(([k, v]) => [k, v.trim()])
        .filter(([, v]) => v),
    ),
    // (a photo not picked yet: the brand's own paper meanwhile)
    background: ground === 'image' ? (photo ? { kind: ground, imageKey: photo.key } : { kind: 'brand' }) : { kind: ground },
  });
  const seen = chosen.find((t) => t.variant === shown) || chosen.at(-1);
  const save = async () => {
    const out = await run(
      () => api.post('/media/studio/save', { ...cardOf(), variants: picked }, undefined, { slow: true }),
      picked.length === 1 ? 'The card is drawn and kept.' : 'The cards are drawn and kept.',
    );
    if (out) setMade(itemOf(out).items || []);
  };
  if (made)
    return (
      <Panel
        title={made.length === 1 ? 'Your card' : 'Your cards'}
        hint="Kept with the pictures of this product."
        actions={
          <>
            <button type="button" className="btn" onClick={() => setMade(null)}>
              Change the words
            </button>
            <button type="button" className="btn btn-primary" onClick={onSaved}>
              See all pictures
            </button>
          </>
        }
      >
        <div className="bk-cards">
          {made.map((m) => (
            <div key={m.id} className="bk-media">
              <Picture
                src={m.url}
                alt={all.find((t) => t.variant === m.variant)?.label}
                className="bk-media-picture"
                fit="contain"
                fallback={<Icon name="image-off" />}
              />
              <span className="bk-media-words">
                <strong>{all.find((t) => t.variant === m.variant)?.label || fmt.words(m.variant)}</strong>
                <span className="muted">
                  {m.width} × {m.height}
                </span>
                <span className="bk-bar">
                  <Download src={m.url} name={`${product.slug}-${m.variant}-${theme}.png`} />
                </span>
              </span>
            </div>
          ))}
        </div>
      </Panel>
    );
  return (
    <>
      <Panel title="Which cards" hint="Pick one or more. Your words show on it below as you type.">
        <Tabs label="Kind of card" value={group} onChange={setGroup} items={catalogue.groups.map((g) => ({ id: g.id, label: g.label }))} />
        <div className="ok-field">
          <PickCards
            label="Cards"
            onPick={flip}
            items={(catalogue.groups.find((g) => g.id === group)?.templates || []).map((t) => ({
              id: t.variant,
              label: t.label,
              hint: `${t.width} × ${t.height}`,
              picture: previews.data?.items?.find((i) => i.variant === t.variant)?.src || '',
              badge: picked.includes(t.variant) ? (
                <span className="bk-bar">
                  <Icon name="check" size={13} /> Picked
                </span>
              ) : null,
            }))}
          />
        </div>
      </Panel>
      {seen && (
        <Panel title="With your words">
          {chosen.length > 1 && (
            <Tabs
              label="Card shown"
              value={seen.variant}
              onChange={setShown}
              items={chosen.map((t) => ({ id: t.variant, label: t.label }))}
            />
          )}
          <CardPreview request={{ ...cardOf(), variant: seen.variant }} label={seen.label} width={seen.width} height={seen.height} />
        </Panel>
      )}
      <Columns>
        <Panel title="Words">
          {words('title', 'Headline')}
          {words('subtitle', 'Line under it')}
          {chosen.some((t) => t.cta) && words('cta', 'Button', 'Ads only.')}
          {words('badge', 'Small label', 'For example: New')}
        </Panel>
        <Panel title="How it looks">
          <Field label="Theme">
            <select className="input" value={theme} onChange={(e) => setTheme(e.target.value)}>
              {catalogue.themes.map((t) => (
                <option key={t} value={t}>
                  {fmt.words(t)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ground">
            <select className="input" value={ground} onChange={(e) => setGround(e.target.value)}>
              {catalogue.backgrounds
                .filter((b) => GROUNDS[b])
                .map((b) => (
                  <option key={b} value={b}>
                    {GROUNDS[b]}
                  </option>
                ))}
            </select>
          </Field>
          {ground === 'image' && (
            <div className="bk-bar">
              {photo && <Picture src={photo.url} alt="Your photo" size={56} />}
              <PickFile
                label={photo ? 'Pick another photo' : 'Pick a photo'}
                accept="image/png,image/jpeg,image/webp"
                max={catalogue.background_upload?.max_bytes || 5 * 1024 * 1024}
                disabled={busy}
                onFile={async (file) => {
                  const out = await run(() =>
                    api.upload('/media/studio/background', [{ field: 'file', file }], { product_slug: product.slug }),
                  );
                  if (out) setPhoto(itemOf(out));
                }}
                onTooBig={() => toast('A photo can be up to 5 MB.')}
              />
            </div>
          )}
          <div className="bk-bar">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !picked.length || !copy.title.trim() || (ground === 'image' && !photo)}
              onClick={save}
            >
              {busy && <Icon name="loader-circle" className="spin" />} {picked.length > 1 ? `Save ${picked.length} cards` : 'Save the card'}
            </button>
            <span className="muted">{picked.length ? 'Free.' : 'Pick a card first.'}</span>
          </div>
        </Panel>
      </Columns>
    </>
  );
}
