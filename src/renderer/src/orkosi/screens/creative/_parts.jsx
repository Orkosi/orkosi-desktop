/**
 * _parts.jsx — what the creative pages share: the price of a request while it is being
 * written, the pieces made so far and their progress, a clip that plays, and the choice of a format or of a tile.
 *
 *   GET  /api/creative/<images|videos>?product_slug=     the pieces made for the product, newest first
 *   POST /api/creative/<images|videos>/estimate          what a request can cost at the most
 */
import { useEffect, useRef, useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Meter, Picture, fmt, useLoad, useMediaUrl } from '../../kit.jsx';
import { askedWords } from './_briefs.js';
import { chargedWords, isActive, progressOf, statusTone, statusWords } from './_requests.js';
import { fitOf, frameOf, ratioOf } from './r2-brand-generating.js';
import { StageRail } from './r2-brand-stages.jsx';
import './creative.css';

export const PATHS = { image: '/creative/images', video: '/creative/videos' };

/** A value once it has stood still for a moment, so a price is not asked at every letter. */
export function useSettled(value, wait = 450) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), wait);
    return () => clearTimeout(timer);
  }, [value, wait]);
  return settled;
}

/**
 * The most a press can cost: one estimate for each request it makes, added up. `blocked` is what the plan refuses,
 * in the server's words. `credits` is null while it is not known, and nothing is said about a price then.
 * @param {'image'|'video'} kind @param {object[]|null} bodies
 */
export function usePrice(kind, bodies) {
  const key = useSettled(bodies ? JSON.stringify(bodies) : '');
  const price = useLoad(
    () => Promise.all(JSON.parse(key).map((body) => api.post(`${PATHS[kind]}/estimate`, body, undefined, { slow: true }).then(itemOf))),
    [key, kind],
    { skip: !key },
  );
  const list = price.data || [];
  return {
    credits: list.length ? list.reduce((sum, e) => sum + (Number(e.credits) || 0), 0) : null,
    blocked: list.flatMap((e) => e.gate?.blocked || []).map((b) => b.reason || `${b.label || fmt.words(b.option)} is not on your plan.`),
    loading: price.loading,
    error: price.error,
  };
}

/** Reads again while something is being made, whichever window is in front: a clip takes minutes and the person waits. */
export function useFollow(active, reload, wait = 2500) {
  const again = useRef(reload);
  again.current = reload;
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => again.current(true), wait);
    return () => clearInterval(timer);
  }, [active, wait]);
}

const PAGE = 24;
/** The pieces made so far, one page of them at a time, followed while one is being made. */
export function usePieces(kind) {
  const { product } = useOrkosi();
  const [limit, setLimit] = useState(PAGE);
  const list = useLoad(() => api.get(PATHS[kind], { product_slug: product.slug, limit, offset: 0 }), [kind, product.slug, limit]);
  const rows = listOf(list.data);
  useFollow(rows.some(isActive), list.reload);
  const total = totalOf(list.data) ?? rows.length;
  return { ...list, rows, total, more: total > rows.length && limit < 96 ? () => setLimit(limit + PAGE) : null };
}

/** A clip with its controls; its first picture stands there until it plays. */
export function Clip({ src, poster, label }) {
  const url = useMediaUrl();
  const [broken, setBroken] = useState(false);
  if (!url(src) || broken) return <Picture src={poster} alt={label} className="cr-clip" fallback={<Icon name="film" size={22} />} />;
  return (
    <video
      className="cr-clip"
      controls
      preload="none"
      src={url(src)}
      poster={url(poster) || undefined}
      aria-label={label}
      onError={() => setBroken(true)}
    />
  );
}

/**
 * The pieces as tiles, each in the frame its piece takes (wide, square or tall): the picture, where it stands, and
 * what it cost; one being made shows the stages of its run. `presets` (the studio's options) size a piece not done.
 */
