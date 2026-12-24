/**
 * r2-brand-social.jsx — Social & sharing as the website lays it out (round two, branch r2-brand): the default set as
 * slots by kind, each with its size, a light and a dark one per card; an empty slot offers Draw and Use my own; the
 * filled count of each group; and the Generate dialog (subject, headline, line under it, theme, which cards).
 *
 *   GET  /api/media/variants      the catalogue (flat: items, defaults, subject_types, themes)
 *   POST /api/media/generate      201 { items, generated, unchanged, kept } or 202 { job_id }; drawing is free
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Icon, Modal, Skeleton, useAct } from '../../kit.jsx';
import { PickFile } from './_parts.jsx';
import {
  SUBJECT_TYPES,
  THEMES,
  buildSlots,
  emptyHint,
  filledTone,
  filledWords,
  generateBody,
  generateProblem,
  generatedWords,
  sizeWords,
  subjectWords,
  themeWords,
  variantOf,
} from './r2-brand-slots.js';
import './r2-brand-social.css';

/**
 * The default set as slots. `renderItem(media)` draws a filled slot (the page's own card); an empty one is drawn here.
 * `drawing` is the slot id being drawn just now, or 'all' while the whole set is.
 */
export function Slots({ items, catalogue, off, busy, drawing, onDraw, onUpload, renderItem }) {
  const { toast } = useOrkosi();
  const { groups } = buildSlots(items, catalogue);
  return (
    <div className="r2s-groups">
      {groups.map((g) => (
        <section key={g.kind} className="r2s-group" aria-label={g.label}>
          <h3 className="r2s-heading">
            {g.label}
            <Badge tone={filledTone(g)}>{filledWords(g)}</Badge>
          </h3>
          <div className="bk-cards r2s-slots">
            {g.slots.map((s) =>
              s.item ? (
                <div key={s.id} className="r2s-slot" data-slot={s.id} data-filled="true">
                  {renderItem(s.item, s)}
                </div>
              ) : (
                <EmptySlot
                  key={s.id}
                  slot={s}
                  off={off}
                  busy={busy}
                  drawing={drawing === s.id || drawing === 'all'}
                  onDraw={() => onDraw(s)}
                  onUpload={(f) => onUpload(s, f)}
                  onTooBig={() => toast('A picture can be up to 5 MB.')}
                />
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

/** An empty slot: a frame of the card's own ratio, its size, and the two ways to fill it */
function EmptySlot({ slot, off, busy, drawing, onDraw, onUpload, onTooBig }) {
  const size = sizeWords(slot.width, slot.height);
  return (
    <div className="bk-media r2s-slot" data-slot={slot.id} data-filled="false">
      <div className="r2s-frame" style={{ '--r2s-ratio': `${slot.width} / ${slot.height}` }} aria-hidden="true">
        <Icon name={drawing ? 'loader-circle' : 'image'} className={drawing ? 'spin' : ''} size={20} />
        <span>{drawing ? 'Being drawn…' : 'No picture yet'}</span>
      </div>
      <span className="bk-media-words">
        <strong>
          {slot.label}
          {slot.theme ? ` · ${themeWords(slot.theme)}` : ''}
        </strong>
        <span className="muted">{drawing ? `${size} · a few seconds` : emptyHint(slot)}</span>
        <span className="bk-bar">
          <Badge>Empty</Badge>
          <span className="muted">{size}</span>
        </span>
        <span className="bk-bar">
          <button type="button" className="btn btn-sm btn-primary" disabled={busy || drawing || Boolean(off)} onClick={onDraw}>
            <Icon name="sparkles" /> Draw it
          </button>
          <PickFile
            small
            label="Use my own"
            accept="image/png,image/jpeg,image/webp"
            max={5 * 1024 * 1024}
            disabled={busy || drawing || Boolean(off)}
            onFile={onUpload}
            onTooBig={onTooBig}
          />
        </span>
      </span>
    </div>
  );
}

/** While the pictures are read: the slots as bones, in their frames */
export function SlotsSkeleton() {
  return (
    <div className="r2s-groups" data-state="loading">
      <Skeleton lines={1} />
      <Skeleton tiles={4} />
      <Skeleton lines={1} />
      <Skeleton tiles={4} />
    </div>
  );
}

/**
 * The Generate dialog: what the cards are about, their words, their theme and which of them. Drawing from the brand
 * kit spends no credits, so no price is asked. `onDone(answer)` gets the 201 or 202 body.
 */
export function GenerateDialog({ catalogue, onClose, onDone }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const defaults = catalogue?.defaults?.length ? catalogue.defaults : variantsOf(catalogue).map((v) => v.variant);
  const [form, setForm] = useState({ subject: 'product', title: '', subtitle: '', path: '/', theme: 'auto', variants: defaults });
  const put = (patch) => setForm((f) => ({ ...f, ...patch }));
  const problem = generateProblem(form);
  const variants = variantsOf(catalogue);
  const toggle = (variant, on) => put({ variants: on ? [...form.variants, variant] : form.variants.filter((v) => v !== variant) });
  const go = async () => {
    const out = await run(() => api.post('/media/generate', generateBody(product.slug, form), undefined, { slow: true }));
    if (out) onDone(out);
  };
  return (
    <Modal
      title="Draw cards"
      hint="Drawn from your brand kit in a few seconds. Free."
      onClose={onClose}
      onSubmit={go}
      yes={`Draw ${form.variants.length} ${form.variants.length === 1 ? 'card' : 'cards'}`}
      busy={busy}
      disabled={Boolean(problem)}
      wide
    >
      <div className="r2s-form">
        <div className="r2s-two">
          <Field label="About">
            <select className="input" value={form.subject} onChange={(e) => put({ subject: e.target.value })}>
              {(catalogue?.subject_types || SUBJECT_TYPES).map((t) => (
                <option key={t} value={t}>
                  {subjectWords(t)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Theme">
            <select className="input" value={form.theme} onChange={(e) => put({ theme: e.target.value })}>
              {(catalogue?.themes || THEMES).map((t) => (
                <option key={t} value={t}>
                  {themeWords(t)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {form.subject === 'page' && (
          <Field label="Path of the page" hint="The card is shown when this page is shared.">
            <input className="input mono" value={form.path} onChange={(e) => put({ path: e.target.value })} placeholder="/pricing" />
          </Field>
        )}
        <Field label="Headline" hint={form.subject === 'product' ? 'Leave it empty for your tagline.' : undefined}>
          <input
            className="input"
            value={form.title}
            maxLength={120}
            onChange={(e) => put({ title: e.target.value })}
            placeholder={form.subject === 'page' ? 'Simple, honest prices' : 'What the card says first'}
          />
        </Field>
        <Field label="Line under it" hint="Leave it empty for the product's name.">
          <input className="input" value={form.subtitle} maxLength={160} onChange={(e) => put({ subtitle: e.target.value })} />
        </Field>
        <fieldset className="r2s-picks">
          <legend className="ok-field-label">Which cards</legend>
          {variants.map((v) => (
            <label key={v.variant} className="r2s-pick">
              <input type="checkbox" checked={form.variants.includes(v.variant)} onChange={(e) => toggle(v.variant, e.target.checked)} />
              <span>{v.label}</span>
              <span className="muted">{sizeWords(v.width, v.height)}</span>
            </label>
          ))}
        </fieldset>
        {problem && <p className="ok-field-error r2s-problem">{problem}</p>}
      </div>
    </Modal>
  );
}

/** The catalogue's variants, or the default set as the kit knows it */
function variantsOf(catalogue) {
  if (catalogue?.items?.length) return catalogue.items;
  return ['og', 'x_card', 'linkedin_card', 'square', 'story', 'thumbnail', 'thumbnail_wide', 'favicon'].map((v) => variantOf(v, null));
}

/** What a Generate answer means in words for the toast: drawn now, or a job to follow */
export const generateSaid = (answer) => (answer?.job_id && !answer?.items ? '' : generatedWords(answer));

/** The pictures of pages and posts, apart from the product's set */
export function Others({ items, renderItem }) {
  if (!items.length) return null;
  return (
    <section className="r2s-group" aria-label="Pages and posts">
      <h3 className="r2s-heading">
        Pages and posts
        <Badge>{items.length}</Badge>
      </h3>
      <div className="bk-cards r2s-slots">{items.map((m) => renderItem(m))}</div>
    </section>
  );
}
