/**
 * _picture.jsx — a picture chosen from what the product already has (its brand files, what the studio made, what was
 * uploaded), for the cover of an article or a picture inside it. `onPick(url, words)`: its address and its words.
 *
 *   GET /api/marketing/media-library?product_slug&type=image&limit
 */
import { useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Load, Modal, Picture, Skeleton, useLoad } from '../../kit.jsx';

export default function PickPicture({ onClose, onPick, title = 'Your pictures' }) {
  const { product } = useOrkosi();
  const [size, setSize] = useState(24);
  const [picked, setPicked] = useState(null); // the picture chosen: { url, words }
  const read = useLoad(
    () => api.get('/marketing/media-library', { product_slug: product.slug, type: 'image', limit: size }),
    [product.slug, size],
  );
  return (
    <Modal title={title} onClose={onClose} onSubmit={() => onPick(picked.url, picked.words)} yes="Use it" disabled={!picked} wide>
      <Load
        state={read}
        skeleton={<Skeleton tiles={6} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="image" title="No picture yet">
            What you make or upload under Media is found here.
          </Empty>
        }
      >
        {(body) => (
          <>
            <div className="se-pictures">
              {listOf(body).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={picked?.url === m.url ? 'is-on' : ''}
                  aria-pressed={picked?.url === m.url}
                  aria-label={m.label || m.alt || 'Picture'}
                  onClick={() => setPicked({ url: m.url, words: String(m.alt || m.label || '').trim() })}
                >
                  <Picture src={m.url} alt="" />
                  <span>{m.label || m.alt}</span>
                </button>
              ))}
            </div>
            {totalOf(body) > listOf(body).length && size < 96 && (
              <button type="button" className="btn btn-sm" onClick={() => setSize(size + 24)}>
                Show more
              </button>
            )}
          </>
        )}
      </Load>
    </Modal>
  );
}
