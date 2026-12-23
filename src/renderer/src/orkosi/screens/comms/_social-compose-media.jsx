/**
 * _social-compose-media.jsx: the media of a post, of one thread part or of one network: a file of this computer
 * (POST /marketing/social/media, a form with the file), a public address, or a picture of the product's own library
 * (GET /marketing/media-library); then the items in the order they go out, each with its alt text, its place and the
 * arrows that move it. A file on its way holds its place as a skeleton row. `onChange` takes an updater
 * `(current) => next`, so two uploads finishing together both land; `onBusy(delta)` counts the files in flight.
 */
import { useRef, useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, Load, Modal, Picture, Skeleton, useLoad } from '../../kit.jsx';
import { FileButton } from './_parts.jsx';
import { ALT_MAX, altTextNetworkNames, moveItem, normaliseMedia, setAlt } from './_social-planning.js';
import { isVideoUrl } from './_social-platforms.js';
import { refusalWords } from './_social-compose-rules.js';

const SOCIAL = '/marketing/social';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime';
const addOnce = (item) => (current) => (current.some((x) => x.url === item.url) ? current : [...current, item]);

/** One picture or video, 56 px (72 with `big`): the picture itself, or a film mark for a video without a poster. */
export function Thumb({ item, place, big = false }) {
  const poster = item.type === 'video' ? item.thumbnail_url : item.url;
  return (
    <span className={`sc-thumb ${big ? 'is-big' : ''}`} title={item.alt || item.url}>
      {poster ? (
        <Picture src={poster} alt={item.alt || ''} fallback={<Icon name={item.type === 'video' ? 'film' : 'image'} />} />
      ) : (
        <Icon name="film" />
      )}
      {place !== undefined && <span className="sc-place">{place}</span>}
    </span>
  );
}

/** The product's library of pictures and clips, one to pick. */
function LibraryModal({ onPick, onClose }) {
  const { product } = useOrkosi();
  const items = useLoad(() => api.get('/marketing/media-library', { product_slug: product.slug, limit: 60 }), [product.slug]);
  return (
    <Modal title="Pick from your media" hint="Pictures and clips made or kept for this product." onClose={onClose} wide>
      <Load
        state={items}
        skeleton={<Skeleton tiles={4} />}
        isEmpty={(b) => !listOf(b).length}
        empty={<p className="ok-none muted">Nothing in the library yet. Pictures made in Creative and the brand kit land here.</p>}
      >
        {(body) => (
          <div className="sc-lib" role="list">
            {listOf(body).map((m) => (
              <button key={m.id || m.url} type="button" role="listitem" onClick={() => onPick(m)}>
                <Picture
                  src={m.type === 'video' ? m.poster_url || m.thumbnail_url || m.url : m.url}
                  alt=""
                  fallback={<Icon name="film" />}
                />
                <span>{m.label || m.alt || (m.type === 'video' ? 'A clip' : 'A picture')}</span>
              </button>
            ))}
          </div>
        )}
      </Load>
    </Modal>
  );
}

