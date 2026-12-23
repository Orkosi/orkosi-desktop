/**
 * _picture.jsx — a picture chosen from what the product already has (its brand files, what the studio made, what was
 * uploaded), for the cover of an article.
 *
 *   GET /api/marketing/media-library?product_slug&type=image&limit
 */
import { useState } from 'react';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Load, Modal, Picture, useLoad } from '../../kit.jsx';

export default function PickPicture({ onClose, onPick }) {
  const { product } = useOrkosi();
  const [size, setSize] = useState(24);
  const [picked, setPicked] = useState(null);
  const read = useLoad(
    () => api.get('/marketing/media-library', { product_slug: product.slug, type: 'image', limit: size }),
    [product.slug, size],
  );
  return (
    <Modal title="Your pictures" onClose={onClose} onSubmit={() => onPick(picked)} yes="Use it" disabled={!picked} wide>
      <Load
        state={read}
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
                  className={picked === m.url ? 'is-on' : ''}
                  aria-pressed={picked === m.url}
                  aria-label={m.label || m.alt || 'Picture'}
                  onClick={() => setPicked(m.url)}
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