export function Pieces({ rows, onOpen, presets = [] }) {
  return (
    <div className="cr-grid r2-framed-grid" role="list" aria-label="Made so far">
      {rows.map((row) => {
        const first = row.outputs?.[0];
        const going = isActive(row) ? progressOf(row) : null;
        const frame = frameOf(row.kind, row, presets);
        const words = row.options?.script || row.options?.source_prompt || askedWords(row.prompt) || 'No words';
        return (
          <div key={row.id} role="listitem">
            {/* (the frame of this piece, read by the tile's css: the one place a size is written on an element) */}
            <button type="button" className="cr-tile" style={{ '--r2-frame': ratioOf(frame) }} onClick={() => onOpen(row.id)}>
              <Picture
                src={row.kind === 'video' ? first?.poster_url : first?.url}
                alt=""
                className="cr-tile-picture r2-framed"
                fit={fitOf(frame)}
                fallback={
                  <Icon
                    name={going ? 'loader-circle' : row.kind === 'video' ? 'film' : 'image'}
                    size={20}
                    className={going ? 'spin' : ''}
                  />
                }
              />
              <span className="cr-tile-words">
                <span className="cr-tile-title">{words}</span>
                {going && <Meter value={going.part} of={100} tone="ok" />}
                <span className="muted">
                  {going ? going.words : [fmt.ago(row.created_at), chargedWords(row)].filter(Boolean).join(' · ')}
                </span>
                {going && <StageRail kind={row.kind} row={row} small />}
                <span>
                  <Badge tone={statusTone(row.status)}>{statusWords(row.status)}</Badge>
                </span>
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** One of a few tiles, or several (`many`): goals, looks, presenters, templates. */
export function Tiles({ items, value, onPick, label, small = false }) {
  return (
    <div className={`cr-grid ${small ? 'is-small' : ''}`} role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="cr-tile"
          aria-pressed={value === item.id}
          disabled={item.disabled}
          onClick={() => onPick(item.id)}
        >
          {item.picture !== undefined && (
            <Picture src={item.picture} alt="" className="cr-tile-picture" fallback={<Icon name={item.icon || 'image'} size={20} />} />
          )}
          <span className="cr-tile-words">
            <span className="cr-tile-title">{item.label}</span>
            {item.short && <span className="muted">{item.short}</span>}
            {item.note && <span className="cr-tile-note">{item.note}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** The formats, as shapes: the ratio first, then a word for it and where it is used. */
export function Formats({ list, picked, onPick }) {
  return (
    <div className="cr-formats" role="group" aria-label="Format">
      {list.map((f) => {
        const [w, h] = (f.ratio || '1:1').split(':').map(Number);
        const scale = 22 / Math.max(w, h);
        return (
          <button
            key={f.id}
            type="button"
            className="cr-format"
            aria-pressed={picked.includes(f.id)}
            title={f.hint}
            onClick={() => onPick(f.id)}
          >
            <span className="cr-shape" style={{ width: w * scale, height: h * scale }} aria-hidden="true" />
            <span>
              <strong>{f.label}</strong> <span className="muted">{f.ratio}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A choice of one, in a list: `[{ id, label }]`. */
export const Choice = ({ value, onChange, items, label }) => (
  <select className="input" value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value)}>
    {items.map((i) => (
      <option key={i.id} value={i.id}>
        {i.label}
      </option>
    ))}
  </select>
);

/** Why the studio cannot be used now, or what the plan leaves out, with the way to the plans. */
export function PlanNote({ lines, plans = true }) {
  const { go } = useOrkosi();
  if (!lines.length) return null;
  return (
    <p className="cr-note" role="note">
      <Icon name="lock-keyhole" size={13} /> <span>{lines.join(' ')}</span>
      {plans && (
        <button type="button" className="btn btn-sm" onClick={() => go('plan')}>
          See plans
        </button>
      )}
    </p>
  );
}