/** The rows of the media list: thumbnail and place, alt text of a picture, move up or down, remove. */
function Items({ id, media, onChange, compact, uploading }) {
  const dragged = useRef(null);
  const [target, setTarget] = useState(null);
  if (!media.length && !uploading) return null;
  const move = (from, to) => {
    if (from === to || to < 0 || to >= media.length) return;
    const item = media[from];
    onChange((current) => {
      const at = current.findIndex((x) => x.url === item.url);
      return moveItem(current, at, at + (to - from));
    });
  };
  const endDrag = () => {
    dragged.current = null;
    setTarget(null);
  };
  const hasPicture = media.some((m) => m.type !== 'video');
  return (
    <>
      <ul className="sc-media-list" aria-label="Media of the post">
        {media.map((m, index) => {
          const kind = m.type === 'video' ? 'video' : 'picture';
          const place = index + 1;
          return (
            <li
              key={m.url}
              className={`sc-media-row ${target === index ? 'is-target' : ''} ${media.length > 1 ? 'is-draggable' : ''}`}
              data-media-type={m.type}
              onDragOver={(e) => {
                if (dragged.current === null) return;
                e.preventDefault();
                setTarget(index);
              }}
              onDrop={(e) => {
                if (dragged.current === null) return;
                e.preventDefault();
                move(dragged.current, index);
                endDrag();
              }}
            >
              <span
                draggable={media.length > 1}
                onDragStart={(e) => {
                  dragged.current = index;
                  e.dataTransfer?.setData('text/plain', m.url);
                }}
                onDragEnd={endDrag}
              >
                <Thumb item={m} place={media.length > 1 ? place : undefined} />
              </span>
              <span className="sc-media-words">
                {kind === 'picture' ? (
                  <input
                    className="input"
                    value={m.alt || ''}
                    maxLength={ALT_MAX}
                    placeholder="Alt text: what the picture shows"
                    aria-label={`Alt text of picture ${place}`}
                    onChange={(e) => onChange((current) => setAlt(current, m.url, e.target.value))}
                  />
                ) : (
                  <span className="muted">Video</span>
                )}
              </span>
              <span className="sc-media-acts">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${kind} ${place} up`}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <Icon name="arrow-up" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${kind} ${place} down`}
                  disabled={index === media.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <Icon name="arrow-down" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${kind} ${place}`}
                  onClick={() => onChange((current) => current.filter((x) => x.url !== m.url))}
                >
                  <Icon name="x" />
                </button>
              </span>
            </li>
          );
        })}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`up-${i}`} className="sc-media-row is-waiting" aria-hidden="true">
            <Skeleton height={56} className="sc-thumb" />
            <Skeleton lines={1} />
          </li>
        ))}
      </ul>
      {!compact && media.length > 1 && (
        <p className="muted sc-help">Most networks show the first one first. Use the arrows to change the order, or drag a thumbnail.</p>
      )}
      {!compact && hasPicture && (
        <p className="muted sc-help" id={`${id}-alt-help`}>
          Alt text says what a picture shows, for people who cannot see it. It goes out with the post on {altTextNetworkNames()}. The other
          networks get the picture without it.
        </p>
      )}
    </>
  );
}

/**
 * The media field: upload, address, library, then the items.
 * @param {{ id: string, label?: string, media: object[], onChange: (update: (current: object[]) => object[]) => void, onBusy?: (delta: number) => void, compact?: boolean }} props
 */
export function MediaField({ id, label = 'Pictures and videos', media, onChange, onBusy, compact = false }) {
  const { product } = useOrkosi();
  const [address, setAddress] = useState('');
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [library, setLibrary] = useState(false);
  const busy = (delta) => {
    setUploading((n) => Math.max(0, n + delta));
    onBusy?.(delta);
  };
  const addAddress = () => {
    const url = address.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) return setError('A media address starts with https://');
    setError('');
    onChange(addOnce(normaliseMedia(url)));
    setAddress('');
  };
  const upload = async (files) => {
    const list = [...(files || [])].filter(Boolean);
    if (!list.length) return;
    setError('');
    busy(list.length);
    for (const file of list) {
      try {
        const up = await api.upload(`${SOCIAL}/media`, [{ field: 'file', file }], { product_slug: product.slug });
        if (up?.url) onChange(addOnce({ type: up.type || (isVideoUrl(up.url) ? 'video' : 'image'), url: up.url, alt: file.name }));
      } catch (err) {
        setError(refusalWords(err));
      } finally {
        busy(-1);
      }
    }
  };
  const pick = (item) => {
    const entry = normaliseMedia({
      type: item.type,
      url: item.url,
      alt: item.alt || item.label,
      thumbnail_url: item.poster_url || item.thumbnail_url,
    });
    if (entry) onChange(addOnce(entry));
    setLibrary(false);
  };
  const buttons = (
    <>
      <FileButton
        label={uploading ? `Uploading ${uploading}…` : 'Upload'}
        icon="upload"
        accept={ACCEPT}
        multiple
        disabled={uploading > 0}
        onFiles={upload}
      />
      <button type="button" className="btn btn-sm" onClick={() => setLibrary(true)}>
        <Icon name="images" /> Pick from your media
      </button>
    </>
  );
  return (
    <div className="ok-stack" aria-label={label}>
      {!compact && (
        <div
          className={`sc-drop ${over ? 'is-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            upload(e.dataTransfer?.files);
          }}
        >
          {buttons}
          <span>or drop files here: pictures up to 25 MB (JPG, PNG, WebP, GIF), video up to 100 MB (MP4, MOV)</span>
        </div>
      )}
      <div className="sc-address">
        {compact && buttons}
        <input
          id={id}
          className="input"
          value={address}
          placeholder={compact ? 'Picture or video address' : 'Or paste a public picture or video address'}
          aria-label={`${label}: address`}
          onChange={(e) => setAddress(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addAddress();
            }
          }}
        />
        <button type="button" className="icon-btn" aria-label="Add the address" onClick={addAddress}>
          <Icon name="plus" />
        </button>
      </div>
      {error && (
        <p className="cm-note is-bad" role="alert">
          {error}
        </p>
      )}
      <Items id={id} media={media} onChange={onChange} compact={compact} uploading={uploading} />
      {library && <LibraryModal onPick={pick} onClose={() => setLibrary(false)} />}
    </div>
  );
}
